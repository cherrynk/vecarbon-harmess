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

export type TerminalAttachOptions = { cwd?: string; cols?: number; rows?: number }

export type DirEntry = { name: string; path: string; kind: 'file' | 'dir' }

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
  error?: string
}

declare global {
  interface Window {
    vecarbon?: {
      isDesktop: true
      platform: string
      pickDirectory: () => Promise<string | null>
      createDirectory: (parent: string, name: string) => Promise<{ ok: boolean; path?: string; name?: string; error?: string }>
      cloneRepository: (url: string, parent: string) => Promise<{ ok: boolean; path?: string; name?: string; error?: string }>
      appRoot: () => Promise<string>
      listDirectory: (root: string, dir?: string) => Promise<ListResult>
      readFile: (root: string, file: string) => Promise<FileResult>
      writeFile: (root: string, file: string, content: string) => Promise<FileResult>
      setOpenAtLogin: (open: boolean) => Promise<boolean>
      setKeepRunning: (value: boolean) => Promise<void>
      terminalAttach: (opts: TerminalAttachOptions) => Promise<TerminalSessionInfo>
      terminalRestart: (opts: TerminalAttachOptions) => Promise<TerminalSessionInfo>
      terminalWrite: (id: number, data: string) => void
      terminalResize: (id: number, cols: number, rows: number) => void
      onTerminalData: (callback: (event: TerminalDataEvent) => void) => number
      offTerminalData: (id: number) => void
      onTerminalExit: (callback: (event: TerminalExitEvent) => void) => number
      offTerminalExit: (id: number) => void
      clipboardWrite: (text: string) => Promise<void>
      clipboardRead: () => Promise<string>
    }
  }
}
