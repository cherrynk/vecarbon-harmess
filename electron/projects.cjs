const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

function expand(input) {
  const home = os.homedir()
  let value = String(input || '').trim() || path.join(home, 'Documents', 'vecarbon', 'projects')
  if (value === '~') value = home
  else if (value.startsWith('~/')) value = path.join(home, value.slice(2))
  return path.resolve(value)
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

function registerProjects(ipcMain) {
  ipcMain.handle('create-directory', (_event, parent, name) => {
    const folder = safeName(name)
    if (!folder) return { ok: false, error: '项目名称无效' }
    const root = expand(parent)
    fs.mkdirSync(root, { recursive: true })
    const dir = path.join(root, folder)
    if (fs.existsSync(dir)) return { ok: false, error: '同名文件夹已经存在' }
    fs.mkdirSync(dir)
    return { ok: true, path: dir, name: folder }
  })

  ipcMain.handle('clone-repository', async (_event, url, parent) => {
    const remote = String(url || '').trim()
    if (!validGitUrl(remote)) return { ok: false, error: '请使用 https、ssh 或 git@ 开头的仓库地址' }
    const name = repoName(remote)
    if (!name) return { ok: false, error: '无法从地址里识别仓库名称' }
    const root = expand(parent)
    fs.mkdirSync(root, { recursive: true })
    const dir = path.join(root, name)
    if (fs.existsSync(dir)) return { ok: false, error: '同名文件夹已经存在' }
    const result = await run('git', ['clone', '--', remote, name], root)
    if (result.code !== 0 || !fs.existsSync(dir)) {
      const detail = redact(result.stderr).split('\n').filter(Boolean).pop()
      return { ok: false, error: detail || '克隆没有完成' }
    }
    return { ok: true, path: dir, name }
  })
}

module.exports = { registerProjects, validGitUrl, repoName, safeName }
