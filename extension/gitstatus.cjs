const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const GIT_CANDIDATES = process.platform === 'win32'
  ? ['git', 'C:\\Program Files\\Git\\cmd\\git.exe', 'C:\\Program Files\\Git\\bin\\git.exe']
  : ['git']

let gitBin = ''

function findGit() {
  if (gitBin) return gitBin
  for (const bin of GIT_CANDIDATES) {
    const probe = spawnSync(bin, ['--version'], { encoding: 'utf8', windowsHide: true })
    if (!probe.error && probe.status === 0) {
      gitBin = bin
      return bin
    }
  }
  return ''
}

function runGit(args, cwd) {
  const bin = findGit()
  if (!bin) return null
  return spawnSync(bin, args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  })
}

function kindOf(xy) {
  const x = xy[0]
  const y = xy[1]
  if (x === 'U' || y === 'U' || xy === 'AA' || xy === 'DD') return 'conflict'
  if (xy === '??') return 'added'
  if (x === 'A') return y === 'M' ? 'modified' : y === 'D' ? 'deleted' : 'added'
  if (x === 'D' || y === 'D') return 'deleted'
  if ('MRTC'.includes(x) || 'MRTC'.includes(y)) return 'modified'
  return ''
}

function labelOf(xy, kind) {
  if (kind === 'conflict') return '!'
  if (xy === '??') return 'U'
  if (kind === 'added') return 'A'
  if (kind === 'deleted') return 'D'
  return 'M'
}

function parsePorcelain(gitRoot, text) {
  const parts = String(text || '').split('\0')
  const entries = []
  for (let i = 0; i < parts.length; i += 1) {
    const rec = parts[i]
    if (!rec || rec.length < 4) continue
    const xy = rec.slice(0, 2)
    let rel = rec.slice(3)
    if (xy.includes('R') || xy.includes('C')) {
      const next = parts[i + 1]
      if (next) {
        rel = next
        i += 1
      }
    }
    const kind = kindOf(xy)
    if (!kind || !rel) continue
    const directory = rel.endsWith('/')
    const cleaned = rel.replace(/[/\\]+$/, '').replace(/[\\/]/g, path.sep)
    entries.push({
      path: path.resolve(gitRoot, cleaned),
      kind,
      label: labelOf(xy, kind),
      directory,
    })
  }
  return entries
}

function isUnder(root, target) {
  const base = path.resolve(root)
  const place = path.resolve(target)
  const left = process.platform === 'win32' ? base.toLowerCase() : base
  const right = process.platform === 'win32' ? place.toLowerCase() : place
  if (left === right) return true
  const prefix = left.endsWith(path.sep) ? left : `${left}${path.sep}`
  return right.startsWith(prefix)
}

function gitChanges(rootInput) {
  const root = path.resolve(String(rootInput || ''))
  if (!root || !fs.existsSync(root)) return { ok: false, error: '目录不存在' }
  const top = runGit(['rev-parse', '--show-toplevel'], root)
  if (!top || top.status !== 0) return { ok: true, entries: [] }
  const gitRoot = path.resolve(String(top.stdout || '').trim())
  const status = runGit(['status', '--porcelain=v1', '-z'], gitRoot)
  if (!status || status.status !== 0) return { ok: false, error: '没有读到文件修改状态' }
  const entries = parsePorcelain(gitRoot, status.stdout)
    .filter((entry) => isUnder(root, entry.path))
    .slice(0, 4000)
  return { ok: true, root: gitRoot, entries }
}

module.exports = { gitChanges, parsePorcelain, kindOf }
