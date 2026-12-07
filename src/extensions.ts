import type { ExtensionEvent, ExtensionListResult, ExtensionTreeItem, GalleryExtension, GitKind } from './vite-env'
import { localFiles } from './localFiles'

async function post(url: string, body: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return response.json() as Promise<Record<string, unknown>>
}

export async function workspaceRoot(preferred = '') {
  if (preferred) {
    const listed = await localFiles.list(preferred)
    if (listed.ok && listed.root) return listed.root
  }
  return (await localFiles.appRoot()) || preferred
}

export const extensionsApi = {
  async list(): Promise<ExtensionListResult> {
    if (window.vecarbon?.extensionsList) return window.vecarbon.extensionsList()
    if (!import.meta.env.DEV) return { ok: false, error: '在桌面应用里可以管理扩展' }
    const response = await fetch('/__vecarbon/extensions')
    return response.json() as Promise<ExtensionListResult>
  },
  async search(query: string) {
    if (window.vecarbon?.extensionsSearch) return window.vecarbon.extensionsSearch(query)
    if (!import.meta.env.DEV) return { ok: false, error: '在桌面应用里可以搜索扩展' }
    const response = await fetch(`/__vecarbon/extensions/search?q=${encodeURIComponent(query)}`)
    return response.json() as Promise<{ ok: boolean; results?: GalleryExtension[]; error?: string }>
  },
  async install(publisher: string, name: string, workspace: string) {
    if (window.vecarbon?.extensionsInstall) return window.vecarbon.extensionsInstall(publisher, name, workspace)
    return post('/__vecarbon/extensions/install', { publisher, name, workspace }) as Promise<ExtensionListResult>
  },
  async installBundled(workspace: string) {
    if (window.vecarbon?.extensionsInstallBundled) return window.vecarbon.extensionsInstallBundled(workspace)
    return post('/__vecarbon/extensions/install-bundled', { workspace }) as Promise<ExtensionListResult>
  },
  async installVsix() {
    if (window.vecarbon?.extensionsInstallVsix) return window.vecarbon.extensionsInstallVsix()
    return { ok: false, error: '在桌面应用里可以选择 .vsix 文件' }
  },
  async remove(id: string, workspace: string) {
    if (window.vecarbon?.extensionsRemove) return window.vecarbon.extensionsRemove(id, workspace)
    return post('/__vecarbon/extensions/remove', { id, workspace }) as Promise<ExtensionListResult>
  },
  async enable(id: string, enabled: boolean, workspace: string) {
    if (window.vecarbon?.extensionsEnable) return window.vecarbon.extensionsEnable(id, enabled, workspace)
    return post('/__vecarbon/extensions/enable', { id, enabled, workspace }) as Promise<ExtensionListResult>
  },
  async sync(workspace: string) {
    if (window.vecarbon?.extensionsSync) return window.vecarbon.extensionsSync(workspace)
    return post('/__vecarbon/extensions/sync', { workspace }) as Promise<ExtensionListResult>
  },
  async decorations(paths: string[]) {
    if (!paths.length) return []
    const result = window.vecarbon?.extensionsDecorations
      ? await window.vecarbon.extensionsDecorations(paths)
      : await post('/__vecarbon/extensions/decorations', { paths }) as { marks?: { path: string; badge: string; color: string }[] }
    return result.marks || []
  },
  async resolve(viewId: string) {
    if (window.vecarbon?.extensionsResolve) return window.vecarbon.extensionsResolve(viewId)
    return post('/__vecarbon/extensions/resolve', { viewId }) as Promise<{ ok: boolean; html?: string; url?: string; error?: string }>
  },
  async tree(viewId: string, elementId = '') {
    if (window.vecarbon?.extensionsTree) return window.vecarbon.extensionsTree(viewId, elementId)
    return post('/__vecarbon/extensions/tree', { viewId, elementId }) as Promise<{ ok: boolean; items?: ExtensionTreeItem[]; error?: string }>
  },
  async message(viewId: string, message: unknown) {
    if (window.vecarbon?.extensionsMessage) return window.vecarbon.extensionsMessage(viewId, message)
    return post('/__vecarbon/extensions/message', { viewId, message })
  },
  subscribe(callback: (event: ExtensionEvent) => void) {
    if (window.vecarbon?.onExtensionEvent) {
      const id = window.vecarbon.onExtensionEvent(callback)
      return () => window.vecarbon?.offExtensionEvent(id)
    }
    if (!import.meta.env.DEV) return () => {}
    const source = new EventSource('/__vecarbon/extensions/events')
    source.onmessage = (event) => {
      try { callback(JSON.parse(event.data) as ExtensionEvent) } catch { /* ignore a bad event */ }
    }
    return () => source.close()
  },
}

export function decorationKind(mark: { badge?: string; color?: string }): GitKind | '' {
  const color = mark.color || ''
  const badge = mark.badge || ''
  if (color.includes('untracked') || color.includes('added') || badge === 'U' || badge === 'A') return 'added'
  if (color.includes('deleted') || badge === 'D') return 'deleted'
  if (color.includes('conflict') || badge === '!') return 'conflict'
  if (color.includes('modified') || badge === 'M') return 'modified'
  return badge ? 'modified' : ''
}
