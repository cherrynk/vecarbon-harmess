import type { Provider, WorkMode } from './data'
import { completeAgent, modelTarget, type ChatMessage, type ChatPart, type ToolSpec } from './modelEdit'

export type AgentHost = {
  listFiles: (path: string) => Promise<string>
  search: (query: string) => Promise<string>
  readFile: (path: string) => Promise<string>
  writeFile: (path: string, content: string) => Promise<string>
  runCommand: (command: string) => Promise<string>
}

const readTools: ToolSpec[] = [
  tool('list_files', '列出工作区里某个目录的一层内容。path 用相对路径，根目录用 .', { path: { type: 'string', description: '相对工作区的目录，根目录用 .' } }, ['path']),
  tool('search', '在项目源码里按原文检索，返回 路径:行号: 内容。', { query: { type: 'string', description: '要查找的类名、函数名或原文' } }, ['query']),
  tool('read_file', '读取工作区里的一个文件。同一个文件只读一次。长文件才用 offset 从上次结束的下一行继续，不要换起始行重读。改文件之前先读。', {
    path: { type: 'string', description: '相对工作区的文件路径' },
    offset: { type: 'integer', description: '从第几行开始，默认 1' },
    limit: { type: 'integer', description: '最多读多少行，默认 500' },
  }, ['path']),
]

const writeTools: ToolSpec[] = [
  tool('write_file', '把完整文件写入工作区。content 是保存后的全文，不要只写差异。', {
    path: { type: 'string', description: '相对工作区的文件路径，可以是新文件' },
    content: { type: 'string', description: '写入后的完整文件内容' },
  }, ['path', 'content']),
  tool('run_command', '在工作区目录执行一条命令，例如 npm install 或 npm.cmd run dev。启动服务时每个服务只发一条启动命令。不要用 netstat、timeout、curl、Invoke-WebRequest 检查端口。', {
    command: { type: 'string', description: '一条要在项目目录执行的命令。启动服务就写启动命令本身。' },
  }, ['command']),
]

function tool(name: string, description: string, properties: Record<string, unknown>, required: string[]): ToolSpec {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } }
}

export function agentTools(canAct: boolean) {
  return canAct ? [...readTools, ...writeTools] : readTools
}

export function canActInMode(mode: WorkMode) {
  return mode === 'agent' || mode === 'debug' || mode === 'multitask'
}

export function resolveInWorkspace(root: string, input: string) {
  const raw = String(input || '.').trim()
  if (!root || !raw) return ''
  const sep = root.includes('\\') ? '\\' : '/'
  const base = root.replace(/[/\\]+$/, '')
  const winAbs = /^[A-Za-z]:[\\/]/.test(raw)
  const unixAbs = raw.startsWith('/')
  let abs = raw
  if (!winAbs && !unixAbs) {
    if (raw.split(/[/\\]/).includes('..')) return ''
    const rel = raw.replace(/^\.[/\\]/, '')
    abs = rel === '.' ? base : `${base}${sep}${rel.replace(/[/\\]/g, sep)}`
  }
  const left = abs.replace(/\\/g, '/').toLowerCase()
  const right = base.replace(/\\/g, '/').toLowerCase()
  if (left !== right && !left.startsWith(`${right}/`)) return ''
  return abs
}

export function unwrapFile(content: string) {
  const fenced = content.trim().match(/^```[^\n]*\n([\s\S]*?)\n```$/)
  return fenced ? fenced[1] : content
}

export function commandRefusal(command: string) {
  const line = command.trim()
  if (!line) return '没有命令。'
  if (line.length > 800) return '命令太长，没有执行。'
  if (/\b(format|shutdown|restart-computer|diskpart|cipher|mkfs)\b/i.test(line)) return '这条命令有破坏性，没有执行。'
  if (/\brm\s+-[^\n]*r/i.test(line) || /Remove-Item\b[^\n]*-Recurse/i.test(line) || /\bdel\s+\/[sq]/i.test(line)) return '这条命令会删除目录，没有执行。'
  if (/git\s+push\b[^\n]*--force/i.test(line)) return '强制推送没有执行。'
  return ''
}

export function commandRisk(command: string) {
  const line = command.replace(/https?:\/\/\S+/gi, '')
  if (/\b(?:npm(?:\.cmd)?|pnpm|yarn|bun)\s+(?:install|i|ci|add|update|upgrade)\b/i.test(line)) return '安装依赖'
  if (/\b(?:rm|rmdir|unlink|del|erase|Remove-Item)\b/i.test(line) || /\bgit\s+(?:clean|reset\s+--hard)\b/i.test(line)) return '删除文件'
  if (/[A-Za-z]:[/\\]/.test(line) || /(?:^|[\s'"`=])~[/\\]/.test(line) || /(?:^|[\s'"`=])\/(?:Users|home|tmp|var|etc|opt|usr|private)\b/.test(line)) return '访问工作区外路径'
  return ''
}

export function commandGate(command: string, shellPerm: string, confirmRisk: boolean) {
  const refused = commandRefusal(command)
  if (refused) return { action: 'deny' as const, reason: refused }
  if (shellPerm === '已关闭') return { action: 'deny' as const, reason: '终端执行已关闭，这条命令没有执行。' }
  const risk = confirmRisk ? commandRisk(command) : ''
  if (risk || shellPerm !== '始终允许') return { action: 'ask' as const, reason: risk || '终端执行' }
  return { action: 'run' as const, reason: '' }
}

export function isDevLaunch(command: string) {
  return /\b(?:npm(?:\.cmd)?|pnpm|yarn)\s+(?:run\s+)?(?:dev|start|serve)\b|\bvite\b/i.test(command)
}

export function isPortProbe(command: string) {
  if (/\b(netstat|Get-NetTCPConnection|Test-NetConnection)\b/i.test(command)) return true
  if (/\btimeout\s+\/t\b/i.test(command)) return true
  if (/\b(Invoke-WebRequest|curl\.exe|curl|iwr)\b/i.test(command) && /127\.0\.0\.1|localhost/i.test(command)) return true
  return false
}

function jsonStringField(raw: string, key: string) {
  const match = new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`).exec(raw || '')
  if (!match) return ''
  try {
    return JSON.parse(`"${match[1]}"`) as string
  } catch {
    return match[1]
  }
}

function argsOf(raw: string) {
  const out: Record<string, string> = {}
  try {
    const data = JSON.parse(raw || '{}') as Record<string, unknown>
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string') out[key] = value
      else if (value != null) out[key] = JSON.stringify(value)
    }
  } catch {
    // 大文件的参数经常在内容中间被截断，JSON 解析失败时仍尽量取出路径。
  }
  for (const key of ['path', 'command', 'query']) {
    if (!out[key]) {
      const found = jsonStringField(raw, key)
      if (found) out[key] = found
    }
  }
  return out
}

function clip(text: string, max = 8000) {
  const value = text || ''
  if (value.length <= max) return value
  return `${value.slice(0, max)}\n…（后面省略）`
}

function readSlice(raw: string, offsetRaw: string, limitRaw: string) {
  const lines = raw.split(/\r?\n/)
  const offset = Math.max(1, Number(offsetRaw) || 1)
  const limit = Math.min(500, Math.max(1, Number(limitRaw) || 500))
  const start = Math.min(lines.length, offset - 1)
  const end = Math.min(lines.length, start + limit)
  const body = lines.slice(start, end).join('\n')
  const more = end < lines.length ? `要看后面请用 offset ${end + 1}。` : '这是文件末尾。'
  return `${body}\n（第 ${start + 1}-${end} 行，共 ${lines.length} 行。${more}）`
}

function toolLabel(name: string, args: Record<string, string>) {
  if (name === 'list_files') return `查看目录 ${args.path || '.'}`
  if (name === 'search') return `检索 ${args.query || ''}`
  if (name === 'read_file') return `读取 ${args.path || ''}`
  if (name === 'write_file') return args.path ? `写入 ${args.path}` : '写入文件（这次没有返回路径）'
  if (name === 'run_command') return `执行 ${args.command || ''}`
  return name
}

async function dispatch(name: string, args: Record<string, string>, host: AgentHost, canAct: boolean) {
  if (name === 'list_files') return host.listFiles(args.path || '.')
  if (name === 'search') return host.search(args.query || '')
  if (name === 'read_file') return host.readFile(args.path || '')
  if (!canAct && (name === 'write_file' || name === 'run_command')) return '当前模式只读，不能改文件，也不能执行命令。'
  if (name === 'write_file') return host.writeFile(args.path || '', unwrapFile(args.content || ''))
  if (name === 'run_command') {
    const refused = commandRefusal(args.command || '')
    if (refused) return refused
    return host.runCommand(args.command || '')
  }
  return '没有这个工具。'
}

export async function runAgent(input: {
  label: string
  providerId: string
  providers: Provider[]
  mode: WorkMode
  workspace: string
  openFile: string
  instruction: string
  images?: string[]
  memory: string
  history: { role: string; text: string; images?: string[] }[]
  skills: string
  host: AgentHost
  onStep: (step: string) => void
  shouldStop?: () => boolean
}) {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  if (!chosen.target) return { reply: chosen.error || '还不能调用模型。' }
  const canAct = canActInMode(input.mode)
  const system = [
    '你是这个工作区里的编码代理。用户的原话由你决定下一步。',
    '要看项目就调用 list_files 或 search，要看内容就调用 read_file。改代码必须调用 write_file，content 放完整文件。安装依赖、启动或运行必须调用 run_command。',
    '用户要启动服务时，每个服务只发一条启动命令，例如前端 npm.cmd run dev，后端用项目里的那条启动命令。不要用 netstat、timeout、curl、Invoke-WebRequest、findstr 查端口。npm run dev 和 vite 由宿主等待页面地址并打开预览。本机是 PowerShell 5.1，多条命令用分号连接，不要用 & 或 &&。',
    '读源码只用 read_file。不要用 Get-Content、type 或再套一层 powershell 把文件打到终端。同一个文件只读一次，读到末尾就不要再读，正文会留在对话里。长文件才用 offset 从上次结束的下一行继续。',
    '用户说页面不好看、给出设计文档或贴了截图时，自己找到对应页面并修改。先读设计文档和那个页面，然后 write_file。不要把无关文件逐个读完，也不要问用户改哪个文件。',
    '用户贴出的终端报错已经在消息里。若报错是命令里的 $ 变量被外层 PowerShell 吃掉，直接说明，不要反复读文件。',
    '用户消息里可能带有截图。图里的报错、界面和终端输出就是现场，先根据图里的内容处理。',
    '不要回复说自己无法执行命令。做完后用中文短句说明结果，不要复述工具参数。',
    canAct ? '当前模式可以改文件和执行命令。' : '当前模式只读。不要改文件，也不要执行命令。用户若要求修改，说明换成 Agent 后再做。',
    input.workspace ? `工作区：${input.workspace}` : '还没有工作区。',
    input.openFile ? `编辑器里打开的文件：${input.openFile}。需要正文时自己读取。` : '编辑器里没有打开文件。',
    input.memory ? `任务上下文：\n${input.memory}` : '',
    input.skills ? `已启用的技能：\n${input.skills}` : '',
  ].filter(Boolean).join('\n\n')
  const budget = { left: 4 }
  const currentShots = takeShots(input.images, budget)
  const older = input.history.slice(-8).map((item) => ({
    role: item.role === 'assistant' ? 'assistant' : 'user',
    text: item.text.slice(0, 1500),
    images: item.role === 'user' ? item.images : undefined,
  }))
  for (let index = older.length - 1; index >= 0 && budget.left > 0; index -= 1) {
    if (older[index].role !== 'user') continue
    older[index].images = takeShots(older[index].images, budget)
  }
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    ...older.map((item) => ({ role: item.role, content: contentWithShots(item.text, item.images) })),
    { role: 'user', content: contentWithShots(input.instruction, currentShots) },
  ]
  let nudged = false
  let usedTool = false
  let rereadRounds = 0
  let freshReads = 0
  let writeNudges = 0
  const fullReads = new Set<string>()
  const readRanges = new Set<string>()
  const pinnedReads = new Set<number>()
  const batch = 12
  const rounds = batch * 8
  for (let round = 0; round < rounds; round += 1) {
    if (input.shouldStop?.()) return { reply: '已停止。已经写好的文件会留着。' }
    if (round > 0 && round % batch === 0) {
      foldOldTools(messages, pinnedReads)
      input.onStep('这一批写完了，继续写下一批。全部写完会自己停。')
    }
    let result = await completeAgent({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages,
      tools: agentTools(canAct),
    })
    if (!result.ok && !result.stopped && messages.some(hasShot) && /返回 400/.test(result.error || '')) {
      dropShots(messages)
      input.onStep('当前模型不能直接看图，已改为按文字继续。')
      result = await completeAgent({
        base: chosen.target.base,
        secret: chosen.target.secret,
        model: chosen.target.model,
        messages,
        tools: agentTools(canAct),
      })
    }
    if (input.shouldStop?.() || result.stopped) return { reply: '已停止。已经写好的文件会留着。' }
    if (!result.ok) return { reply: result.error || '没有连上模型。' }
    const calls = result.toolCalls || []
    if (!calls.length) {
      const reply = (result.text || '').trim()
      if (!nudged && !usedTool && /无法执行|不能执行|没有终端|无法启动|只能修改文件/.test(reply)) {
        nudged = true
        messages.push({ role: 'assistant', content: reply })
        messages.push({ role: 'user', content: '不要只说明。改文件调用 write_file，运行或启动调用 run_command。' })
        continue
      }
      return { reply: reply || '模型没有返回。' }
    }
    usedTool = true
    messages.push({
      role: 'assistant',
      content: result.text || null,
      tool_calls: calls.map((call) => ({ id: call.id, type: 'function' as const, function: { name: call.name, arguments: call.arguments } })),
    })
    let duplicates = 0
    for (const call of calls) {
      if (input.shouldStop?.()) return { reply: '已停止。已经写好的文件会留着。' }
      const args = argsOf(call.arguments)
      const label = toolLabel(call.name, args)
      let output = ''
      let cap = 8000
      let repeat = false
      try {
        if (call.name === 'read_file') {
          const pathKey = (args.path || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()
          const rangeKey = `${pathKey}:${Number(args.offset) || 1}:${Number(args.limit) || 500}`
          if (writeNudges >= 2) {
            repeat = true
            duplicates += 1
            output = `文件已经看够了。不要再读 ${args.path || '这个文件'}。现在 write_file 修改该改的页面，不要问用户改哪里。`
          } else if (!pathKey || fullReads.has(pathKey) || readRanges.has(rangeKey)) {
            repeat = true
            duplicates += 1
            output = `已经读过 ${args.path || '这个文件'}。正文还在上面。不要再读，直接 write_file 修改该改的页面。`
          } else {
            input.onStep(label)
            const raw = await input.host.readFile(args.path || '')
            if (/^(这个路径|还没有|没有读到)/.test(raw)) {
              output = raw
            } else {
              output = readSlice(raw, args.offset || '', args.limit || '')
              readRanges.add(rangeKey)
              freshReads += 1
              if (/这是文件末尾/.test(output)) fullReads.add(pathKey)
              cap = 22000
            }
          }
        } else {
          input.onStep(label)
          output = await dispatch(call.name, args, input.host, canAct)
        }
      } catch {
        output = '这个工具没有完成。'
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: clip(output, cap) })
      if (call.name === 'read_file' && !repeat && !/^(这个路径|还没有|没有读到|这个工具没有完成)/.test(output)) {
        pinnedReads.add(messages.length - 1)
      }
    }
    const wroteThisRound = calls.some((call) => call.name === 'write_file')
    if (duplicates === calls.length) rereadRounds += 1
    else rereadRounds = 0
    const stalled = canAct && !wroteThisRound && (rereadRounds >= 1 || freshReads >= 8)
    if (stalled && writeNudges < 2) {
      writeNudges += 1
      input.onStep('已经看过相关文件，开始改页面。')
      messages.push({ role: 'user', content: '不要再读文件，也不要问用户改哪里。根据已经读过的设计文档、截图和页面，现在调用 write_file 修改该改的文件。' })
      continue
    }
    if (rereadRounds >= 2 && writeNudges >= 2) {
      input.onStep('这些文件已经读过，不再重复读。')
      return { reply: '设计和页面已经看过，这一轮没有写入。再说一次要改成什么样，会接着改。' }
    }
  }
  return { reply: '这次已经连续做了很多轮，还没做完。再说一次剩下的事，会从现在的进度接着做。' }
}

function takeShots(images: string[] | undefined, budget: { left: number }) {
  const shots = (images || []).filter((url) => url.startsWith('data:image/')).slice(0, budget.left)
  budget.left -= shots.length
  return shots
}

function contentWithShots(text: string, images?: string[]): string | ChatPart[] {
  if (!images?.length) return text
  return [
    { type: 'text', text: text || '请看我贴的图。' },
    ...images.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
  ]
}

function hasShot(message: ChatMessage) {
  return Array.isArray(message.content) && message.content.some((part) => part.type === 'image_url')
}

function dropShots(messages: ChatMessage[]) {
  for (const message of messages) {
    if (!Array.isArray(message.content)) continue
    const text = message.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n')
    message.content = `${text}\n\n用户贴了截图，这个模型接口不接收图片。请根据文字说明处理。`
  }
}

function foldOldTools(messages: ChatMessage[], pinned: Set<number>) {
  const tools = messages.flatMap((message, index) => message.role === 'tool' ? [index] : [])
  const keep = new Set([...tools.slice(-8), ...pinned])
  for (const index of tools) {
    if (keep.has(index)) continue
    const message = messages[index]
    if (!message || message.content === '（较早的结果已收起）') continue
    message.content = '（较早的结果已收起）'
  }
}
