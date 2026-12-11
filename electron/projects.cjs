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

function githubRemote(input) {
  const match = String(input || '').trim().match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i)
  if (!match) return null
  const owner = match[1]
  const repo = match[2].replace(/\.git$/, '')
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return null
  return { owner, repo, url: `https://github.com/${owner}/${repo}.git` }
}

function cleanGithubToken(input) {
  const value = String(input || '').trim().replace(/^Bearer\s+/i, '').trim()
  if (!value || /[\s]/.test(value)) return ''
  return value
}

function githubHeaders(token, accept) {
  const headers = { 'User-Agent': 'vecarbon', Accept: accept }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

function githubDenied(status, token) {
  if (status === 401) return { ok: false, error: 'GitHub 令牌无效，到设置的技能页重新填写。' }
  if (status === 403 || status === 429) {
    return {
      ok: false,
      error: token
        ? 'GitHub 暂时限制了下载次数，过一会儿再装。'
        : 'GitHub 暂时限制了下载次数。到设置的技能页填上 GitHub 令牌后再装。',
    }
  }
  return null
}

async function githubTree(owner, repo, token) {
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`, {
      headers: githubHeaders(token, 'application/vnd.github+json'),
    })
    const denied = githubDenied(response.status, token)
    if (denied) return denied
    if (!response.ok) return { ok: false, error: '没有连上 GitHub，技能没有装上。' }
    const data = await response.json()
    if (data.truncated) return { ok: false, error: '这个仓库太大，没有列全文件。' }
    return { ok: true, tree: data.tree || [] }
  } catch {
    return { ok: false, error: '没有连上 GitHub，技能没有装上。' }
  }
}

async function downloadGithubFile(owner, repo, filePath, token) {
  const encoded = filePath.split('/').map((part) => encodeURIComponent(part)).join('/')
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encoded}`, {
    headers: githubHeaders(token, 'application/vnd.github.raw'),
  })
  if (!response.ok) {
    const error = new Error(String(response.status))
    error.status = response.status
    throw error
  }
  return Buffer.from(await response.arrayBuffer())
}

function chooseSkillPath(paths, repo) {
  const hint = repo.replace(/-skill$/i, '').toLowerCase()
  const ranked = paths.map((item) => {
    const folder = (item.split('/').slice(-2, -1)[0] || '').toLowerCase()
    let score = 0
    if (folder === hint) score += 8
    if (item.toLowerCase().includes(`/${hint}/`)) score += 4
    if (item.includes('/.claude/skills/')) score += 2
    score -= item.split('/').length
    return { item, score }
  })
  ranked.sort((a, b) => b.score - a.score)
  return ranked[0]?.item || ''
}

function listInstalledSkills() {
  const root = path.join(os.homedir(), '.vecarbon', 'skills')
  const files = []
  const walk = (dir, depth) => {
    if (depth > 6) return
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue
      const full = path.join(dir, entry.name)
      if (!isInside(root, full)) continue
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (entry.isFile() && entry.name === 'SKILL.md') files.push(full)
    }
  }
  if (fs.existsSync(root)) walk(root, 0)
  return files.flatMap((file) => {
    let markdown = ''
    try {
      markdown = fs.readFileSync(file, 'utf8')
    } catch {
      return []
    }
    if (!markdown.trim()) return []
    return [{ folder: path.basename(path.dirname(file)), markdown, dir: path.dirname(file) }]
  })
}

async function installGithubSkill(input, tokenInput) {
  const remote = githubRemote(input)
  if (!remote) return { ok: false, error: '请使用 GitHub 仓库地址' }
  const token = cleanGithubToken(tokenInput)
  const listed = await githubTree(remote.owner, remote.repo, token)
  if (!listed.ok) return listed
  const skillPaths = listed.tree
    .filter((item) => item.type === 'blob' && /(?:^|\/)SKILL\.md$/i.test(item.path))
    .map((item) => item.path)
  const skillFile = chooseSkillPath(skillPaths, remote.repo)
  if (!skillFile) return { ok: false, error: '这个仓库里没有 SKILL.md，没有装上。' }
  const skillDir = skillFile.split('/').slice(0, -1).join('/')
  if (!skillDir || skillDir.split('/').some((part) => part === '..' || part === '.')) {
    return { ok: false, error: '技能目录无效' }
  }
  const prefix = `${skillDir}/`
  const files = listed.tree.filter((item) => item.type === 'blob' && item.path.startsWith(prefix) && !item.path.includes('/scripts/tests/') && (item.size || 0) <= 1500000)
  if (!files.length) return { ok: false, error: '这个仓库里没有可下载的技能文件。' }
  const root = path.join(os.homedir(), '.vecarbon', 'skills')
  const dest = path.join(root, remote.repo)
  try {
    fs.mkdirSync(root, { recursive: true })
  } catch {
    return { ok: false, error: '没能准备技能目录' }
  }
  if (!isInside(root, dest)) return { ok: false, error: '技能目录无效' }
  try {
    fs.rmSync(dest, { recursive: true, force: true })
  } catch {
    return { ok: false, error: '没能清掉上次没装完的技能目录' }
  }
  const pending = files.slice()
  const workers = Array.from({ length: Math.min(4, pending.length) }, async () => {
    while (pending.length) {
      const file = pending.shift()
      if (!file) return
      const target = path.join(dest, ...file.path.split('/'))
      if (!isInside(dest, target)) throw new Error('技能文件路径无效')
      const bytes = await downloadGithubFile(remote.owner, remote.repo, file.path, token)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, bytes)
    }
  })
  try {
    await Promise.all(workers)
  } catch (error) {
    fs.rmSync(dest, { recursive: true, force: true })
    const denied = githubDenied(Number(error.status || error.message), token)
    if (denied) return denied
    return { ok: false, error: '技能文件没有下载完。' }
  }
  const saved = path.join(dest, ...skillFile.split('/'))
  if (!isInside(dest, saved) || !fs.existsSync(saved)) return { ok: false, error: '仓库里的 SKILL.md 没有下载下来' }
  let markdown = ''
  try {
    markdown = fs.readFileSync(saved, 'utf8')
  } catch {
    return { ok: false, error: '没有读到 SKILL.md' }
  }
  if (!markdown.trim()) return { ok: false, error: 'SKILL.md 是空的，没有装上。' }
  return { ok: true, markdown, dir: path.dirname(saved), name: remote.repo }
}

function registerProjects(ipcMain) {
  ipcMain.handle('create-directory', (_event, parent, name) => makeDirectory(parent, name))

  ipcMain.handle('install-skill', async (_event, url, token) => installGithubSkill(url, token))

  ipcMain.handle('installed-skills', () => listInstalledSkills())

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

module.exports = { registerProjects, validGitUrl, repoName, safeName, makeDirectory, installGithubSkill }
