const fs = require('fs')
const os = require('os')
const path = require('path')

const SKIP = new Set(['node_modules', 'dist', '.git', '.DS_Store'])
const MAX_LIST = 400
const MAX_BYTES = 1_000_000

function expand(input) {
  const home = os.homedir()
  let value = String(input || '').trim()
  if (!value) return ''
  if (value === '~') value = home
  else if (value.startsWith('~/')) value = path.join(home, value.slice(2))
  return path.resolve(value)
}

function real(target) {
  try {
    return fs.realpathSync(target)
  } catch {
    return path.resolve(target)
  }
}

function isAllowed(target) {
  const place = real(target)
  const bases = [os.homedir(), '/tmp', '/private/tmp'].map((item) => real(item))
  return bases.some((base) => place === base || place.startsWith(`${base}${path.sep}`))
}

function within(root, target) {
  const base = real(root)
  const place = real(target)
  return place === base || place.startsWith(`${base}${path.sep}`)
}

function listDirectory(rootInput, dirInput) {
  const root = expand(rootInput)
  const dir = expand(dirInput || rootInput)
  if (!root || !fs.existsSync(root)) return { ok: false, missing: true, error: '目录不存在' }
  if (!isAllowed(root) || !isAllowed(dir) || !within(root, dir)) return { ok: false, error: '只能浏览当前项目里的文件' }
  if (!fs.statSync(dir).isDirectory()) return { ok: false, error: '这不是文件夹' }
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !SKIP.has(entry.name) && (entry.isDirectory() || entry.isFile()))
    .map((entry) => ({
      name: entry.name,
      path: path.join(dir, entry.name),
      kind: entry.isDirectory() ? 'dir' : 'file',
    }))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'zh') : a.kind === 'dir' ? -1 : 1))
  return {
    ok: true,
    root: real(root),
    path: real(dir),
    entries: entries.slice(0, MAX_LIST),
    clipped: entries.length > MAX_LIST,
  }
}

function readText(rootInput, fileInput) {
  const root = expand(rootInput)
  const file = expand(fileInput)
  if (!root || !file || !fs.existsSync(root) || !fs.existsSync(file)) return { ok: false, error: '文件不在了' }
  if (!isAllowed(root) || !within(root, file)) return { ok: false, error: '只能打开当前项目里的文件' }
  const stat = fs.statSync(file)
  if (!stat.isFile()) return { ok: false, error: '这不是文件' }
  if (stat.size > MAX_BYTES) return { ok: false, error: '文件太大，先不在这里打开' }
  const buf = fs.readFileSync(file)
  if (buf.includes(0)) return { ok: false, binary: true, error: '这是二进制文件' }
  return { ok: true, path: real(file), content: buf.toString('utf8') }
}

function writeText(rootInput, fileInput, content) {
  const root = expand(rootInput)
  const file = expand(fileInput)
  const text = String(content ?? '')
  if (Buffer.byteLength(text) > MAX_BYTES) return { ok: false, error: '内容太长，没有写入' }
  if (!root || !file || !fs.existsSync(file)) return { ok: false, error: '文件不在了' }
  if (!isAllowed(root) || !within(root, file)) return { ok: false, error: '只能保存当前项目里的文件' }
  if (!fs.statSync(file).isFile()) return { ok: false, error: '这不是文件' }
  const current = fs.readFileSync(file)
  if (current.includes(0)) return { ok: false, error: '这是二进制文件' }
  fs.writeFileSync(file, text)
  return { ok: true, path: real(file) }
}

function registerFiles(ipcMain, appRoot) {
  ipcMain.handle('app-root', () => appRoot())
  ipcMain.handle('list-directory', (_event, root, dir) => listDirectory(root, dir))
  ipcMain.handle('read-file', (_event, root, file) => readText(root, file))
  ipcMain.handle('write-file', (_event, root, file, content) => writeText(root, file, content))
}

module.exports = { registerFiles, listDirectory, readText, writeText }
