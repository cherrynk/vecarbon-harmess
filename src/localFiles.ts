import type { FileResult, ListResult } from './vite-env'

export function baseName(file: string) {
  const parts = file.split(/[/\\]/).filter(Boolean)
  return parts[parts.length - 1] || file
}

export function relativePath(root: string, file: string) {
  if (file === root) return baseName(root)
  const prefix = root.endsWith('/') ? root : `${root}/`
  return file.startsWith(prefix) ? file.slice(prefix.length) : file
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
  async read(root: string, file: string): Promise<FileResult> {
    try {
      if (window.vecarbon?.readFile) return await window.vecarbon.readFile(root, file)
      if (!import.meta.env.DEV) return { ok: false, error: '在桌面应用里可以打开文件' }
      return await devJson(`/__vecarbon/read?root=${encodeURIComponent(root)}&file=${encodeURIComponent(file)}`) as FileResult
    } catch {
      return { ok: false, error: '没有读到这个文件' }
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
