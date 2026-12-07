import type { FileResult, GitChangesResult, ListResult } from './vite-env'

export function baseName(file: string) {
  const parts = file.split(/[/\\]/).filter(Boolean)
  return parts[parts.length - 1] || file
}

export function relativePath(root: string, file: string) {
  if (file === root) return baseName(root)
  const prefix = root.endsWith('/') ? root : `${root}/`
  return file.startsWith(prefix) ? file.slice(prefix.length) : file
}

const skipDirs = new Set(['node_modules', 'dist', '.git', 'target', 'build', '.idea', '.gradle', 'out'])

const sourceExt = /\.(?:java|kt|xml|yml|yaml|json|md|ts|tsx|js|jsx|py|vue|css|html|go|rs|sql)$/i

function slashPath(value: string) {
  return value.replace(/\\/g, '/')
}

export function projectRelative(root: string, file: string) {
  const base = slashPath(root).replace(/\/$/, '')
  const target = slashPath(file)
  const prefix = `${base}/`
  return target.toLowerCase().startsWith(prefix.toLowerCase()) ? target.slice(prefix.length) : baseName(file)
}

export async function listProjectFiles(root: string, limit = 180) {
  const found: { root: string; path: string; rel: string }[] = []
  if (!root) return found
  const queue = [root]
  let visits = 0
  while (queue.length && visits < 1500 && found.length < limit) {
    const dir = queue.shift() || root
    const listed = await localFiles.list(root, dir)
    if (!listed.ok || !listed.entries) continue
    const home = listed.root || root
    for (const entry of listed.entries) {
      visits += 1
      if (entry.kind === 'dir') {
        if (!skipDirs.has(entry.name)) queue.push(entry.path)
        continue
      }
      if (!sourceExt.test(entry.name) || entry.name.endsWith('.min.js')) continue
      found.push({ root: home, path: entry.path, rel: projectRelative(home, entry.path) })
    }
  }
  return found
}

export async function findInProject(root: string, name: string) {
  const wanted = name.trim().toLowerCase()
  if (!root || !wanted) return null
  const queue = [root]
  let visits = 0
  while (queue.length && visits < 2000) {
    const dir = queue.shift() || root
    const listed = await localFiles.list(root, dir)
    if (!listed.ok || !listed.entries) continue
    for (const entry of listed.entries) {
      visits += 1
      if (entry.kind === 'dir') {
        if (!skipDirs.has(entry.name)) queue.push(entry.path)
        continue
      }
      if (entry.name.toLowerCase() === wanted) return { root: listed.root || root, path: entry.path }
    }
  }
  return null
}

async function devJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(String(response.status))
  return response.json() as Promise<Record<string, unknown>>
}

export const localFiles = {
  async appRoot() {
    if (window.vecarbon?.appRoot) return window.vecarbon.appRoot()
    if (!import.meta.env.DEV) return null
    try {
      const data = await devJson('/__vecarbon/root')
      return typeof data.path === 'string' ? data.path : null
    } catch {
      return null
    }
  },
  async list(root: string, dir = root): Promise<ListResult> {
    try {
      if (window.vecarbon?.listDirectory) return await window.vecarbon.listDirectory(root, dir)
      if (!import.meta.env.DEV) return { ok: false, error: '在桌面应用里可以浏览项目文件' }
      return await devJson(`/__vecarbon/list?root=${encodeURIComponent(root)}&dir=${encodeURIComponent(dir)}`) as ListResult
    } catch {
      return { ok: false, error: '没有读到这个目录' }
    }
  },
  async gitChanges(root: string): Promise<GitChangesResult> {
    try {
      if (window.vecarbon?.gitChanges) return await window.vecarbon.gitChanges(root)
      if (!import.meta.env.DEV) return { ok: true, entries: [] }
      return await devJson(`/__vecarbon/git?root=${encodeURIComponent(root)}`) as GitChangesResult
    } catch {
      return { ok: false, error: '没有读到文件修改状态' }
    }
  },
  async read(root: string, file: string): Promise<FileResult> {
    try {
      if (window.vecarbon?.readFile) return await window.vecarbon.readFile(root, file)
      if (!import.meta.env.DEV) return { ok: false, error: '在桌面应用里可以打开文件' }
      return await devJson(`/__vecarbon/read?root=${encodeURIComponent(root)}&file=${encodeURIComponent(file)}`) as FileResult
    } catch {
      return { ok: false, error: '没有读到这个文件' }
    }
  },
  async createDirectory(parent: string, name: string) {
    try {
      if (window.vecarbon?.createDirectory) return await window.vecarbon.createDirectory(parent, name)
      if (!import.meta.env.DEV) return { ok: true, name }
      return await devJson('/__vecarbon/mkdir', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ parent, name }),
      }) as { ok: boolean; path?: string; name?: string; error?: string }
    } catch {
      return { ok: false, error: '没能创建文件夹' }
    }
  },
  async act(body: { op: string; root: string; target: string; name?: string; dir?: string; mode?: string; browser?: boolean }) {
    try {
      if (window.vecarbon?.fileAction) return await window.vecarbon.fileAction(body)
      if (!import.meta.env.DEV) return { ok: false, error: '在桌面应用里可以操作这些文件' }
      return await devJson('/__vecarbon/file-op', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }) as { ok: boolean; path?: string; error?: string }
    } catch {
      return { ok: false, error: '没有完成这项操作' }
    }
  },
  async write(root: string, file: string, content: string): Promise<FileResult> {
    try {
      if (window.vecarbon?.writeFile) return await window.vecarbon.writeFile(root, file, content)
      if (!import.meta.env.DEV) return { ok: false, error: '在桌面应用里可以保存文件' }
      return await devJson('/__vecarbon/write', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ root, file, content }),
      }) as FileResult
    } catch {
      return { ok: false, error: '没有保存' }
    }
  },
}
