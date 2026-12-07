import type { Provider, WorkMode } from './data'
import { applySlice, trimFile } from './fileSlice'

export type ModelResult = {
  ok: boolean
  write: boolean
  content: string
  reply: string
  steps: string[]
  error?: string
}

type ChatPayload = {
  base: string
  secret: string
  model: string
  messages: { role: 'system' | 'user'; content: string }[]
}

function usableSecret(secret: string | undefined) {
  const value = String(secret || '').trim()
  if (!value || value.includes('•') || value.includes('*')) return ''
  return value
}

export function modelTarget(label: string, providerId: string, providers: Provider[]) {
  const current = providers.find((item) => item.id === providerId) ?? providers[0]
  const ollama = providers.find((item) => item.local || item.id === 'ollama')
  const deepseek = providers.find((item) => item.id === 'deepseek') ?? current
  if (label === 'DeepSeek V3' || label === 'deepseek-chat') {
    const secret = usableSecret(deepseek?.secret)
    if (!secret) return { error: 'DeepSeek 的密钥还没填。到设置里贴上密钥后，才能用它改文件。' }
    return { target: { model: 'deepseek-chat', base: deepseek?.base || 'https://api.deepseek.com', secret } }
  }
  if (label === 'DeepSeek R1' || label === 'deepseek-reasoner') {
    const secret = usableSecret(deepseek?.secret)
    if (!secret) return { error: 'DeepSeek 的密钥还没填。到设置里贴上密钥后，才能用它改文件。' }
    return { target: { model: 'deepseek-reasoner', base: deepseek?.base || 'https://api.deepseek.com', secret } }
  }
  const localName = Boolean(current?.local) || /llama|qwen|mistral|gemma|phi|codellama/i.test(label)
  if (localName) {
    return { target: { model: label || ollama?.model || 'llama3.1', base: ollama?.base || 'http://127.0.0.1:11434', secret: '' } }
  }
  const secret = usableSecret(current?.secret)
  if (!secret) return { error: `${current?.name || '当前服务'} 的密钥还没填，模型还不能改文件。` }
  return { target: { model: label || current?.model || '', base: current?.base || '', secret } }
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
    return await response.json() as { ok: boolean; text?: string; reasoning?: string; error?: string }
  }
  if (window.vecarbon?.completeChat) return window.vecarbon.completeChat(payload)
  return { ok: false, error: '当前窗口还不能调用模型。' }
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
