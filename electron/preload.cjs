const { contextBridge, ipcRenderer } = require('electron')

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
  createDirectory: (parent, name) => ipcRenderer.invoke('create-directory', parent, name),
  cloneRepository: (url, parent) => ipcRenderer.invoke('clone-repository', url, parent),
  appRoot: () => ipcRenderer.invoke('app-root'),
  listDirectory: (root, dir) => ipcRenderer.invoke('list-directory', root, dir),
  readFile: (root, file) => ipcRenderer.invoke('read-file', root, file),
  writeFile: (root, file, content) => ipcRenderer.invoke('write-file', root, file, content),
  setOpenAtLogin: (open) => ipcRenderer.invoke('set-open-at-login', open),
  setKeepRunning: (value) => ipcRenderer.invoke('set-keep-running', value),
  terminalAttach: (opts) => ipcRenderer.invoke('terminal:attach', opts),
  terminalRestart: (opts) => ipcRenderer.invoke('terminal:restart', opts),
  terminalWrite: (id, data) => ipcRenderer.send('terminal:write', { id, data }),
  terminalResize: (id, cols, rows) => ipcRenderer.send('terminal:resize', { id, cols, rows }),
  onTerminalData: (callback) => subscribe('terminal:data', dataSubs, callback),
  offTerminalData: (id) => unsubscribe('terminal:data', dataSubs, id),
  onTerminalExit: (callback) => subscribe('terminal:exit', exitSubs, callback),
  offTerminalExit: (id) => unsubscribe('terminal:exit', exitSubs, id),
  clipboardWrite: (text) => ipcRenderer.invoke('clipboard:write', text),
  clipboardRead: () => ipcRenderer.invoke('clipboard:read'),
})
