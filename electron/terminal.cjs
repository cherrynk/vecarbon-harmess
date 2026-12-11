const { spawn } = require('child_process')
const fs = require('fs')
const net = require('net')
const os = require('os')
const path = require('path')
const { StringDecoder } = require('string_decoder')

const bridgePath = path.join(__dirname, 'pty_bridge.py')

function bridgeFile() {
  const marker = `${path.sep}app.asar${path.sep}`
  const unpacked = bridgePath.replace(marker, `${path.sep}app.asar.unpacked${path.sep}`)
  if (unpacked !== bridgePath && fs.existsSync(unpacked)) return unpacked
  return bridgePath
}
const MAX_REPLAY = 180000

/** @type {Map<number, TerminalSession>} */
const sessions = new Map()
const boundSenders = new WeakSet()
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

function findNodeBin() {
  const dirs = []
  const push = (dir) => {
    const place = String(dir || '').trim()
    if (!place || dirs.some((item) => item.toLowerCase() === place.toLowerCase())) return
    try {
      if (fs.existsSync(path.join(place, 'npm.cmd')) || fs.existsSync(path.join(place, 'npm')) || fs.existsSync(path.join(place, 'node.exe')) || fs.existsSync(path.join(place, 'node'))) dirs.push(place)
    } catch {
      // unreadable directory is skipped
    }
  }
  for (const dir of String(process.env.Path || process.env.PATH || '').split(path.delimiter)) push(dir)
  const local = process.env.LOCALAPPDATA || ''
  if (local) {
    const portable = path.join(local, 'node-portable')
    if (fs.existsSync(portable)) {
      for (const name of fs.readdirSync(portable)) push(path.join(portable, name))
    }
    push(path.join(local, 'Programs', 'nodejs'))
  }
  if (process.env.ProgramFiles) push(path.join(process.env.ProgramFiles, 'nodejs'))
  if (process.env.NVM_SYMLINK) push(process.env.NVM_SYMLINK)
  const home = os.homedir()
  push(path.join(home, '.volta', 'bin'))
  push(path.join(home, '.local', 'share', 'fnm'))
  if (process.platform !== 'win32') {
    push('/opt/homebrew/bin')
    push('/usr/local/bin')
    push(path.join(home, '.fnm', 'aliases', 'default', 'bin'))
    push(path.join(home, 'n', 'bin'))
    const nvm = path.join(home, '.nvm', 'versions', 'node')
    if (fs.existsSync(nvm)) {
      const latest = fs.readdirSync(nvm)
        .filter((name) => /^v\d+/.test(name))
        .sort((a, b) => versionRank(a) - versionRank(b))
        .pop()
      if (latest) push(path.join(nvm, latest, 'bin'))
    }
  }
  return dirs[0] || ''
}

function versionRank(name) {
  const parts = String(name).replace(/^v/, '').split('.').map((part) => Number(part) || 0)
  return parts[0] * 1000000 + (parts[1] || 0) * 1000 + (parts[2] || 0)
}

function shellEnv() {
  const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' }
  if (process.platform === 'win32') {
    let current = ''
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() !== 'path') continue
      if (!current && env[key]) current = String(env[key])
      delete env[key]
    }
    env.Path = current
  }
  const bin = findNodeBin()
  if (!bin) return env
  const current = process.platform === 'win32' ? (env.Path || '') : (env.PATH || env.Path || '')
  const listed = current.split(path.delimiter).some((item) => item.toLowerCase() === bin.toLowerCase())
  if (listed) return env
  const next = `${bin}${path.delimiter}${current}`
  if (process.platform === 'win32') env.Path = next
  else env.PATH = next
  return env
}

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

function loadPty() {
  try {
    return require('node-pty')
  } catch {
    return null
  }
}

function windowsShells() {
  const shells = []
  if (process.env.VECARBON_SHELL) shells.push(process.env.VECARBON_SHELL)
  shells.push('powershell.exe', process.env.COMSPEC || 'cmd.exe')
  return shells.filter(Boolean)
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
  if (!session) return
  if (session.exitNotified) {
    if (session.pty) {
      try { session.pty.kill() } catch { /* already gone */ }
    } else if (session.proc && !session.exited) {
      try { session.proc.kill('SIGHUP') } catch { /* already gone */ }
    }
    return
  }
  session.exitNotified = true
  session.exited = true
  if (session.pty) {
    try { session.pty.kill() } catch { /* already gone */ }
    return
  }
  try { session.control?.end() } catch { /* pipe already closed */ }
  const proc = session.proc
  if (!proc) return
  try { proc.kill('SIGHUP') } catch { /* already gone */ }
  const timer = setTimeout(() => {
    try { proc.kill('SIGKILL') } catch { /* already gone */ }
  }, 500)
  proc.once('exit', () => clearTimeout(timer))
}

function blankSession(sender, opts) {
  const place = resolveDir(opts?.cwd)
  const size = sanitize(opts?.cols, opts?.rows)
  return {
    id: nextId++,
    proc: null,
    pty: null,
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
}

function watchExit(session, status) {
  const line = status === 0
    ? '\r\n\x1b[90m会话已结束\x1b[0m\r\n'
    : `\r\n\x1b[90m会话已结束，退出码 ${status}\x1b[0m\r\n`
  finish(session, status, line)
}

function createWindowsSession(sender, opts) {
  const session = blankSession(sender, opts)
  const pty = loadPty()
  if (!pty) {
    finish(session, 1, '\r\n没有加载到 Windows 终端组件。在项目目录执行 npm run rebuild:native 后重开。\r\n')
    return session
  }
  let proc = null
  let lastError = null
  const command = String(opts?.command || '').trim()
  for (const shell of windowsShells()) {
    const powershell = /powershell\.exe$|pwsh(\.exe)?$/i.test(shell)
    const args = command
      ? (powershell ? ['-NoLogo', '-NoExit', '-Command', command] : ['/K', command])
      : (powershell ? ['-NoLogo'] : [])
    try {
      proc = pty.spawn(shell, args, {
        name: 'xterm-256color',
        cols: session.cols,
        rows: session.rows,
        cwd: session.cwd,
        env: shellEnv(),
        useConpty: true,
      })
      break
    } catch (error) {
      lastError = error
    }
  }
  if (!proc) {
    finish(session, 1, `\r\n无法启动终端：${lastError?.message || '没有可用的 shell'}\r\n`)
    return session
  }
  session.pty = proc
  proc.onData((data) => push(session, data))
  proc.onExit(({ exitCode }) => watchExit(session, exitCode ?? 0))
  return session
}

function createSession(sender, opts) {
  if (process.platform === 'win32') return createWindowsSession(sender, opts)
  const place = resolveDir(opts?.cwd)
  const size = sanitize(opts?.cols, opts?.rows)
  /** @type {TerminalSession} */
  const session = blankSession(sender, opts)
  session.cols = size.cols
  session.rows = size.rows
  const bridge = bridgeFile()
  if (!fs.existsSync(bridge)) {
    finish(session, 1, '\r\n找不到终端桥接程序。\r\n')
    return session
  }

  const proc = spawn(pythonBin(), ['-u', bridge], {
    cwd: place.cwd,
    env: {
      ...shellEnv(),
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
    watchExit(session, code ?? 0)
  })
  return session
}

function bindSender(sender) {
  if (boundSenders.has(sender)) return
  boundSenders.add(sender)
  const senderId = sender.id
  sender.once('destroyed', () => {
    const current = sessions.get(senderId)
    if (!current) return
    sessions.delete(senderId)
    kill(current)
  })
}

function terminalsDir() {
  return path.join(os.homedir(), '.vecarbon', 'terminals')
}

function safeLogId(id) {
  const safe = String(id || '').replace(/[^a-zA-Z0-9._-]/g, '')
  if (!safe || safe.length > 80) return ''
  return safe
}

function terminalFile(id) {
  const safe = safeLogId(id)
  if (!safe) return ''
  return path.join(terminalsDir(), `${safe}.txt`)
}

function saveTerminalLog(id, _cwd, text) {
  const file = terminalFile(id)
  if (!file) return { ok: false, error: '终端编号无效' }
  const body = String(text ?? '')
  if (Buffer.byteLength(body) > 200000) return { ok: false, error: '终端记录太长' }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body.endsWith('\n') ? body : `${body}\n`)
  return { ok: true, path: file }
}

function readTerminalLog(file, start, end) {
  const dir = path.resolve(terminalsDir())
  const target = path.resolve(String(file || ''))
  const rel = path.relative(dir, target)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { ok: false, error: '只能读取终端记录' }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return { ok: false, error: '终端记录不在了' }
  const lines = fs.readFileSync(target, 'utf8').replace(/\n$/, '').split(/\n/)
  const from = Math.max(1, Number(start) || 1)
  const to = Math.max(from, Number(end) || from)
  return { ok: true, text: lines.slice(from - 1, to).join('\n') }
}

function portFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => server.close(() => resolve(true)))
    server.listen(port, '127.0.0.1')
  })
}

async function freePort(start) {
  let port = Math.min(65535, Math.max(1024, Number(start) || 5273))
  for (let i = 0; i < 30 && port <= 65535; i += 1, port += 1) {
    if (await portFree(port)) return port
  }
  return 0
}

function registerTerminal(ipcMain) {
  ipcMain.handle('node-bin', () => findNodeBin())
  ipcMain.handle('net:free-port', (_event, start) => freePort(start))
  ipcMain.handle('terminal:save-log', (_event, id, cwd, text, kind) => saveTerminalLog(id, cwd, text, kind))
  ipcMain.handle('terminal:read-log', (_event, file, start, end) => readTerminalLog(file, start, end))
  ipcMain.handle('terminal:attach', (event, opts) => {
    bindSender(event.sender)
    let session = sessions.get(event.sender.id)
    if (!session || session.exited) {
      session = createSession(event.sender, opts)
      sessions.set(event.sender.id, session)
    } else session.sender = event.sender
    const size = sanitize(opts?.cols, opts?.rows)
    writeResize(session, size.cols, size.rows)
    return snapshot(session)
  })

  ipcMain.handle('terminal:restart', (event, opts) => {
    bindSender(event.sender)
    const previous = sessions.get(event.sender.id)
    if (previous) kill(previous)
    const session = createSession(event.sender, opts)
    sessions.set(event.sender.id, session)
    return snapshot(session)
  })

  ipcMain.on('terminal:write', (event, payload) => {
    const session = sessions.get(event.sender.id)
    if (!session || session.exited) return
    if (!payload || payload.id !== session.id) return
    const data = String(payload.data ?? '').slice(0, 200000)
    if (!data) return
    if (session.pty) {
      try { session.pty.write(data) } catch { /* shell already closed */ }
      return
    }
    if (!session.proc?.stdin) return
    try { session.proc.stdin.write(data) } catch { /* shell already closed */ }
  })

  ipcMain.on('terminal:resize', (event, payload) => {
    const session = sessions.get(event.sender.id)
    if (!session || payload?.id !== session.id) return
    const size = sanitize(payload.cols, payload.rows)
    writeResize(session, size.cols, size.rows)
  })
}

function writeResize(session, cols, rows) {
  if (session.exited) return
  if (session.cols === cols && session.rows === rows) return
  session.cols = cols
  session.rows = rows
  if (session.pty) {
    try { session.pty.resize(cols, rows) } catch { /* shell already closed */ }
    return
  }
  if (!session.control) return
  try { session.control.write(`${JSON.stringify({ cols, rows })}\n`) } catch { /* shell already closed */ }
}

function disposeTerminals() {
  for (const session of sessions.values()) kill(session)
  sessions.clear()
}

module.exports = { registerTerminal, disposeTerminals, resolveDir, findNodeBin, saveTerminalLog, readTerminalLog }
