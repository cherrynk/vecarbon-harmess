const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { StringDecoder } = require('string_decoder')

const bridgePath = path.join(__dirname, 'pty_bridge.py')
const MAX_REPLAY = 180000

/** @type {TerminalSession | null} */
let active = null
let nextId = 1

/**
 * @typedef {object} TerminalSession
 * @property {number} id
 * @property {import('child_process').ChildProcess | null} proc
 * @property {import('stream').Writable | null} control
 * @property {import('electron').WebContents | null} sender
 * @property {string} replay
 * @property {number} n
 * @property {string} cwd
 * @property {string} requested
 * @property {boolean} fallback
 * @property {boolean} exited
 * @property {boolean} exitNotified
 * @property {number | null} code
 */

function resolveDir(input) {
  const home = os.homedir()
  let requested = String(input || '').trim() || home
  if (requested === '~') requested = home
  else if (requested.startsWith('~/')) requested = path.join(home, requested.slice(2))
  requested = path.resolve(requested)
  try {
    if (fs.statSync(requested).isDirectory()) return { cwd: requested, requested, fallback: false }
  } catch {
    // The configured folder is missing; the shell still needs a real directory.
  }
  return { cwd: home, requested, fallback: requested !== home }
}

function sanitize(cols, rows) {
  const width = Number(cols)
  const height = Number(rows)
  return {
    cols: Number.isFinite(width) ? Math.max(2, Math.min(500, Math.floor(width))) : 80,
    rows: Number.isFinite(height) ? Math.max(2, Math.min(300, Math.floor(height))) : 24,
  }
}

function pythonBin() {
  if (fs.existsSync('/usr/bin/python3')) return '/usr/bin/python3'
  return 'python3'
}

function send(sender, channel, payload) {
  if (!sender || sender.isDestroyed()) return
  sender.send(channel, payload)
}

function snapshot(session) {
  return {
    id: session.id,
    n: session.n,
    replay: session.replay,
    cwd: session.cwd,
    requested: session.requested,
    fallback: session.fallback,
    exited: session.exited,
    code: session.code,
  }
}

function push(session, text) {
  if (!text) return
  session.n += 1
  session.replay += text
  if (session.replay.length > MAX_REPLAY) {
    const start = session.replay.length - (MAX_REPLAY - 20000)
    const newline = session.replay.indexOf('\n', start)
    session.replay = session.replay.slice(newline === -1 ? start : newline + 1)
  }
  send(session.sender, 'terminal:data', { id: session.id, n: session.n, data: text })
}

function finish(session, code, message) {
  if (session.exitNotified) return
  session.exitNotified = true
  session.exited = true
  session.code = code
  if (message) push(session, message)
  send(session.sender, 'terminal:exit', { id: session.id, code })
}

function kill(session) {
  if (!session || session.exitNotified) {
    if (session?.proc && !session.exited) {
      try { session.proc.kill('SIGHUP') } catch { /* already gone */ }
    }
    return
  }
  session.exitNotified = true
  session.exited = true
  try { session.control?.end() } catch { /* pipe already closed */ }
  const proc = session.proc
  if (!proc) return
  try { proc.kill('SIGHUP') } catch { /* already gone */ }
  const timer = setTimeout(() => {
    try { proc.kill('SIGKILL') } catch { /* already gone */ }
  }, 500)
  proc.once('exit', () => clearTimeout(timer))
}

function createSession(sender, opts) {
  const place = resolveDir(opts?.cwd)
  const size = sanitize(opts?.cols, opts?.rows)
  /** @type {TerminalSession} */
  const session = {
    id: nextId++,
    proc: null,
    control: null,
    sender,
    replay: '',
    n: 0,
    cwd: place.cwd,
    requested: place.requested,
    fallback: place.fallback,
    cols: size.cols,
    rows: size.rows,
    exited: false,
    exitNotified: false,
    code: null,
  }

  if (process.platform === 'win32') {
    finish(session, 1, '\r\n当前终端只支持 macOS 和 Linux。\r\n')
    return session
  }
  if (!fs.existsSync(bridgePath)) {
    finish(session, 1, '\r\n找不到终端桥接程序。\r\n')
    return session
  }

  const proc = spawn(pythonBin(), ['-u', bridgePath], {
    cwd: place.cwd,
    env: {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      VECARBON_CWD: place.cwd,
      VECARBON_COLS: String(size.cols),
      VECARBON_ROWS: String(size.rows),
    },
    stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
  })
  session.proc = proc
  session.control = proc.stdio[3]
  const decodeOut = new StringDecoder('utf8')
  const decodeErr = new StringDecoder('utf8')

  const guard = (stream) => stream?.on('error', () => {})
  guard(proc.stdin)
  guard(proc.stdout)
  guard(proc.stderr)
  guard(session.control)

  proc.stdout?.on('data', (chunk) => push(session, decodeOut.write(chunk)))
  proc.stderr?.on('data', (chunk) => push(session, decodeErr.write(chunk)))
  proc.on('error', (error) => finish(session, 1, `\r\n无法启动终端：${error.message}\r\n`))
  proc.on('exit', (code) => {
    push(session, decodeOut.end())
    push(session, decodeErr.end())
    const status = code ?? 0
    const line = status === 0
      ? '\r\n\x1b[90m会话已结束\x1b[0m\r\n'
      : `\r\n\x1b[90m会话已结束，退出码 ${status}\x1b[0m\r\n`
    finish(session, status, line)
  })
  return session
}

function registerTerminal(ipcMain) {
  ipcMain.handle('terminal:attach', (event, opts) => {
    if (!active || active.exited) active = createSession(event.sender, opts)
    else active.sender = event.sender
    const size = sanitize(opts?.cols, opts?.rows)
    writeResize(active, size.cols, size.rows)
    return snapshot(active)
  })

  ipcMain.handle('terminal:restart', (event, opts) => {
    if (active) kill(active)
    active = createSession(event.sender, opts)
    return snapshot(active)
  })

  ipcMain.on('terminal:write', (_event, payload) => {
    if (!active || active.exited || !active.proc?.stdin) return
    if (!payload || payload.id !== active.id) return
    const data = String(payload.data ?? '').slice(0, 200000)
    if (!data) return
    try { active.proc.stdin.write(data) } catch { /* shell already closed */ }
  })

  ipcMain.on('terminal:resize', (_event, payload) => {
    if (!active || payload?.id !== active.id) return
    const size = sanitize(payload.cols, payload.rows)
    writeResize(active, size.cols, size.rows)
  })
}

function writeResize(session, cols, rows) {
  if (!session.control || session.exited) return
  if (session.cols === cols && session.rows === rows) return
  session.cols = cols
  session.rows = rows
  try { session.control.write(`${JSON.stringify({ cols, rows })}\n`) } catch { /* shell already closed */ }
}

function disposeTerminals() {
  if (!active) return
  const current = active
  active = null
  kill(current)
}

module.exports = { registerTerminal, disposeTerminals, resolveDir }
