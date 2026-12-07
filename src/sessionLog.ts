export type SessionTurn = {
  role: 'user' | 'assistant'
  text: string
}

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return await response.json() as { ok: boolean; memory?: string; hits?: number; compress?: { source: string; upto: number } | null; error?: string }
}

export async function sessionMemory(id: string, messages: SessionTurn[], query = '') {
  if (window.vecarbon?.sessionMemory) return window.vecarbon.sessionMemory(id, messages, query)
  if (import.meta.env.DEV) return post('/__vecarbon/session/memory', { id, messages, query })
  return { ok: false, error: '当前窗口还不能保存任务日志。' }
}

export async function sessionAppend(id: string, event: { t: 'user' | 'assistant' | 'summary'; text: string; file?: string; wrote?: boolean; upto?: number }) {
  if (window.vecarbon?.sessionAppend) return window.vecarbon.sessionAppend(id, event)
  if (import.meta.env.DEV) return post('/__vecarbon/session/append', { id, event })
  return { ok: false, error: '当前窗口还不能保存任务日志。' }
}

export async function sessionBind(dir: string, id: string, title = '') {
  if (!dir || !id) return { ok: false, error: '没有项目目录。' }
  if (window.vecarbon?.sessionBind) return window.vecarbon.sessionBind(dir, id, title)
  if (import.meta.env.DEV) return post('/__vecarbon/session/bind', { dir, id, title })
  return { ok: false, error: '当前窗口还不能按项目记住对话。' }
}

export async function sessionLatest(dir: string) {
  if (!dir) return { ok: false, error: '没有项目目录。' }
  if (window.vecarbon?.sessionLatest) return window.vecarbon.sessionLatest(dir)
  if (import.meta.env.DEV) {
    const response = await fetch(`/__vecarbon/session/latest?dir=${encodeURIComponent(dir)}`)
    return await response.json() as { ok: boolean; id?: string; title?: string; messages?: SessionTurn[]; error?: string }
  }
  return { ok: false, error: '当前窗口还不能按项目找回对话。' }
}
