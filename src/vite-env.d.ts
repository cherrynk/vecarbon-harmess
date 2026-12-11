/// <reference types="vite/client" />

export {}

export type TerminalSessionInfo = {
  id: number
  n: number
  replay: string
  cwd: string
  requested: string
  fallback: boolean
  exited: boolean
  code: number | null
}

export type TerminalDataEvent = { id: number; n: number; data: string }
export type TerminalExitEvent = { id: number; code: number | null }

export type TerminalAttachOptions = { cwd?: string; cols?: number; rows?: number; command?: string }

export type DirEntry = { name: string; path: string; kind: 'file' | 'dir'; mtime?: number }

export type ExtensionView = { id: string; name: string; type: 'webview' | 'tree'; container: string }

export type InstalledExtension = {
  id: string
  name: string
  publisher: string
  description: string
  version: string
  enabled: boolean
  running: boolean
  error: string
  views: ExtensionView[]
}

export type GalleryExtension = {
  id: string
  name: string
  publisher: string
  description: string
  version: string
  installs: number
  icon: string
}

export type ExtensionListResult = { ok: boolean; extensions?: InstalledExtension[]; bundled?: boolean; error?: string }

export type ExtensionTreeItem = { id: string; label: string; description: string; collapsible: boolean; path: string }

export type ExtensionAction = { command: string; title: string }

export type ExtensionEvent = {
  t: string
  text?: string
  path?: string
  root?: string
  untitled?: boolean
  content?: string
  viewId?: string
  title?: string
  html?: string
  message?: unknown
  views?: { id: string; actions: ExtensionAction[] }[]
}

export type GitKind = 'added' | 'modified' | 'deleted' | 'conflict'

export type GitEntry = { path: string; kind: GitKind; label: string; directory?: boolean }

export type GitChangesResult = { ok: boolean; root?: string; entries?: GitEntry[]; error?: string }

export type ListResult = {
  ok: boolean
  missing?: boolean
  binary?: boolean
  root?: string
  path?: string
  entries?: DirEntry[]
  clipped?: boolean
  error?: string
}

export type FileResult = {
  ok: boolean
  binary?: boolean
  path?: string
  content?: string
  image?: string
  error?: string
}

declare global {
  interface Window {
    vecarbon?: {
      isDesktop: true
      platform: string
      pickDirectory: () => Promise<string | null>
      openProjectWindow: (projectId: string) => Promise<boolean>
      openStartWindow: () => Promise<boolean>
      createDirectory: (parent: string, name: string) => Promise<{ ok: boolean; path?: string; name?: string; error?: string }>
      cloneRepository: (url: string, parent: string) => Promise<{ ok: boolean; path?: string; name?: string; error?: string }>
      installSkill: (url: string, token?: string) => Promise<{ ok: boolean; markdown?: string; dir?: string; name?: string; error?: string }>
      installedSkills: () => Promise<Array<{ folder: string; markdown: string; dir: string }>>
      appRoot: () => Promise<string>
      listDirectory: (root: string, dir?: string) => Promise<ListResult>
      gitChanges: (root: string) => Promise<GitChangesResult>
      readFile: (root: string, file: string) => Promise<FileResult>
      writeFile: (root: string, file: string, content: string) => Promise<FileResult>
      fileAction: (body: { op: string; root: string; target: string; name?: string; dir?: string; mode?: string; browser?: boolean }) => Promise<{ ok: boolean; path?: string; error?: string }>
      completeChat: (payload: { base: string; secret: string; model: string; messages: { role: string; content: string | null | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>; tool_call_id?: string; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }[]; tools?: { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } }[] }) => Promise<{ ok: boolean; stopped?: boolean; text?: string; reasoning?: string; toolCalls?: { id: string; name: string; arguments: string }[]; error?: string }>
      cancelChat: () => Promise<void>
      probeProvider: (payload: { base: string; secret: string; local?: boolean }) => Promise<{ ok: boolean; ms?: number; models?: string[]; error?: string }>
      sessionMemory: (id: string, messages: { role: 'user' | 'assistant'; text: string }[], query?: string) => Promise<{ ok: boolean; memory?: string; hits?: number; compress?: { source: string; upto: number } | null; error?: string }>
      sessionAppend: (id: string, event: { t: 'user' | 'assistant' | 'summary'; text: string; file?: string; wrote?: boolean; upto?: number }) => Promise<{ ok: boolean; error?: string }>
      sessionBind: (dir: string, id: string, title?: string) => Promise<{ ok: boolean; error?: string }>
      sessionLatest: (dir: string) => Promise<{ ok: boolean; id?: string; title?: string; messages?: { role: 'user' | 'assistant'; text: string }[]; error?: string }>
      saveShots: (id: string, images: string[]) => Promise<string[]>
      readShot: (id: string, name: string) => Promise<string>
      extensionsList: () => Promise<ExtensionListResult>
      extensionsSearch: (query: string) => Promise<{ ok: boolean; results?: GalleryExtension[]; error?: string }>
      extensionsInstall: (publisher: string, name: string, workspace?: string) => Promise<ExtensionListResult>
      extensionsInstallBundled: (workspace?: string) => Promise<ExtensionListResult>
      extensionsInstallVsix: () => Promise<ExtensionListResult>
      extensionsRemove: (id: string, workspace?: string) => Promise<ExtensionListResult>
      extensionsEnable: (id: string, enabled: boolean, workspace?: string) => Promise<ExtensionListResult>
      extensionsSync: (workspace: string) => Promise<ExtensionListResult>
      extensionsDecorations: (paths: string[]) => Promise<{ ok: boolean; marks?: { path: string; badge: string; tooltip: string; color: string }[]; error?: string }>
      extensionsResolve: (viewId: string) => Promise<{ ok: boolean; html?: string; url?: string; error?: string }>
      extensionsTree: (viewId: string, elementId?: string) => Promise<{ ok: boolean; items?: ExtensionTreeItem[]; error?: string }>
      extensionsMessage: (viewId: string, message: unknown) => Promise<{ ok: boolean }>
      onExtensionEvent: (callback: (event: ExtensionEvent) => void) => number
      offExtensionEvent: (id: number) => void
      setOpenAtLogin: (open: boolean) => Promise<boolean>
      setKeepRunning: (value: boolean) => Promise<void>
      nodeBin: () => Promise<string>
      freePort: (start?: number) => Promise<number>
      openLocal: (url: string) => Promise<boolean>
      terminalAttach: (opts: TerminalAttachOptions) => Promise<TerminalSessionInfo>
      terminalRestart: (opts: TerminalAttachOptions) => Promise<TerminalSessionInfo>
      terminalWrite: (id: number, data: string) => void
      terminalResize: (id: number, cols: number, rows: number) => void
      onTerminalData: (callback: (event: TerminalDataEvent) => void) => number
      offTerminalData: (id: number) => void
      onTerminalExit: (callback: (event: TerminalExitEvent) => void) => number
      offTerminalExit: (id: number) => void
      saveTerminalLog: (id: string, cwd: string, text: string) => Promise<{ ok: boolean; path?: string; error?: string }>
      readTerminalLog: (file: string, start: number, end: number) => Promise<{ ok: boolean; text?: string; error?: string }>
      clipboardWrite: (text: string) => Promise<void>
      clipboardRead: () => Promise<string>
      clipboardReadImage: () => Promise<string>
      setTitleBarOverlay?: (payload: { color: string; symbolColor: string }) => Promise<void>
    }
  }
}
