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
    .map((entry) => {
      const target = path.join(dir, entry.name)
      let mtime = 0
      try { mtime = fs.statSync(target).mtimeMs } catch { mtime = 0 }
      return {
        name: entry.name,
        path: target,
        kind: entry.isDirectory() ? 'dir' : 'file',
        mtime,
      }
    })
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

function placed(rootInput, targetInput) {
  const root = expandUser(rootInput)
  const target = expandUser(targetInput)
  if (!root || !target || !fs.existsSync(root) || !fs.existsSync(target)) return null
  if (!isInside(root, target)) return null
  return { root: realPath(root), target: realPath(target) }
}

function safeName(name) {
  const next = String(name || '').trim()
  if (!next || next === '.' || next === '..') return ''
  if (/[\\/:*?"<>|]/.test(next)) return ''
  return next
}

function shellApi() {
  try {
    const electron = require('electron')
    return electron && electron.shell ? electron.shell : null
  } catch {
    return null
  }
}

function revealEntry(rootInput, targetInput) {
  const place = placed(rootInput, targetInput)
  const shell = shellApi()
  if (!place) return { ok: false, error: '只能操作当前项目里的文件' }
  if (!shell?.showItemInFolder) return { ok: false, error: '在桌面应用里可以在系统中显示' }
  shell.showItemInFolder(place.target)
  return { ok: true }
}

async function openEntry(rootInput, targetInput, browser) {
  const place = placed(rootInput, targetInput)
  const shell = shellApi()
  if (!place) return { ok: false, error: '只能操作当前项目里的文件' }
  if (!shell?.openPath) return { ok: false, error: '在桌面应用里可以用系统程序打开' }
  if (browser) {
    const href = require('url').pathToFileURL(place.target).href
    await shell.openExternal(href)
    return { ok: true }
  }
  const error = await shell.openPath(place.target)
  return error ? { ok: false, error } : { ok: true }
}

function renameEntry(rootInput, targetInput, name) {
  const place = placed(rootInput, targetInput)
  if (!place) return { ok: false, error: '只能操作当前项目里的文件' }
  if (place.target === place.root) return { ok: false, error: '不能重命名整个工作区' }
  const next = safeName(name)
  if (!next) return { ok: false, error: '这个名字不能用' }
  const dest = path.join(path.dirname(place.target), next)
  if (!isInside(place.root, dest)) return { ok: false, error: '只能放在当前项目里' }
  if (fs.existsSync(dest) && realPath(dest) !== place.target) return { ok: false, error: '这里已经有同名的文件' }
  if (realPath(dest) === place.target) return { ok: true, path: place.target }
  fs.renameSync(place.target, dest)
  return { ok: true, path: realPath(dest) }
}

function removeEntry(rootInput, targetInput) {
  const place = placed(rootInput, targetInput)
  if (!place) return { ok: false, error: '只能操作当前项目里的文件' }
  if (place.target === place.root) return { ok: false, error: '不能删除整个工作区' }
  fs.rmSync(place.target, { recursive: true, force: false })
  return { ok: true }
}

function uniqueDest(dir, name) {
  const ext = path.extname(name)
  const base = ext ? name.slice(0, -ext.length) : name
  let candidate = path.join(dir, name)
  let n = 2
  while (fs.existsSync(candidate) && n < 50) {
    candidate = path.join(dir, `${base} ${n}${ext}`)
    n += 1
  }
  return candidate
}

function transferEntry(rootInput, sourceInput, dirInput, mode) {
  const source = placed(rootInput, sourceInput)
  const dir = placed(rootInput, dirInput)
  if (!source || !dir) return { ok: false, error: '只能操作当前项目里的文件' }
  if (!fs.statSync(dir.target).isDirectory()) return { ok: false, error: '只能粘贴到文件夹里' }
  if (isInside(source.target, dir.target) && source.target !== dir.target) return { ok: false, error: '不能把文件夹粘贴到它自己里面' }
  if (mode === 'move' && path.dirname(source.target) === dir.target) return { ok: true, path: source.target }
  const dest = uniqueDest(dir.target, path.basename(source.target))
  if (!isInside(dir.root, dest)) return { ok: false, error: '只能放在当前项目里' }
  if (mode === 'move') fs.renameSync(source.target, dest)
  else fs.cpSync(source.target, dest, { recursive: true })
  return { ok: true, path: realPath(dest) }
}

async function fileAction(body) {
  try {
    const op = String(body?.op || '')
    const root = body?.root
    const target = body?.target
    if (op === 'reveal') return revealEntry(root, target)
    if (op === 'open') return openEntry(root, target, Boolean(body?.browser))
    if (op === 'rename') return renameEntry(root, target, body?.name)
    if (op === 'remove') return removeEntry(root, target)
    if (op === 'transfer') return transferEntry(root, target, body?.dir, body?.mode === 'move' ? 'move' : 'copy')
    return { ok: false, error: '没有这项操作' }
  } catch (error) {
    const code = error && error.code
    if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return { ok: false, error: '这个文件正被占用' }
    return { ok: false, error: '没有完成这项操作' }
  }
}

function registerFiles(ipcMain, appRoot) {
  ipcMain.handle('app-root', () => appRoot())
  ipcMain.handle('list-directory', (_event, root, dir) => listDirectory(root, dir))
  ipcMain.handle('git-changes', (_event, root) => gitChanges(root))
  ipcMain.handle('read-file', (_event, root, file) => readText(root, file))
  ipcMain.handle('write-file', (_event, root, file, content) => writeText(root, file, content))
  ipcMain.handle('file-action', (_event, body) => fileAction(body))
}

module.exports = { registerFiles, listDirectory, readText, writeText, fileAction }
