const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { expandUser, isInside, realPath, underHomeOrTemp } = require('./paths.cjs')

function expand(input) {
  const value = String(input || '').trim()
  if (!value) return expandUser(path.join(os.homedir(), 'Documents', 'vecarbon', 'projects'))
  return expandUser(value)
}

function resolveParent(parent) {
  const root = expand(parent)
  if (!root) return { ok: false, error: '目录无效' }
  if (fs.existsSync(root)) {
    let stat
    try {
      stat = fs.statSync(root)
    } catch {
      return { ok: false, error: '目录无效' }
    }
    if (!stat.isDirectory()) return { ok: false, error: '这不是文件夹' }
    return { ok: true, root: realPath(root) }
  }
  if (!underHomeOrTemp(root)) return { ok: false, error: '只能在用户目录或已有文件夹里创建项目' }
  return { ok: true, root }
}

function validGitUrl(input) {
  const value = String(input || '').trim()
  if (!value || value.length > 300 || /[\s\u0000]/.test(value)) return false
  if (/^https:\/\/[A-Za-z0-9._~:/?#@!$&'()*+,;=%-]+$/.test(value)) return true
  if (/^ssh:\/\/[A-Za-z0-9._~:/?#@!$&'()*+,;=%-]+$/.test(value)) return true
  return /^git@[A-Za-z0-9._-]+:[A-Za-z0-9._/-]+$/.test(value)
}

function repoName(input) {
  const cleaned = String(input || '').trim().replace(/\/+$/, '').replace(/\.git$/, '')
  const name = cleaned.split(/[:/]/).filter(Boolean).pop() || ''
  if (name === '.' || name === '..' || !/^[\w.-]+$/.test(name)) return null
  return name
}

function safeName(input) {
  const name = String(input || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  if (!name || name === '.' || name === '..') return null
  return name
}

function redact(text) {
  return String(text || '').replace(/:\/\/[^@\s/]+@/g, '://').trim()
}

function run(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-4000)
    })
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      resolve({ code: 124, stderr: '克隆超时' })
    }, 120000)
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: 1, stderr: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? 1, stderr })
    })
  })
}

function makeDirectory(parent, name) {
  const folder = safeName(name)
  if (!folder) return { ok: false, error: '项目名称无效' }
  const place = resolveParent(parent)
  if (!place.ok) return place
  const dir = path.join(place.root, folder)
  if (!isInside(place.root, dir)) return { ok: false, error: '项目名称无效' }
  if (fs.existsSync(dir)) return { ok: false, error: '同名文件夹已经存在' }
  try {
    fs.mkdirSync(place.root, { recursive: true })
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${folder}\n`, 'utf8')
  } catch {
    return { ok: false, error: '没能创建文件夹' }
  }
  return { ok: true, path: dir, name: folder }
}

function registerProjects(ipcMain) {
  ipcMain.handle('create-directory', (_event, parent, name) => makeDirectory(parent, name))

  ipcMain.handle('clone-repository', async (_event, url, parent) => {
    const remote = String(url || '').trim()
    if (!validGitUrl(remote)) return { ok: false, error: '请使用 https、ssh 或 git@ 开头的仓库地址' }
    const name = repoName(remote)
    if (!name) return { ok: false, error: '无法从地址里识别仓库名称' }
    const place = resolveParent(parent)
    if (!place.ok) return place
    const dir = path.join(place.root, name)
    if (!isInside(place.root, dir)) return { ok: false, error: '无法从地址里识别仓库名称' }
    try {
      fs.mkdirSync(place.root, { recursive: true })
    } catch {
      return { ok: false, error: '没能创建文件夹' }
    }
    if (fs.existsSync(dir)) return { ok: false, error: '同名文件夹已经存在' }
    const result = await run('git', ['clone', '--', remote, name], place.root)
    if (result.code !== 0 || !fs.existsSync(dir)) {
      const detail = redact(result.stderr).split('\n').filter(Boolean).pop()
      return { ok: false, error: detail || '克隆没有完成' }
    }
    return { ok: true, path: dir, name }
  })
}

module.exports = { registerProjects, validGitUrl, repoName, safeName, makeDirectory }
