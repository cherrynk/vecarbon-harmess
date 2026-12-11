function chatUrl(base) {
  const trimmed = String(base || '').trim().replace(/\/$/, '')
  if (!trimmed) return ''
  if (trimmed.endsWith('/chat/completions')) return trimmed
  if (trimmed.endsWith('/v1')) return `${trimmed}/chat/completions`
  if (/11434$/.test(trimmed)) return `${trimmed}/v1/chat/completions`
  return `${trimmed}/chat/completions`
}

function messageText(message) {
  if (!message) return ''
  if (typeof message.content === 'string') return message.content
  if (Array.isArray(message.content)) return message.content.map((part) => part?.text || '').join('')
  return ''
}

let activeChat = null

function cancelChat() {
  if (!activeChat) return
  activeChat.abort('stop')
}

async function completeChat(payload) {
  const model = String(payload?.model || '').trim()
  const url = chatUrl(payload?.base)
  const messages = Array.isArray(payload?.messages) ? payload.messages : []
  if (!url || !model || !messages.length) return { ok: false, error: '还没有选好模型和地址。' }
  const headers = { 'content-type': 'application/json' }
  const secret = String(payload?.secret || '').trim()
  if (secret) headers.authorization = `Bearer ${secret}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90000)
  activeChat = controller
  try {
    const body = { model, messages, temperature: 0.2, stream: false }
    const tools = Array.isArray(payload?.tools) ? payload.tools : []
    if (tools.length) {
      body.tools = tools
      body.tool_choice = 'auto'
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (controller.signal.reason === 'stop') return { ok: false, stopped: true }
    const raw = await response.text()
    if (!response.ok) {
      return { ok: false, error: `${model} 返回 ${response.status}。${raw.slice(0, 160)}` }
    }
    const data = JSON.parse(raw)
    const message = data.choices?.[0]?.message || data.message
    const text = messageText(message)
    const toolCalls = (Array.isArray(message?.tool_calls) ? message.tool_calls : []).flatMap((call, index) => {
      const name = String(call?.function?.name || '').trim()
      if (!name) return []
      const args = call?.function?.arguments
      return [{
        id: String(call?.id || `call-${index}`),
        name,
        arguments: typeof args === 'string' ? args : JSON.stringify(args || {}),
      }]
    })
    if (!text && !toolCalls.length) return { ok: false, error: `${model} 没有返回内容。` }
    return {
      ok: true,
      text,
      toolCalls,
      reasoning: typeof message?.reasoning_content === 'string' ? message.reasoning_content : '',
    }
  } catch {
    if (controller.signal.reason === 'stop') return { ok: false, stopped: true }
    const local = /127\.0\.0\.1:11434|localhost:11434/.test(url)
    return {
      ok: false,
      error: local
        ? `没有连上 ${model}。先启动本机的 Ollama，并确认已经拉取这个模型。`
        : `没有连上 ${model}。检查接口地址和密钥后再试。`,
    }
  } finally {
    clearTimeout(timer)
    if (activeChat === controller) activeChat = null
  }
}

function modelsUrl(base) {
  const trimmed = String(base || '').trim().replace(/\/$/, '')
  if (!trimmed || trimmed === 'https:/' || trimmed === 'http:/') return ''
  if (trimmed.endsWith('/models')) return trimmed
  if (trimmed.endsWith('/chat/completions')) return trimmed.replace(/\/chat\/completions$/, '/models')
  if (/11434$/.test(trimmed)) return `${trimmed}/v1/models`
  if (trimmed.endsWith('/v1')) return `${trimmed}/models`
  return `${trimmed}/models`
}

function realSecret(secret) {
  const value = String(secret || '').trim()
  if (!value || value.includes('•') || value.includes('*')) return ''
  return value
}

function modelIds(data) {
  const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : []
  const ids = rows.map((item) => String(item?.id || item?.name || '').trim()).filter(Boolean)
  return [...new Set(ids)].slice(0, 40)
}

function failureText(status, detail) {
  if (status === 401 || status === 403) return '密钥没有通过校验。'
  if (status === 404) return '这个地址没有模型列表。确认它是兼容 OpenAI 的接口。'
  const extra = String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return extra ? `接口返回 ${status}：${extra}` : `接口返回 ${status}。`
}

async function probeProvider(payload) {
  const url = modelsUrl(payload?.base)
  if (!url) return { ok: false, error: '先填写接口地址。' }
  const local = Boolean(payload?.local) || /127\.0\.0\.1|localhost/.test(url)
  const secret = realSecret(payload?.secret)
  if (!local && !secret) return { ok: false, error: '先填上真实的 API 密钥，再测试连接。' }
  const headers = { accept: 'application/json' }
  if (secret) headers.authorization = `Bearer ${secret}`
  const started = Date.now()
  try {
    const response = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(15000) })
    const ms = Date.now() - started
    const raw = await response.text()
    let data = null
    try { data = JSON.parse(raw) } catch { data = null }
    if (!response.ok) {
      return { ok: false, ms, error: failureText(response.status, data?.error?.message || data?.message || (data ? '' : raw)) }
    }
    const models = modelIds(data)
    if (!models.length) return { ok: false, ms, error: '连上了，但没有读到模型。' }
    return { ok: true, ms, models }
  } catch {
    return {
      ok: false,
      error: local
        ? '没有连上本机服务。先确认它已经启动。'
        : '没有连上这个接口。检查地址和网络后再试。',
    }
  }
}

function registerChat(ipcMain) {
  ipcMain.handle('complete-chat', (_event, payload) => completeChat(payload))
  ipcMain.handle('cancel-chat', () => cancelChat())
  ipcMain.handle('probe-provider', (_event, payload) => probeProvider(payload))
}

module.exports = { completeChat, probeProvider, registerChat, chatUrl }
