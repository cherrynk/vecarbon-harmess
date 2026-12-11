import { modelChoice, type Provider, type WorkMode } from './data'
import { applySlice, trimFile } from './fileSlice'

export type ModelResult = {
  ok: boolean
  write: boolean
  content: string
  reply: string
  steps: string[]
  error?: string
}

export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export type ChatMessage = {
  role: string
  content: string | ChatPart[] | null
  tool_call_id?: string
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]
}

export type ToolSpec = {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

type ChatPayload = {
  base: string
  secret: string
  model: string
  messages: ChatMessage[]
  tools?: ToolSpec[]
}

function usableSecret(secret: string | undefined) {
  const value = String(secret || '').trim()
  if (!value || value.includes('•') || value.includes('*')) return ''
  return value
}

export function modelTarget(label: string, providerId: string, providers: Provider[]) {
  const choice = modelChoice(label)
  const current = (choice && providers.find((item) => item.id === choice.providerId))
    || providers.find((item) => item.id === providerId)
    || providers[0]
  const model = choice?.model || label || current?.model || ''
  if (current?.local) {
    return { target: { model: model || 'llama3.1', base: current.base || choice?.base || 'http://127.0.0.1:11434', secret: '' } }
  }
  const secret = usableSecret(current?.secret)
  if (!secret) return { error: `${current?.name || '当前服务'} 的密钥还没填。到设置里贴上密钥后，才能用这个模型。` }
  const base = current?.base || choice?.base || ''
  if (!base) return { error: `${current?.name || '当前服务'} 还没有接口地址。` }
  return { target: { model, base, secret } }
}

function between(raw: string, start: string, end: string) {
  const from = raw.indexOf(start)
  if (from < 0) return ''
  const rest = raw.slice(from + start.length)
  const to = rest.indexOf(end)
  return (to < 0 ? rest : rest.slice(0, to)).trim()
}

function unwrapFence(body: string) {
  const fenced = body.match(/^```[^\n]*\n([\s\S]*?)\n```$/)
  return fenced ? fenced[1] : body
}

export function parseChosenPath(raw: string, options: string[]) {
  const text = raw.replace(/```[\s\S]*?```/g, ' ')
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  const marked = lines.find((line) => /^FILE\b/i.test(line)) || lines[0] || ''
  const candidate = marked.replace(/^FILE[:\s]*/i, '').replace(/^[`"']|[`"']$/g, '').trim()
  if (!candidate || candidate.toUpperCase() === 'NONE') return ''
  const norm = (value: string) => value.replace(/\\/g, '/').toLowerCase()
  const wanted = norm(candidate)
  return options.find((item) => norm(item) === wanted)
    || options.find((item) => norm(item).endsWith(`/${wanted}`))
    || ''
}

export function parseModelEdit(raw: string, original: string) {
  const reply = between(raw, '<<<REPLY>>>', '<<<STEPS>>>') || between(raw, '<<<REPLY>>>', '<<<FILE>>>')
  const steps = between(raw, '<<<STEPS>>>', '<<<FILE>>>')
    .split('\n')
    .map((line) => line.replace(/^\d+[.\u3001]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 4)
  const file = unwrapFence(between(raw, '<<<FILE>>>', '<<<END>>>'))
  if (!reply && !file) return null
  const write = Boolean(file) && file !== 'NONE' && file !== original
  const content = write && original.endsWith('\n') && !file.endsWith('\n') ? `${file}\n` : file
  return { write, content: write ? content : original, reply: reply || '模型已返回。', steps }
}

function promptFor(input: { mode: WorkMode; instruction: string; memory: string; fileName: string; content: string; sliced: boolean }) {
  const allowWrite = input.mode === 'agent'
  return [
    allowWrite ? '当前是 Agent，可以修改文件。' : '当前模式只允许说明，FILE 必须写 NONE。',
    input.memory ? `下面是这次任务从日志重建的上下文。接着它继续，不要当成新任务。\n${input.memory}` : '',
    `这次的要求：${input.instruction}`,
    input.fileName ? `文件名：${input.fileName}` : '当前没有打开文件。',
    input.content ? (input.sliced ? input.content : `当前文件内容：\n${input.content}`) : '当前没有文件内容。不要编造文件。',
  ].filter(Boolean).join('\n\n')
}

function systemPromptFor(sliced: boolean) {
  return [
    '你负责处理用户对一个本地源文件的要求。',
    '只输出下面的标记，不要输出标记以外的文字。',
    '<<<REPLY>>>',
    '一句中文，说明你改了什么，或为什么不改。',
    '<<<STEPS>>>',
    '用中文写出判断，每行一步，最多 4 行。',
    '<<<FILE>>>',
    sliced
      ? '要改文件时，这里只放刚才给出的那个片段的新内容，不要写整个文件，不要用代码块包裹。没展示的行会原样保留。'
      : '要改文件时，这里放修改后的完整文件，不要用代码块包裹。',
    '不改文件时，这里只写 NONE。',
    '<<<END>>>',
    '只改用户要求的部分，其余字符保持原样。',
    '用户要中文注释时，写成中文说明，不要只重复英文标识符。',
  ].join('\n')
}

async function complete(payload: ChatPayload) {
  if (import.meta.env.DEV) {
    const response = await fetch('/__vecarbon/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return await response.json() as { ok: boolean; stopped?: boolean; text?: string; reasoning?: string; toolCalls?: { id: string; name: string; arguments: string }[]; error?: string }
  }
  if (window.vecarbon?.completeChat) return window.vecarbon.completeChat(payload)
  return { ok: false, error: '当前窗口还不能调用模型。' }
}

export function completeAgent(payload: ChatPayload) {
  return complete(payload)
}

const summaryPrompt = [
  '把下面的任务记录压成一份短摘要，供以后继续这个任务时使用。',
  '只保留已经做的决定、改过的文件、还没做完的事。',
  '不要原样抄写对话，不要编造。',
  '用中文，控制在 800 字以内。',
].join('\n')

export async function summarizeMemory(input: {
  label: string
  providerId: string
  providers: Provider[]
  source: string
}) {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  if (!chosen.target || !input.source.trim()) return ''
  try {
    const result = await complete({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages: [
        { role: 'system', content: summaryPrompt },
        { role: 'user', content: input.source.slice(0, 16000) },
      ],
    })
    if (!result.ok || !result.text) return ''
    return result.text.trim().slice(0, 4000)
  } catch {
    return ''
  }
}

export async function chooseProjectFile(input: {
  label: string
  providerId: string
  providers: Provider[]
  instruction: string
  files: string[]
}) {
  if (!input.files.length) return ''
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  if (!chosen.target) return ''
  try {
    const result = await complete({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages: [
        {
          role: 'system',
          content: [
            '用户要改系统功能，但没有指定文件。',
            '只能从给出的路径里选一个已有文件。',
            '只输出一行：FILE 相对路径',
            '如果这件事只需要说明、不该改文件，输出：FILE NONE',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `要求：${input.instruction}\n\n可选文件：\n${input.files.map((file) => `- ${file}`).join('\n')}`,
        },
      ],
    })
    if (!result.ok || !result.text) return ''
    return parseChosenPath(result.text, input.files)
  } catch {
    return ''
  }
}

const reviewSystemPrompt = [
  '你负责审查一个本地项目，不能修改文件。',
  '只根据给出的源码下结论，没有出现的文件不要编造。',
  '只输出下面的标记，不要输出标记以外的文字。',
  '<<<REPLY>>>',
  '用中文写出审查：这个服务做什么、主要结构、值得注意的问题。可以写多句。',
  '<<<STEPS>>>',
  '用中文写出判断，每行一步，最多 4 行。',
  '<<<FILE>>>',
  'NONE',
  '<<<END>>>',
].join('\n')

export async function reviewWithModel(input: {
  label: string
  providerId: string
  providers: Provider[]
  instruction: string
  memory: string
  bundle: string
}): Promise<ModelResult> {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  const steps = [`把项目源码发给 ${input.label} 做审查。`]
  if (!chosen.target) {
    return { ok: false, write: false, content: '', reply: chosen.error || '还不能调用模型。', steps, error: chosen.error }
  }
  try {
    const result = await complete({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages: [
        { role: 'system', content: reviewSystemPrompt },
        {
          role: 'user',
          content: [
            input.memory ? `下面是这次任务从日志重建的上下文。\n${input.memory}` : '',
            `这次的要求：${input.instruction}`,
            '下面是当前项目里挑出的源码。审查这些内容，不要改文件。',
            input.bundle,
          ].filter(Boolean).join('\n\n'),
        },
      ],
    })
    if (!result.ok || !result.text) {
      return { ok: false, write: false, content: '', reply: result.error || `${input.label} 没有返回。`, steps, error: result.error }
    }
    const parsed = parseModelEdit(result.text, '')
    if (!parsed) {
      steps.push('模型的回复不是约定格式，原文留下，没有写入。')
      return { ok: true, write: false, content: '', reply: result.text.slice(0, 2000), steps }
    }
    steps.push(...parsed.steps)
    steps.push('这一步只审查，不写入。')
    return { ok: true, write: false, content: '', reply: parsed.reply, steps }
  } catch {
    return { ok: false, write: false, content: '', reply: `没有连上 ${input.label}，没有完成审查。`, steps, error: '没有连上' }
  }
}

const createSystemPrompt = [
  '你负责在一个空文件夹里新建项目文件。',
  '只输出下面的标记，可以重复多段，不要输出标记以外的文字。',
  '<<<FILE 相对路径>>>',
  '这个文件的完整内容。不要用代码块包裹。',
  '<<<END>>>',
  '路径用正斜杠，从项目根算起，不要把项目文件夹名再写进路径，不要写盘符，不要包含 .. 。',
  '用户点名的技术栈必须原样使用。写了 Vue 就建 Vue 项目，写了 React 就建 React 项目，不要换成别的框架。',
  '必须有 package.json。用户点名的框架和工具要出现在 dependencies 或 devDependencies 里，例如 vue、react、tailwindcss。',
  '同时给出这个技术栈自己的入口和页面文件，例如 Vue 用 src/App.vue 与 src/main.js，React 用 src/App.tsx 与 src/main.tsx。',
  'package.json 里要有 dev 脚本。',
  '不要把框架代码塞进一个不安装依赖的 index.html。',
  '页面内容按用户要求写。最多 8 个文件。',
].join('\n')

function cleanCreatedPath(rel: string, folder = '') {
  let path = rel.trim().replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/^\/+/, '')
  const name = folder.replace(/\\/g, '/').split('/').filter(Boolean).pop()?.toLowerCase() || ''
  while (name && (path.toLowerCase() === name || path.toLowerCase().startsWith(`${name}/`))) {
    path = path.slice(name.length).replace(/^\/+/, '')
  }
  return path
}

export function parseCreatedFiles(raw: string, folder = '') {
  const found: { path: string; content: string }[] = []
  const pattern = /<<<FILE\s+([^>\n]+)>>>([\s\S]*?)<<<END>>>/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(raw))) {
    const rel = cleanCreatedPath(match[1], folder)
    if (!rel || rel.includes('..') || /^[a-z]:/i.test(rel) || rel.length > 120) continue
    let body = match[2].replace(/^\r?\n/, '').replace(/\s+$/, '')
    const fenced = body.match(/^```[^\n]*\n([\s\S]*?)\n```$/)
    if (fenced) body = fenced[1]
    if (!body.trim()) continue
    found.push({ path: rel, content: body.endsWith('\n') ? body : `${body}\n` })
    if (found.length >= 8) break
  }
  return found
}

export async function createFilesWithModel(input: {
  label: string
  providerId: string
  providers: Provider[]
  instruction: string
  folder: string
}): Promise<{ ok: boolean; files: { path: string; content: string }[]; reply: string; error?: string }> {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  if (!chosen.target) {
    return { ok: false, files: [], reply: chosen.error || '还不能调用模型。', error: chosen.error }
  }
  try {
    const result = await complete({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages: [
        { role: 'system', content: createSystemPrompt },
        { role: 'user', content: `项目文件夹：${input.folder}\n\n要求：${input.instruction}` },
      ],
    })
    if (!result.ok || !result.text) {
      return { ok: false, files: [], reply: result.error || `${input.label} 没有返回。`, error: result.error }
    }
    const files = parseCreatedFiles(result.text, input.folder)
    if (!files.length) {
      return { ok: false, files: [], reply: '模型没有给出可写入的文件。', error: '没有文件' }
    }
    return { ok: true, files, reply: `已写入 ${files.map((file) => file.path).join('、')}。` }
  } catch {
    return { ok: false, files: [], reply: `没有连上 ${input.label}。`, error: '没有连上' }
  }
}

const projectEditPrompt = [
  '你负责修改一个已有项目。用户没有打开单个文件，这次要求作用在整个项目上。',
  '只输出要改的文件，可以重复多段，不要输出标记以外的文字。',
  '<<<FILE 相对路径>>>',
  '这个文件的完整新内容。不要用代码块包裹。',
  '<<<END>>>',
  '路径必须是用户消息里已经给出的相对路径。不要新建文件，不要写盘符，不要包含 .. 。',
  '只改用户要求的部分，其余字符保持原样。',
  '先在给出的源码里找到对应的类、组件或函数，再改它的功能或样式。',
  '改样式时只动这个类的 className、style，或一起给出的 css。',
  '用户要注释时，给组件、函数和关键逻辑加上中文注释，不要只重复标识符。',
  '没必要改的文件不要输出。最多 8 个文件。',
].join('\n')

export async function editProjectWithModel(input: {
  label: string
  providerId: string
  providers: Provider[]
  instruction: string
  memory: string
  files: { rel: string; content: string }[]
}): Promise<{ ok: boolean; files: { path: string; content: string }[]; reply: string; error?: string }> {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  if (!chosen.target) {
    return { ok: false, files: [], reply: chosen.error || '还不能调用模型。', error: chosen.error }
  }
  const allowed = new Set(input.files.map((file) => file.rel.replace(/\\/g, '/').toLowerCase()))
  const bundle = input.files.map((file) => `文件：${file.rel.replace(/\\/g, '/')}\n${file.content}`).join('\n\n')
  try {
    const result = await complete({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages: [
        { role: 'system', content: projectEditPrompt },
        {
          role: 'user',
          content: [
            input.memory ? `下面是这次任务从日志重建的上下文。\n${input.memory}` : '',
            `这次的要求：${input.instruction}`,
            '下面是当前项目里的源文件。按要求改整个项目，只返回有改动的文件。',
            bundle,
          ].filter(Boolean).join('\n\n'),
        },
      ],
    })
    if (!result.ok || !result.text) {
      return { ok: false, files: [], reply: result.error || `${input.label} 没有返回。`, error: result.error }
    }
    const files = parseCreatedFiles(result.text).filter((file) => allowed.has(file.path.toLowerCase()))
    if (!files.length) {
      return { ok: false, files: [], reply: '模型没有改这些源文件。', error: '没有文件' }
    }
    return { ok: true, files, reply: `已改 ${files.map((file) => file.path).join('、')}。` }
  } catch {
    return { ok: false, files: [], reply: `没有连上 ${input.label}。`, error: '没有连上' }
  }
}

export async function editWithModel(input: {
  label: string
  providerId: string
  providers: Provider[]
  mode: WorkMode
  instruction: string
  memory: string
  fileName: string
  content: string
}): Promise<ModelResult> {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  const steps = [input.fileName ? `把文件发给 ${input.label}。` : `没有文件，只把这句话发给 ${input.label}。`]
  if (!chosen.target) {
    return { ok: false, write: false, content: input.content, reply: chosen.error || '还不能调用模型。', steps, error: chosen.error }
  }
  const slice = trimFile(input.content, input.fileName, `${input.instruction}\n${input.memory}`)
  if (slice.mode === 'slice') steps.push(`文件共 ${slice.total} 行，这次只发送第 ${slice.start}-${slice.end} 行。`)
  try {
    const result = await complete({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages: [
        { role: 'system', content: systemPromptFor(slice.mode === 'slice') },
        { role: 'user', content: promptFor({ ...input, sliced: slice.mode === 'slice', content: slice.mode === 'slice' ? slice.prompt : input.content }) },
      ],
    })
    if (!result.ok || !result.text) {
      return { ok: false, write: false, content: input.content, reply: result.error || `${input.label} 没有返回。`, steps, error: result.error }
    }
    const baseline = slice.mode === 'slice' ? slice.excerpt : input.content
    const parsed = parseModelEdit(result.text, baseline)
    if (!parsed) {
      steps.push('模型的回复不是约定格式，所以没有写入。')
      return { ok: true, write: false, content: input.content, reply: result.text.slice(0, 500), steps }
    }
    let content = parsed.content
    let write = input.mode === 'agent' && parsed.write
    let keptWhole = false
    if (write && slice.mode === 'slice') {
      const outside = input.content.split(/\r?\n/)[0]
      keptWhole = slice.start > 1 && outside.length > 12 && parsed.content.startsWith(outside) && parsed.content.length > slice.excerpt.length * 1.5
      if (keptWhole) {
        write = false
        content = input.content
        steps.push('模型交回了整份文件，片段没有写回去。')
      } else {
        content = applySlice(input.content, slice.start, slice.end, parsed.content)
        write = content !== input.content
      }
    }
    if (result.reasoning) steps.push(result.reasoning.split('\n').map((line) => line.trim()).filter(Boolean)[0]?.slice(0, 180) || '')
    steps.push(...parsed.steps)
    if (!write && !keptWhole) steps.push(input.mode === 'agent' ? '模型决定不改文件。' : '这一步只说明，不写入。')
    return { ok: true, write, content: write ? content : input.content, reply: parsed.reply, steps: steps.filter(Boolean) }
  } catch {
    return { ok: false, write: false, content: input.content, reply: `没有连上 ${input.label}，文件没有改。`, steps, error: '没有连上' }
  }
}

function acceptCommand(raw: string) {
  const line = unwrapFence(raw).split('\n').map((item) => item.trim()).filter(Boolean)[0] || ''
  if (!line || line.toUpperCase() === 'NONE' || line.length > 500) return ''
  if (/\b(format|shutdown|restart-computer|diskpart|cipher)\b/i.test(line)) return ''
  return line
}

export function parseRepair(raw: string, original: string) {
  const reply = between(raw, '<<<REPLY>>>', '<<<STEPS>>>')
  const steps = between(raw, '<<<STEPS>>>', '<<<CMD>>>')
    .split('\n')
    .map((line) => line.replace(/^\d+[.\u3001]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 4)
  const command = acceptCommand(between(raw, '<<<CMD>>>', '<<<FILE>>>'))
  const file = unwrapFence(between(raw, '<<<FILE>>>', '<<<END>>>'))
  const write = Boolean(file) && file !== 'NONE' && file !== original
  const content = write && original.endsWith('\n') && !file.endsWith('\n') ? `${file}\n` : file
  return { command, write, content: write ? content : original, reply: reply || '已根据终端报错处理。', steps }
}

const repairSystemPrompt = [
  '用户把终端或控制台的报错贴进对话，并要求修好。',
  '你要像编程助手一样动手解决，不要只解释原因。',
  '命令找不到、依赖没安装、启动脚本失败时，给出一条在项目目录执行的命令。',
  '报错来自当前源码时，给出修改后的完整文件。',
  '环境或命令问题不要改无关的页面文件，FILE 写 NONE。',
  '只输出下面的标记，不要输出标记以外的文字。',
  '<<<REPLY>>>',
  '一句中文，说明你执行了什么，或改了哪个文件。',
  '<<<STEPS>>>',
  '用中文写出判断，每行一步，最多 4 行。',
  '<<<CMD>>>',
  '一条要在项目目录执行的命令。不需要执行命令时只写 NONE。',
  '<<<FILE>>>',
  '要改当前文件时放完整内容，不要用代码块包裹。不改文件时只写 NONE。',
  '<<<END>>>',
].join('\n')

export async function repairWithModel(input: {
  label: string
  providerId: string
  providers: Provider[]
  instruction: string
  memory: string
  fileName: string
  content: string
  cwd: string
}): Promise<ModelResult & { command: string }> {
  const chosen = modelTarget(input.label, input.providerId, input.providers)
  const steps = [`把终端报错发给 ${input.label}，让它给出要执行的命令或要改的文件。`]
  if (!chosen.target) {
    return { ok: false, write: false, command: '', content: input.content, reply: chosen.error || '还不能调用模型。', steps, error: chosen.error }
  }
  try {
    const result = await complete({
      base: chosen.target.base,
      secret: chosen.target.secret,
      model: chosen.target.model,
      messages: [
        { role: 'system', content: repairSystemPrompt },
        {
          role: 'user',
          content: [
            input.memory ? `任务上下文：\n${input.memory}` : '',
            `项目目录：${input.cwd || '未知'}`,
            input.fileName ? `当前打开的文件：${input.fileName}` : '当前没有打开文件。',
            input.content ? `当前文件内容：\n${input.content.slice(0, 12000)}` : '',
            `用户贴来的报错：\n${input.instruction}`,
          ].filter(Boolean).join('\n\n'),
        },
      ],
    })
    if (!result.ok || !result.text) {
      return { ok: false, write: false, command: '', content: input.content, reply: result.error || `${input.label} 没有返回。`, steps, error: result.error }
    }
    const parsed = parseRepair(result.text, input.content)
    steps.push(...parsed.steps)
    return { ok: true, write: parsed.write, command: parsed.command, content: parsed.content, reply: parsed.reply, steps }
  } catch {
    return { ok: false, write: false, command: '', content: input.content, reply: `没有连上 ${input.label}。`, steps, error: '没有连上' }
  }
}
