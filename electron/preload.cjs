const { contextBridge, ipcRenderer } = require('electron')

try {
  document.documentElement.dataset.desktop = '1'
  document.documentElement.dataset.platform = process.platform
} catch {
  // the page sets the same attributes when the bridge is ready
}

const dataSubs = new Map()
const exitSubs = new Map()
let subSeq = 1

function subscribe(channel, bucket, callback) {
  const id = subSeq++
  const listener = (_event, payload) => callback(payload)
  bucket.set(id, listener)
  ipcRenderer.on(channel, listener)
  return id
}

function unsubscribe(channel, bucket, id) {
  const listener = bucket.get(id)
  if (!listener) return
  ipcRenderer.removeListener(channel, listener)
  bucket.delete(id)
}

contextBridge.exposeInMainWorld('vecarbon', {
  isDesktop: true,
  platform: process.platform,
  pickDirectory: () => ipcRenderer.invoke('pick-directory'),
  openProjectWindow: (projectId) => ipcRenderer.invoke('open-project-window', projectId),
  openStartWindow: () => ipcRenderer.invoke('open-start-window'),
  createDirectory: (parent, name) => ipcRenderer.invoke('create-directory', parent, name),
  cloneRepository: (url, parent) => ipcRenderer.invoke('clone-repository', url, parent),
  installSkill: (url, token) => ipcRenderer.invoke('install-skill', url, token),
  installedSkills: () => ipcRenderer.invoke('installed-skills'),
  appRoot: () => ipcRenderer.invoke('app-root'),
  listDirectory: (root, dir) => ipcRenderer.invoke('list-directory', root, dir),
  gitChanges: (root) => ipcRenderer.invoke('git-changes', root),
  readFile: (root, file) => ipcRenderer.invoke('read-file', root, file),
  writeFile: (root, file, content) => ipcRenderer.invoke('write-file', root, file, content),
  fileAction: (body) => ipcRenderer.invoke('file-action', body),
  completeChat: (payload) => ipcRenderer.invoke('complete-chat', payload),
  cancelChat: () => ipcRenderer.invoke('cancel-chat'),
  probeProvider: (payload) => ipcRenderer.invoke('probe-provider', payload),
  sessionMemory: (id, messages, query) => ipcRenderer.invoke('session-memory', id, messages, query),
  sessionAppend: (id, event) => ipcRenderer.invoke('session-append', id, event),
  sessionBind: (dir, id, title) => ipcRenderer.invoke('session-bind', dir, id, title),
  sessionLatest: (dir) => ipcRenderer.invoke('session-latest', dir),
  saveShots: (id, images) => ipcRenderer.invoke('session-save-shots', id, images),
  readShot: (id, name) => ipcRenderer.invoke('session-read-shot', id, name),
  extensionsList: () => ipcRenderer.invoke('extensions-list'),
  extensionsSearch: (query) => ipcRenderer.invoke('extensions-search', query),
  extensionsInstall: (publisher, name, workspace) => ipcRenderer.invoke('extensions-install', publisher, name, workspace),
  extensionsInstallBundled: (workspace) => ipcRenderer.invoke('extensions-install-bundled', workspace),
  extensionsInstallVsix: () => ipcRenderer.invoke('extensions-install-vsix'),
  extensionsRemove: (id, workspace) => ipcRenderer.invoke('extensions-remove', id, workspace),
  extensionsEnable: (id, enabled, workspace) => ipcRenderer.invoke('extensions-enable', id, enabled, workspace),
  extensionsSync: (workspace) => ipcRenderer.invoke('extensions-sync', workspace),
  extensionsDecorations: (paths) => ipcRenderer.invoke('extensions-decorations', paths),
  extensionsResolve: (viewId) => ipcRenderer.invoke('extensions-resolve', viewId),
  extensionsTree: (viewId, elementId) => ipcRenderer.invoke('extensions-tree', viewId, elementId),
  extensionsMessage: (viewId, message) => ipcRenderer.invoke('extensions-message', viewId, message),
  onExtensionEvent: (callback) => subscribe('extension-event', dataSubs, callback),
  offExtensionEvent: (id) => unsubscribe('extension-event', dataSubs, id),
  setOpenAtLogin: (open) => ipcRenderer.invoke('set-open-at-login', open),
  setKeepRunning: (value) => ipcRenderer.invoke('set-keep-running', value),
  nodeBin: () => ipcRenderer.invoke('node-bin'),
  freePort: (start) => ipcRenderer.invoke('net:free-port', start),
  openLocal: (url) => ipcRenderer.invoke('app:open-local', url),
  terminalAttach: (opts) => ipcRenderer.invoke('terminal:attach', opts),
  terminalRestart: (opts) => ipcRenderer.invoke('terminal:restart', opts),
  terminalWrite: (id, data) => ipcRenderer.send('terminal:write', { id, data }),
  terminalResize: (id, cols, rows) => ipcRenderer.send('terminal:resize', { id, cols, rows }),
  onTerminalData: (callback) => subscribe('terminal:data', dataSubs, callback),
  offTerminalData: (id) => unsubscribe('terminal:data', dataSubs, id),
  onTerminalExit: (callback) => subscribe('terminal:exit', exitSubs, callback),
  offTerminalExit: (id) => unsubscribe('terminal:exit', exitSubs, id),
  saveTerminalLog: (id, cwd, text) => ipcRenderer.invoke('terminal:save-log', id, cwd, text),
  readTerminalLog: (file, start, end) => ipcRenderer.invoke('terminal:read-log', file, start, end),
  clipboardWrite: (text) => ipcRenderer.invoke('clipboard:write', text),
  clipboardRead: () => ipcRenderer.invoke('clipboard:read'),
  clipboardReadImage: () => ipcRenderer.invoke('clipboard:read-image'),
  setTitleBarOverlay: (payload) => ipcRenderer.invoke('set-titlebar-overlay', payload),
})
