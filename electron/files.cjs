const fs = require('fs')
const path = require('path')
const { gitChanges } = require('../extension/gitstatus.cjs')
const { expandUser, isInside, realPath } = require('./paths.cjs')

const SKIP = new Set(['node_modules', 'dist', '.git', '.DS_Store'])
const MAX_LIST = 400
const MAX_BYTES = 1_000_000

function listDirectory(rootInput, dirInput) {
  const root = expandUser(rootInput)
  const dir = expandUser(dirInput || rootInput)
  if (!root || !fs.existsSync(root)) return { ok: false, missing: true, error: '目录不存在' }
  if (!fs.existsSync(dir)) return { ok: false, missing: true, error: '目录不存在' }
  if (!isInside(root, dir)) return { ok: false, error: '只能浏览当前项目里的文件' }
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
    root: realPath(root),
    path: realPath(dir),
    entries: entries.slice(0, MAX_LIST),
    clipped: entries.length > MAX_LIST,
  }
}

function readText(rootInput, fileInput) {
  const root = expandUser(rootInput)
  const file = expandUser(fileInput)
  if (!root || !file || !fs.existsSync(root) || !fs.existsSync(file)) return { ok: false, error: '文件不在了' }
  if (!isInside(root, file)) return { ok: false, error: '只能打开当前项目里的文件' }
  const stat = fs.statSync(file)
  if (!stat.isFile()) return { ok: false, error: '这不是文件' }
  if (stat.size > MAX_BYTES) return { ok: false, error: '文件太大，先不在这里打开' }
  const buf = fs.readFileSync(file)
  const mime = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
  }[path.extname(file).toLowerCase()]
  if (mime) return { ok: true, binary: true, path: realPath(file), image: `data:${mime};base64,${buf.toString('base64')}` }
  if (buf.includes(0)) return { ok: false, binary: true, error: '这是二进制文件' }
  return { ok: true, path: realPath(file), content: buf.toString('utf8') }
}

function writeText(rootInput, fileInput, content) {
  const root = expandUser(rootInput)
  const file = expandUser(fileInput)
  const text = String(content ?? '')
  if (Buffer.byteLength(text) > MAX_BYTES) return { ok: false, error: '内容太长，没有写入' }
  if (!root || !file) return { ok: false, error: '文件不在了' }
  if (!isInside(root, file)) return { ok: false, error: '只能保存当前项目里的文件' }
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
    const saved = realPath(file)
    try { require('./extensions.cjs').noteSaved(saved) } catch { /* the extension host records saves when it is running */ }
    return { ok: true, path: saved }
  }
  if (!fs.statSync(file).isFile()) return { ok: false, error: '这不是文件' }
  const current = fs.readFileSync(file)
  if (current.includes(0)) return { ok: false, error: '这是二进制文件' }
  fs.writeFileSync(file, text)
  const saved = realPath(file)
  try { require('./extensions.cjs').noteSaved(saved) } catch { /* the extension host records saves when it is running */ }
  return { ok: true, path: saved }
}

function registerFiles(ipcMain, appRoot) {
  ipcMain.handle('app-root', () => appRoot())
  ipcMain.handle('list-directory', (_event, root, dir) => listDirectory(root, dir))
  ipcMain.handle('git-changes', (_event, root) => gitChanges(root))
  ipcMain.handle('read-file', (_event, root, file) => readText(root, file))
  ipcMain.handle('write-file', (_event, root, file, content) => writeText(root, file, content))
}

module.exports = { registerFiles, listDirectory, readText, writeText }
