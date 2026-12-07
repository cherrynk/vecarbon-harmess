import { looksLikeConsoleDump } from './fileChange'

const MAX = 160000

export type TerminalCite = { path: string; start: number; end: number; token: string }

type Snapshot = { id: string; path: string; lines: string[]; plain: string }

const logs = new Map<string, Snapshot>()
const order: string[] = []

function citePattern() {
  return /@([A-Za-z]:[\\/][^\n:]*|\/[^\n:]+):(\d+)-(\d+)/g
}

function touch(id: string) {
  const index = order.indexOf(id)
  if (index >= 0) order.splice(index, 1)
  order.push(id)
}

function clip(plain: string) {
  const body = plain.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n+$/, '')
  return body.length > MAX ? body.slice(body.length - MAX) : body
}

export function formatTerminalFile(id: string, cwd: string, plain: string) {
  const dir = cwd.replace(/[\r\n]/g, ' ').trim()
  return `---\npid: ${id}\ncwd: ${dir}\n---\n${clip(plain)}\n`
}

function remember(id: string, filePath: string, content: string, plain: string) {
  logs.set(id, { id, path: filePath, lines: content.replace(/\n$/, '').split('\n'), plain })
  touch(id)
}

export function publishTerminal(id: string, cwd: string, plain: string) {
  const content = formatTerminalFile(id, cwd, plain)
  const current = logs.get(id)
  remember(id, current?.path || '', content, plain)
  void persist(id, content)
}

function bridge() {
  return typeof window === 'undefined' ? undefined : window.vecarbon
}

async function saveFile(id: string, content: string) {
  const api = bridge()
  if (api?.saveTerminalLog) return api.saveTerminalLog(id, '', content)
  if (import.meta.env?.DEV) {
    const response = await fetch('/__vecarbon/terminal-log', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, content }),
    })
    return await response.json() as { ok: boolean; path?: string }
  }
  return { ok: false }
}

const tails = new Map<string, Promise<string>>()

async function persist(id: string, content: string) {
  const run = async () => {
    const saved = await saveFile(id, content)
    const current = logs.get(id)
    if (!saved.ok || !saved.path || !current || current.id !== id) return ''
    current.path = saved.path
    return saved.path
  }
  const previous = tails.get(id) || Promise.resolve('')
  const next = previous.then(run, run)
  tails.set(id, next)
  return next
}

export async function flushTerminal(id: string) {
  const log = logs.get(id)
  if (!log) return ''
  if (log.path) return log.path
  return persist(id, `${log.lines.join('\n')}\n`)
}

function normalizeLines(text: string) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').map((line) => line.replace(/[ \t]+$/, ''))
}

function worthCiting(text: string, lineCount: number) {
  return looksLikeConsoleDump(text) || lineCount >= 4 || text.trim().length >= 120
}

function spanIn(lines: string[], needle: string[]) {
  const source = lines.map((line) => line.replace(/[ \t]+$/, ''))
  if (!needle.length || needle.length > source.length) return null
  for (let i = source.length - needle.length; i >= 0; i -= 1) {
    let matched = true
    for (let j = 0; j < needle.length; j += 1) {
      const line = needle[j]
      const row = source[i + j]
      const edge = j === 0 || j === needle.length - 1
      if (edge ? row.includes(line) && (line.length >= 8 || line === row) : row === line) continue
      matched = false
      break
    }
    if (matched) return { start: i + 1, end: i + needle.length }
  }
  return null
}

function matchLogs(text: string) {
  const needle = normalizeLines(text)
  while (needle.length && needle[0] === '') needle.shift()
  while (needle.length && needle[needle.length - 1] === '') needle.pop()
  if (!needle.length || !worthCiting(text, needle.length)) return null
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const log = logs.get(order[index])
    if (!log) continue
    const span = spanIn(log.lines, needle)
    if (span) return { id: log.id, path: log.path, ...span }
  }
  return null
}

export function locateTerminalPaste(text: string) {
  const hit = matchLogs(text)
  if (!hit) return null
  return { id: hit.id, start: hit.start, end: hit.end }
}

export function mightFoldPaste(text: string) {
  const body = text.replace(/\r\n/g, '\n').trim()
  if (!body) return false
  return Boolean(matchLogs(body)) || looksLikeConsoleDump(body)
}

function tokenOf(path: string, start: number, end: number) {
  return `@${path}:${start}-${end}`
}

export async function resolveTerminalCite(text: string): Promise<string | null> {
  const hit = matchLogs(text)
  if (hit) {
    const file = hit.path || await flushTerminal(hit.id)
    return file ? tokenOf(file, hit.start, hit.end) : null
  }
  if (!looksLikeConsoleDump(text)) return null
  const id = `paste-${Date.now()}`
  const content = `${clip(text)}\n`
  const saved = await saveFile(id, content)
  if (!saved.ok || !saved.path) return null
  remember(id, saved.path, content, text)
  const count = content.replace(/\n$/, '').split('\n').length
  return tokenOf(saved.path, 1, count)
}

export function extractCites(value: string) {
  return [...value.matchAll(citePattern())].map((match) => match[0])
}

export function stripCites(value: string) {
  return value.replace(citePattern(), '').replace(/^\n+/, '').replace(/\n+$/, '')
}

export function joinDraft(cites: string[], prose: string) {
  const unique = cites.filter((item, index) => cites.indexOf(item) === index)
  const body = prose.replace(/^\n+/, '')
  if (!unique.length) return body
  if (!body.trim()) return unique.join('\n')
  return `${unique.join('\n')}\n${body}`
}

export function citeLabel(text: string) {
  const cites = extractCites(text)
  if (!cites.length || stripCites(text).trim().length > 18) return ''
  const one = cites[0].match(/([^\\/]+):(\d+)-(\d+)$/)
  if (!one) return ''
  const extra = cites.length > 1 ? ` 等 ${cites.length} 段` : ''
  return `终端 ${one[1]}:${one[2]}-${one[3]}${extra}`
}

async function readRange(file: string, start: number, end: number) {
  for (const log of logs.values()) {
    if (log.path !== file) continue
    return log.lines.slice(start - 1, end).join('\n')
  }
  const api = bridge()
  if (api?.readTerminalLog) {
    const read = await api.readTerminalLog(file, start, end)
    return read.ok ? read.text || '' : ''
  }
  if (import.meta.env?.DEV) {
    const response = await fetch(`/__vecarbon/terminal-log?file=${encodeURIComponent(file)}&start=${start}&end=${end}`)
    const read = await response.json() as { ok: boolean; text?: string }
    return read.ok ? read.text || '' : ''
  }
  return ''
}

export async function expandTerminalCites(text: string) {
  const matches = [...text.matchAll(citePattern())]
  if (!matches.length) return text
  let next = text
  const seen = new Set<string>()
  for (const match of matches) {
    const token = match[0]
    if (seen.has(token)) continue
    seen.add(token)
    const body = await readRange(match[1], Number(match[2]), Number(match[3]))
    if (!body) continue
    next = next.split(token).join(`终端记录 ${match[1]} 第 ${match[2]}-${match[3]} 行：\n${body}`)
  }
  return next
}
