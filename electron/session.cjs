const fs = require('fs')
const os = require('os')
const path = require('path')
const { expandUser } = require('./paths.cjs')

const PLACEHOLDER = '正在把文件发给模型。'
const BUDGET = 20000

function sessionsDir() {
  return path.join(os.homedir(), '.vecarbon', 'sessions')
}

function sessionFile(id) {
  const safe = String(id || '').trim()
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(safe)) return ''
  return path.join(sessionsDir(), `${safe}.jsonl`)
}

function normalize(event) {
  const kind = event?.t === 'assistant' || event?.t === 'summary' ? event.t : event?.t === 'user' ? 'user' : ''
  const text = String(event?.text || '').trim()
  if (!kind || !text || text === PLACEHOLDER) return null
  const row = { t: kind, text: text.slice(0, 20000), at: Date.now() }
  if (kind === 'assistant' && event.file) row.file = String(event.file).slice(0, 240)
  if (kind === 'assistant' && event.wrote) row.wrote = true
  if (kind === 'summary' && Number.isInteger(event?.upto) && event.upto >= 0) row.upto = event.upto
  return row
}

function readEvents(id) {
  const file = sessionFile(id)
  if (!file) return { ok: false, error: '任务编号无效。' }
  if (!fs.existsSync(file)) return { ok: true, events: [] }
  const events = []
  for (const line of fs.readFileSync(file, 'utf8').split(/\n/)) {
    if (!line.trim()) continue
    try {
      const row = normalize(JSON.parse(line))
      if (row) events.push(row)
    } catch {
      // a torn final line is ignored; earlier lines stay the source of truth
    }
  }
  return { ok: true, events: events.length > 400 ? events.slice(-400) : events }
}

function appendSession(id, event) {
  const file = sessionFile(id)
  const row = normalize(event)
  if (!file) return { ok: false, error: '任务编号无效。' }
  if (!row) return { ok: false, error: '这条日志没有内容。' }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.appendFileSync(file, `${JSON.stringify(row)}\n`, 'utf8')
  return { ok: true }
}

function seedSession(id, messages) {
  const file = sessionFile(id)
  if (!file) return { ok: false, error: '任务编号无效。' }
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return { ok: true, seeded: false }
  const rows = Array.isArray(messages) ? messages : []
  for (const message of rows) {
    const kind = message?.role === 'assistant' ? 'assistant' : message?.role === 'user' ? 'user' : ''
    if (!kind) continue
    appendSession(id, { t: kind, text: message.text })
  }
  return { ok: true, seeded: true }
}

function formatEvent(event, compact) {
  const text = String(event.text || '').replace(/\s+/g, ' ').trim()
  const body = compact ? text.slice(0, 180) : text
  if (!body) return ''
  if (event.t === 'summary') return `更早的记录：${body}`
  if (event.t === 'user') return `用户：${body}`
  const file = event.file ? `（${event.wrote ? '已改' : '看过'} ${event.file}）` : ''
  return `助手：${body}${file}`
}

const STOP_GRAMS = new Set(['一下', '这个', '那个', '什么', '我们', '可以', '已经', '没有', '一个', '然后', '现在', '还是', '不是', '就是', '这次', '上次', '怎么', '如何', '一点', '这里', '那里', '因为', '所以', '如果'])

function tokensOf(text) {
  const found = new Set()
  for (const word of String(text || '').toLowerCase().match(/[a-z0-9_./\\-]{2,}/g) || []) found.add(word)
  return found
}

function turnsOf(events) {
  const turns = []
  let current = null
  for (const event of events) {
    if (!event || event.t === 'summary') continue
    if (event.t === 'user' || !current) {
      current = { events: [event] }
      turns.push(current)
      continue
    }
    current.events.push(event)
  }
  return turns
}

function scoreTurn(turn, query) {
  const text = turn.events.map((event) => `${event.text || ''}\n${event.file || ''}`).join('\n').toLowerCase()
  let score = 0
  for (const run of String(query || '').toLowerCase().match(/[\u4e00-\u9fff]{2,}/g) || []) {
    if (text.includes(run)) {
      score += run.length * 2
      continue
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      const gram = run.slice(index, index + 2)
      if (!STOP_GRAMS.has(gram) && text.includes(gram)) score += 2
    }
  }
  for (const token of tokensOf(query)) {
    if (text.includes(token)) score += 3
  }
  for (const event of turn.events) {
    const file = String(event.file || '').toLowerCase()
    if (file && String(query || '').toLowerCase().includes(file)) score += 5
  }
  return score
}

function renderTurns(turns) {
  return turns.map((turn) => turn.events.map((event) => {
    const line = formatEvent(event, false)
    return line.length > 2000 ? `${line.slice(0, 2000)}…` : line
  }).filter(Boolean).join('\n')).filter(Boolean).join('\n')
}

function indexSession(events, query) {
  const turns = turnsOf(events)
  if (!turns.length) return { memory: '', hits: 0 }
  const recent = turns.slice(-Math.min(3, turns.length))
  const older = turns.slice(0, -recent.length)
  const picked = older
    .map((turn, index) => ({ turn, index, score: scoreTurn(turn, query) }))
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 4)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.turn)
  while (picked.length > 1 && `${renderTurns(picked)}\n${renderTurns(recent)}`.length > 12000) picked.shift()
  const parts = []
  if (picked.length) parts.push(`相关的较早记录：\n${renderTurns(picked)}`)
  parts.push(`最近的对话：\n${renderTurns(recent)}`)
  return { memory: parts.join('\n\n'), hits: picked.length }
}

function latestSummary(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.t === 'summary' && Number.isInteger(event.upto)) return event
  }
  return null
}

function compressionPlan(events) {
  const list = (Array.isArray(events) ? events : []).filter((event) => event.t !== 'summary')
  const turns = turnsOf(list)
  if (turns.length <= 3) return null
  const older = turns.slice(0, -3).flatMap((turn) => turn.events)
  const summary = latestSummary(events)
  const covered = Math.min(summary?.upto || 0, older.length)
  const fresh = older.slice(covered)
  const freshText = fresh.map((event) => formatEvent(event, false)).filter(Boolean).join('\n')
  if (freshText.length < 6000) return null
  const pieces = []
  if (summary?.text) pieces.push(`已有摘要：\n${summary.text}`)
  const body = freshText.length > 16000
    ? `更前面的原文过长，这里保留较新的一部分。\n${freshText.slice(-16000)}`
    : freshText
  pieces.push(body)
  return { source: pieces.join('\n\n'), upto: older.length }
}

function projectSession(events, query) {
  const list = (Array.isArray(events) ? events : []).filter((event) => event.t !== 'summary')
  const summary = latestSummary(events)
  const covered = Math.min(summary?.upto || 0, list.length)
  const tail = list.slice(covered)
  const head = summary?.text ? `更早的记录：${summary.text}` : ''
  const tailText = tail.map((event) => formatEvent(event, false)).filter(Boolean).join('\n')
  const asked = String(query || '').trim()
  if (!asked || tailText.length <= 6000) {
    const memory = [head, tailText].filter(Boolean).join('\n\n')
    if (memory.length <= BUDGET) return { memory, hits: 0 }
  }
  if (asked) {
    const indexed = indexSession(tail, asked)
    return { memory: [head, indexed.memory].filter(Boolean).join('\n\n'), hits: indexed.hits }
  }
  const clipped = tail.map((event) => formatEvent(event, true)).filter(Boolean).join('\n').slice(0, 8000)
  return { memory: [head, clipped].filter(Boolean).join('\n\n'), hits: 0 }
}

function sessionMemory(id, messages, query) {
  const seeded = seedSession(id, messages)
  if (!seeded.ok) return seeded
  const read = readEvents(id)
  if (!read.ok) return read
  const projected = projectSession(read.events, query)
  return { ok: true, memory: projected.memory, hits: projected.hits || 0, compress: compressionPlan(read.events) }
}

function normDir(dir) {
  const resolved = expandUser(dir).replace(/[\\/]+$/, '')
  if (!resolved || resolved === path.parse(resolved).root) return ''
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function indexFile() {
  return path.join(sessionsDir(), 'projects.json')
}

function readIndex() {
  const file = indexFile()
  if (!fs.existsSync(file)) return {}
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeIndex(index) {
  fs.mkdirSync(sessionsDir(), { recursive: true })
  fs.writeFileSync(indexFile(), JSON.stringify(index), 'utf8')
}

function titleFromEvents(events) {
  const user = events.find((event) => event.t === 'user')
  const text = String(user?.text || '').replace(/\s+/g, ' ').trim()
  if (!text) return '上次的对话'
  return text.length > 18 ? `${text.slice(0, 18)}…` : text
}

function messagesFromEvents(events) {
  return events
    .filter((event) => event.t === 'user' || event.t === 'assistant')
    .map((event) => ({ role: event.t, text: event.text }))
}

function bindProjectSession(dir, id, title) {
  const key = normDir(dir)
  if (!key || !sessionFile(id)) return { ok: false, error: '项目或任务编号无效。' }
  const index = readIndex()
  const prev = index[key] && typeof index[key] === 'object' ? index[key] : {}
  index[key] = {
    id: String(id),
    title: String(title || prev.title || '').slice(0, 80),
    at: Date.now(),
  }
  writeIndex(index)
  return { ok: true }
}

function latestProjectSession(dir) {
  const key = normDir(dir)
  if (!key) return { ok: false, error: '没有项目目录。' }
  const index = readIndex()
  const row = index[key] && index[key].id ? index[key] : null
  if (!row) return { ok: true, id: '', title: '', messages: [] }
  const read = readEvents(row.id)
  if (!read.ok) return read
  return {
    ok: true,
    id: row.id,
    title: row.title || titleFromEvents(read.events),
    messages: messagesFromEvents(read.events),
  }
}

function shotsDir(id) {
  const file = sessionFile(id)
  if (!file) return ''
  return path.join(sessionsDir(), 'images', path.basename(file, '.jsonl'))
}

function saveShots(id, images) {
  const dir = shotsDir(id)
  if (!dir || !Array.isArray(images)) return []
  fs.mkdirSync(dir, { recursive: true })
  const saved = []
  for (const image of images) {
    const match = /^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ''))
    if (!match || match[1].length > 2_800_000) continue
    const name = `${Date.now()}-${saved.length}.jpg`
    fs.writeFileSync(path.join(dir, name), Buffer.from(match[1], 'base64'))
    saved.push(name)
  }
  return saved
}

function readShot(id, name) {
  const dir = shotsDir(id)
  const safe = path.basename(String(name || ''))
  if (!dir || !safe || !/^[\w.-]+$/.test(safe)) return ''
  const file = path.join(dir, safe)
  if (!fs.existsSync(file)) return ''
  return `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`
}

function registerSession(ipcMain) {
  ipcMain.handle('session-memory', (_event, id, messages) => sessionMemory(id, messages))
  ipcMain.handle('session-append', (_event, id, event) => appendSession(id, event))
  ipcMain.handle('session-bind', (_event, dir, id, title) => bindProjectSession(dir, id, title))
  ipcMain.handle('session-latest', (_event, dir) => latestProjectSession(dir))
  ipcMain.handle('session-save-shots', (_event, id, images) => saveShots(id, images))
  ipcMain.handle('session-read-shot', (_event, id, name) => readShot(id, name))
}

module.exports = { appendSession, bindProjectSession, compressionPlan, latestProjectSession, projectSession, readEvents, registerSession, seedSession, sessionMemory }
