const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } = require('electron')
const path = require('path')
const { disposeTerminals, registerTerminal } = require('./terminal.cjs')
const { registerProjects } = require('./projects.cjs')
const { registerFiles } = require('./files.cjs')
const { registerChat } = require('./chat.cjs')
const { registerSession } = require('./session.cjs')
const { registerExtensions } = require('./extensions.cjs')

app.setName('vecarbon harness')

let keepRunning = true
let quitting = false
/** @type {BrowserWindow | null} */
let primaryWindow = null
/** @type {Map<string, BrowserWindow>} */
const projectWindows = new Map()
let windowOffset = 0

const mac = process.platform === 'darwin'
const win32 = process.platform === 'win32'

function createWindow(projectId, kind) {
  const id = String(projectId || '').trim()
  const start = kind === 'start'
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    title: 'vecarbon harness',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    backgroundColor: '#F4F5F8',
    ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 } } : {}),
    ...(win32 ? {
      titleBarStyle: 'hidden',
      autoHideMenuBar: true,
      titleBarOverlay: { color: '#f7f8fb', symbolColor: '#1b2130', height: 48 },
    } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })
  const primary = !primaryWindow || primaryWindow.isDestroyed()
  if (primary) primaryWindow = win
  else if (primaryWindow) {
    const [x, y] = primaryWindow.getPosition()
    windowOffset = (windowOffset + 32) % 160
    win.setPosition(x + 32 + windowOffset, y + 32)
  }
  if (id && !start) projectWindows.set(id, win)
  win.once('ready-to-show', () => win.show())
  win.on('close', (event) => {
    if (win === primaryWindow && keepRunning && !quitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => {
    if (primaryWindow === win) primaryWindow = null
    for (const [key, item] of projectWindows) {
      if (item === win) projectWindows.delete(key)
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_DEV) {
    const url = new URL('http://127.0.0.1:5173/')
    if (start) url.searchParams.set('start', '1')
    else if (id) url.searchParams.set('project', id)
    win.loadURL(url.toString())
  } else {
    const query = start ? { start: '1' } : id ? { project: id } : undefined
    win.loadFile(path.join(__dirname, '../dist/index.html'), query ? { query } : undefined)
  }
  return win
}

registerTerminal(ipcMain)
registerProjects(ipcMain)
registerFiles(ipcMain, () => app.getAppPath())
registerChat(ipcMain)
registerSession(ipcMain)
registerExtensions(ipcMain)

ipcMain.handle('app:open-local', async (_event, url) => {
  const href = String(url || '')
  if (!/^https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/.test(href)) return false
  await shell.openExternal(href)
  return true
})

ipcMain.handle('clipboard:write', (_event, text) => {
  clipboard.writeText(String(text ?? ''))
})

ipcMain.handle('clipboard:read', () => clipboard.readText())

ipcMain.handle('clipboard:read-image', () => {
  const image = clipboard.readImage()
  if (!image || image.isEmpty()) return ''
  const size = image.getSize()
  const edge = Math.max(size.width, size.height)
  const max = 1680
  const scaled = edge > max
    ? image.resize({
      width: Math.max(1, Math.round(size.width * max / edge)),
      height: Math.max(1, Math.round(size.height * max / edge)),
      quality: 'good',
    })
    : image
  return `data:image/jpeg;base64,${scaled.toJPEG(86).toString('base64')}`
})

ipcMain.handle('pick-directory', async () => {
  const win = BrowserWindow.getFocusedWindow() ?? undefined
  const result = await dialog.showOpenDialog(win, {
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

ipcMain.handle('set-open-at-login', (_event, open) => {
  app.setLoginItemSettings({ openAtLogin: Boolean(open) })
  return app.getLoginItemSettings().openAtLogin
})

ipcMain.handle('set-keep-running', (_event, value) => {
  keepRunning = Boolean(value)
})

ipcMain.handle('set-titlebar-overlay', (event, payload) => {
  if (!win32) return
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win || win.isDestroyed()) return
  const color = /^#[0-9a-fA-F]{6}$/.test(payload?.color) ? payload.color : '#f7f8fb'
  const symbolColor = /^#[0-9a-fA-F]{6}$/.test(payload?.symbolColor) ? payload.symbolColor : '#1b2130'
  win.setTitleBarOverlay({ color, symbolColor, height: 48 })
})

ipcMain.handle('open-start-window', () => {
  createWindow('', 'start')
  return true
})

ipcMain.handle('open-project-window', (_event, projectId) => {
  const id = String(projectId || '').trim()
  if (!id || id.length > 200) return false
  const existing = projectWindows.get(id)
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
    return true
  }
  createWindow(id)
  return true
})

app.whenReady().then(() => {
  if (mac) Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]))
  else Menu.setApplicationMenu(null)
  createWindow()
  app.on('activate', () => {
    if (primaryWindow && !primaryWindow.isDestroyed()) primaryWindow.show()
    else createWindow()
  })
})

app.on('before-quit', () => {
  quitting = true
  disposeTerminals()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
