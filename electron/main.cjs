const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell } = require('electron')
const path = require('path')
const { disposeTerminals, registerTerminal } = require('./terminal.cjs')
const { registerProjects } = require('./projects.cjs')
const { registerFiles } = require('./files.cjs')

app.setName('vecarbon harness')

let keepRunning = true
let quitting = false
/** @type {BrowserWindow | null} */
let mainWindow = null

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    title: 'vecarbon harness',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 18 },
    backgroundColor: '#F4F5F8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow = win
  win.once('ready-to-show', () => win.show())
  win.on('close', (event) => {
    if (keepRunning && !quitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_DEV) {
    win.loadURL('http://127.0.0.1:5173')
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

registerTerminal(ipcMain)
registerProjects(ipcMain)
registerFiles(ipcMain, () => app.getAppPath())

ipcMain.handle('clipboard:write', (_event, text) => {
  clipboard.writeText(String(text ?? ''))
})

ipcMain.handle('clipboard:read', () => clipboard.readText())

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

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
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
  createWindow()
  app.on('activate', () => {
    if (mainWindow) mainWindow.show()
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
