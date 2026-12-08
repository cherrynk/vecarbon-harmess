import type { Provider, WorkMode } from './data'
import { completeAgent, modelTarget, type ChatMessage, type ToolSpec } from './modelEdit'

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
  tool('read_file', '读取工作区里的一个文件。改文件之前先读。长文件用 offset 从第几行继续，不要用终端命令把源码打出来。同一段不要读第二次。', {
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
  tool('run_command', '在工作区目录执行一条命令，例如 npm install 或 npm run dev。启动开发服务时用它。', {
    command: { type: 'string', description: '一条要在项目目录执行的命令' },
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

export function isDevLaunch(command: string) {
  return /\b(?:npm(?:\.cmd)?|pnpm|yarn)\s+(?:run\s+)?(?:dev|start|serve)\b|\bvite\b/i.test(command)
}

function argsOf(raw: string) {
  try {
    const data = JSON.parse(raw || '{}') as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string') out[key] = value
      else if (value != null) out[key] = JSON.stringify(value)
    }
    return out
  } catch {
    return {}
  }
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
  if (name === 'write_file') return `写入 ${args.path || ''}`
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
  memory: string
  history: { role: string; text: string }[]
  skills: string
  host: AgentHost
  onStep: (step: string) => void
}) {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  if (!chosen.target) return { reply: chosen.error || '还不能调用模型。' }
  const canAct = canActInMode(input.mode)
  const system = [
    '你是这个工作区里的编码代理。用户的原话由你决定下一步，宿主不会先判断这是改文件、新建项目还是启动服务。',
    '要看项目就调用 list_files 或 search，要看内容就调用 read_file。改代码必须调用 write_file，content 放完整文件。安装依赖、启动或运行必须调用 run_command。',
    '读源码只用 read_file。不要用 Get-Content、type 或再套一层 powershell 把文件打到终端。同一文件同一段只读一次；长文件用 offset 续读。',
    '用户贴出的终端报错已经在消息里。若报错是命令里的 $ 变量被外层 PowerShell 吃掉，直接说明，不要反复读文件。',
    '不要回复说自己无法执行命令。做完后用中文短句说明结果，不要复述工具参数。',
    canAct ? '当前模式可以改文件和执行命令。' : '当前模式只读。不要改文件，也不要执行命令。用户若要求修改，说明换成 Agent 后再做。',
    input.workspace ? `工作区：${input.workspace}` : '还没有工作区。',
    input.openFile ? `编辑器里打开的文件：${input.openFile}。需要正文时自己读取。` : '编辑器里没有打开文件。',
    input.memory ? `任务上下文：\n${input.memory}` : '',
    input.skills ? `已启用的技能：\n${input.skills}` : '',
  ].filter(Boolean).join('\n\n')
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    ...input.history.slice(-8).map((item) => ({ role: item.role === 'assistant' ? 'assistant' : 'user', content: item.text.slice(0, 1500) })),
    { role: 'user', content: input.instruction },
  ]
  let nudged = false
  let usedTool = false
  const seenReads = new Set<string>()
  for (let round = 0; round < 12; round += 1) {
    const result = await completeAgent({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages,
      tools: agentTools(canAct),
    })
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
    for (const call of calls) {
      const args = argsOf(call.arguments)
      const label = toolLabel(call.name, args)
      input.onStep(label)
      let output = ''
      let cap = 8000
      try {
        if (call.name === 'read_file') {
          const key = `${(args.path || '').replace(/\\/g, '/').toLowerCase()}:${Number(args.offset) || 1}:${Number(args.limit) || 500}`
          if (seenReads.has(key)) {
            output = `已经读过 ${args.path || '这个文件'} 的这一段。不要再读。根据已有内容和用户消息直接修改，或说明原因。`
          } else {
            seenReads.add(key)
            const raw = await input.host.readFile(args.path || '')
            output = /^(这个路径|还没有|没有读到)/.test(raw) ? raw : readSlice(raw, args.offset || '', args.limit || '')
            cap = 22000
          }
        } else {
          output = await dispatch(call.name, args, input.host, canAct)
        }
      } catch {
        output = '这个工具没有完成。'
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: clip(output, cap) })
    }
  }
  return { reply: '这轮工具调用已到上限。可以直接再说一次剩下的事。' }
}
