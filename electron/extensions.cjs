const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')
const zlib = require('zlib')
const { isInside, realPath } = require('./paths.cjs')

const ROOT = path.join(os.homedir(), '.vecarbon', 'extensions')
const STATE = path.join(ROOT, 'state.json')
const MAX_VSIX = 30 * 1024 * 1024

const sseClients = new Set()
let assetOrigin = ''
let host = null
let requestSeq = 1
let hostGeneration = 0
const pending = new Map()
const runtime = new Map()

function ensureRoot() {
  fs.mkdirSync(ROOT, { recursive: true })
}

function readState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE, 'utf8'))
    return { disabled: Array.isArray(parsed.disabled) ? parsed.disabled : [] }
  } catch {
    return { disabled: [] }
  }
}

function writeState(state) {
  ensureRoot()
  fs.writeFileSync(STATE, JSON.stringify(state))
}

function viewsOf(manifest) {
  const groups = manifest?.contributes?.views || {}
  const views = []
  for (const [container, items] of Object.entries(groups)) {
    for (const view of items || []) {
      if (!view?.id) continue
      views.push({
        id: String(view.id),
        name: String(view.name || view.id),
        type: view.type === 'webview' ? 'webview' : 'tree',
        container: String(container),
      })
    }
  }
  return views
}

function describeDir(dir) {
  const manifestPath = path.join(dir, 'package.json')
  if (!fs.existsSync(manifestPath)) return null
  let manifest
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  } catch {
    return null
  }
  if (!manifest?.name || !manifest?.publisher) return null
  const id = `${manifest.publisher}.${manifest.name}`
  const disabled = readState().disabled.includes(id)
  const run = runtime.get(id)
  return {
    id,
    name: String(manifest.displayName || manifest.name),
    publisher: String(manifest.publisher),
    description: String(manifest.description || ''),
    version: String(manifest.version || ''),
    path: dir,
    main: String(manifest.main || './extension.js'),
    enabled: !disabled,
    views: viewsOf(manifest),
    running: Boolean(run?.ok),
    error: run?.error || '',
  }
}

function listExtensions() {
  ensureRoot()
  return fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => describeDir(path.join(ROOT, entry.name)))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'zh'))
}

function bundledDir() {
  const candidates = [
    path.join(process.cwd(), 'extension'),
    path.join(__dirname, '..', 'extension'),
  ]
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'package.json'))) || ''
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    const source = path.join(from, entry.name)
    const target = path.join(to, entry.name)
    if (entry.isDirectory()) copyDir(source, target)
    else fs.copyFileSync(source, target)
  }
}

function installDirectory(source) {
  const info = describeDir(source)
  if (!info) return { ok: false, error: '这个目录不是 VS Code 扩展' }
  ensureRoot()
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const existing = describeDir(path.join(ROOT, entry.name))
    if (existing?.id === info.id) fs.rmSync(existing.path, { recursive: true, force: true })
  }
  const dest = path.join(ROOT, `${info.id}-${info.version || '0.0.0'}`)
  copyDir(source, dest)
  const state = readState()
  state.disabled = state.disabled.filter((id) => id !== info.id)
  writeState(state)
  return { ok: true, extension: describeDir(dest) }
}

function extractVsix(file, dest) {
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(dest, { recursive: true })
  const extracted = spawnSync('tar', ['-xf', file, '-C', dest], { windowsHide: true })
  if (extracted.status !== 0) return { ok: false, error: '没有解开这个扩展包' }
  const inner = path.join(dest, 'extension')
  if (!fs.existsSync(path.join(inner, 'package.json'))) return { ok: false, error: '扩展包里没有 package.json' }
  return { ok: true, inner }
}

function installVsix(file) {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'vecarbon-vsix-'))
  try {
    const extracted = extractVsix(file, staging)
    if (!extracted.ok) return extracted
    return installDirectory(extracted.inner)
  } finally {
    fs.rmSync(staging, { recursive: true, force: true })
  }
}

function galleryHeaders(json) {
  return {
    accept: json ? 'application/json;api-version=3.0-preview.1' : 'application/octet-stream',
    'content-type': 'application/json',
    'user-agent': 'vecarbon',
  }
}

async function searchMarketplace(query) {
  const text = String(query || '').trim()
  if (!text) return { ok: true, results: [] }
  const response = await fetch('https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', {
    method: 'POST',
    headers: galleryHeaders(true),
    body: JSON.stringify({
      filters: [{
        criteria: [
          { filterType: 8, value: 'Microsoft.VisualStudio.Code' },
          { filterType: 10, value: text },
        ],
        pageNumber: 1,
        pageSize: 12,
        sortBy: 4,
        sortOrder: 0,
      }],
      assetTypes: ['Microsoft.VisualStudio.Services.Icons.Default', 'Microsoft.VisualStudio.Services.VSIXPackage'],
      flags: 914,
    }),
  })
  if (!response.ok) return { ok: false, error: `扩展市场返回 ${response.status}` }
  const data = await response.json()
  const results = (data.results?.[0]?.extensions || []).map((item) => {
    const version = item.versions?.[0]
    const files = version?.files || []
    const icon = files.find((file) => file.assetType === 'Microsoft.VisualStudio.Services.Icons.Default')?.source || ''
    const installs = item.statistics?.find((stat) => stat.statisticName === 'install')?.value || 0
    return {
      id: `${item.publisher.publisherName}.${item.extensionName}`,
      name: item.displayName || item.extensionName,
      publisher: item.publisher.publisherName,
      description: item.shortDescription || '',
      version: version?.version || '',
      installs,
      icon,
    }
  })
  return { ok: true, results }
}

async function installMarketplace(publisher, name) {
  const found = await searchMarketplace(`${publisher}.${name}`)
  const match = found.results?.find((item) => item.publisher === publisher && item.id === `${publisher}.${name}`) || found.results?.[0]
  if (!found.ok || !match?.version) return { ok: false, error: found.error || '没有找到这个扩展' }
  const detail = await fetch('https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery', {
    method: 'POST',
    headers: galleryHeaders(true),
    body: JSON.stringify({
      filters: [{
        criteria: [{ filterType: 7, value: `${publisher}.${name}` }],
        pageNumber: 1,
        pageSize: 1,
      }],
      flags: 914,
    }),
  })
  const detailJson = detail.ok ? await detail.json() : null
  const version = detailJson?.results?.[0]?.extensions?.[0]?.versions?.[0]
  const source = version?.files?.find((file) => file.assetType === 'Microsoft.VisualStudio.Services.VSIXPackage')?.source
  const versionText = version?.version || match.version
  const url = source || `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/${publisher}/vsextensions/${name}/${versionText}/vspackage`
  const response = await fetch(url, { headers: { accept: 'application/octet-stream', 'user-agent': 'vecarbon' } })
  if (!response.ok) return { ok: false, error: `没有下载到扩展（${response.status}）` }
  const raw = Buffer.from(await response.arrayBuffer())
  if (raw.length > MAX_VSIX) return { ok: false, error: '扩展包超过 30 MB，没有安装' }
  const body = raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw
  const file = path.join(os.tmpdir(), `vecarbon-${publisher}-${name}.vsix`)
  fs.writeFileSync(file, body)
  try {
    return installVsix(file)
  } finally {
    fs.rmSync(file, { force: true })
  }
}

function setEnabled(id, enabled) {
  const state = readState()
  state.disabled = state.disabled.filter((item) => item !== id)
  if (!enabled) state.disabled.push(id)
  writeState(state)
  return { ok: true }
}

function uninstall(id) {
  ensureRoot()
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = path.join(ROOT, entry.name)
    const info = describeDir(dir)
    if (info?.id === id) fs.rmSync(dir, { recursive: true, force: true })
  }
  const state = readState()
  state.disabled = state.disabled.filter((item) => item !== id)
  writeState(state)
  runtime.delete(id)
  return { ok: true }
}

function ignoreStreamError(stream) {
  stream?.on('error', () => {})
}

function publish(event) {
  for (const res of sseClients) {
    try { res.write(`data: ${JSON.stringify(event)}\n\n`) } catch { sseClients.delete(res) }
  }
  try {
    const electron = require('electron')
    if (electron?.BrowserWindow) {
      for (const win of electron.BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send('extension-event', event)
      }
    }
  } catch {
    // the dev server is plain node and reaches the page through the event stream
  }
}

function startAssetServer() {
  if (assetOrigin) return Promise.resolve(assetOrigin)
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      ignoreStreamError(res)
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      if (url.pathname === '/bridge.js') {
        res.setHeader('content-type', 'text/javascript; charset=utf-8')
        res.setHeader('access-control-allow-origin', '*')
        res.end("window.acquireVsCodeApi=function(){return{postMessage:function(message){parent.postMessage(message,'*')},getState:function(){return undefined},setState:function(){}}}")
        return
      }
      if (url.pathname === '/webview') {
        const viewId = url.searchParams.get('viewId') || ''
        callHost({ t: 'resolve', viewId }).then((result) => {
          const html = result.ok ? (result.result?.html || '') : ''
          const bridge = `<script src="${assetOrigin}/bridge.js"></script>`
          const page = html.includes('<head>') ? html.replace('<head>', `<head>${bridge}`) : `${bridge}${html}`
          res.setHeader('content-type', 'text/html; charset=utf-8')
          res.end(page || '这个视图没有内容')
        }).catch((error) => {
          res.statusCode = 500
          res.setHeader('content-type', 'text/plain; charset=utf-8')
          res.end(error.message || '视图没有打开')
        })
        return
      }
      const file = safeAsset(url.searchParams.get('id'), url.searchParams.get('path'))
      if (!file) {
        res.statusCode = 404
        res.end()
        return
      }
      res.setHeader('content-type', mime(file))
      res.setHeader('access-control-allow-origin', '*')
      const stream = fs.createReadStream(file)
      ignoreStreamError(stream)
      ignoreStreamError(res)
      req.on('close', () => stream.destroy())
      stream.pipe(res)
    })
    server.on('clientError', (_error, socket) => socket.destroy())
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      assetOrigin = `http://127.0.0.1:${address.port}`
      resolve(assetOrigin)
    })
  })
}

function webviewPage(viewId) {
  if (!assetOrigin || !viewId) return ''
  return `${assetOrigin}/webview?viewId=${encodeURIComponent(viewId)}`
}

function mime(file) {
  const ext = path.extname(file).toLowerCase()
  if (ext === '.html') return 'text/html; charset=utf-8'
  if (ext === '.js') return 'text/javascript; charset=utf-8'
  if (ext === '.css') return 'text/css; charset=utf-8'
  if (ext === '.svg') return 'image/svg+xml'
  if (ext === '.json') return 'application/json'
  return 'application/octet-stream'
}

function safeAsset(id, relative) {
  const info = listExtensions().find((item) => item.id === id)
  if (!info || !relative) return ''
  const file = path.resolve(info.path, relative)
  if (!isInside(info.path, file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return ''
  return realPath(file)
}

function stopHost() {
  if (!host) return
  host.kill()
  host = null
  hostReady = null
  for (const [id, resolve] of pending) {
    pending.delete(id)
    resolve({ ok: false, error: '扩展宿主已重启' })
  }
}

function writeHost(message) {
  const child = host
  if (!child?.stdin?.writable) return false
  try {
    child.stdin.write(`${JSON.stringify(message)}\n`)
    return true
  } catch {
    return false
  }
}

function callHost(message) {
  const id = requestSeq++
  return new Promise((resolve) => {
    pending.set(id, resolve)
    if (!writeHost({ ...message, id })) {
      pending.delete(id)
      resolve({ ok: false, error: '扩展宿主没有运行' })
    }
  })
}

function onHostLine(line) {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  if (message.t === 'reply') {
    const resolve = pending.get(message.id)
    pending.delete(message.id)
    resolve?.(message.error ? { ok: false, error: message.error } : { ok: true, result: message.result })
    return
  }
  if (message.t === 'event' && message.event) publish(message.event)
}

async function syncHost(workspace) {
  const token = ++hostGeneration
  stopHost()
  runtime.clear()
  const origin = await startAssetServer()
  if (token !== hostGeneration) return { ok: true, extensions: listExtensions() }
  const enabled = listExtensions().filter((item) => item.enabled && item.main)
  if (!enabled.length) return { ok: true, extensions: listExtensions() }
  const child = spawn(process.execPath, [path.join(__dirname, 'ext-host.cjs')], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', VECARBON_HOST: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  if (token !== hostGeneration) {
    child.kill()
    return { ok: true, extensions: listExtensions() }
  }
  host = child
  ignoreStreamError(child.stdin)
  ignoreStreamError(child.stdout)
  ignoreStreamError(child.stderr)
  child.on('error', () => {})
  let buffer = ''
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const line of lines) if (line.trim()) onHostLine(line)
  })
  child.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8').trim()
    if (text) publish({ t: 'log', text: text.slice(0, 400) })
  })
  child.on('exit', () => {
    if (host !== child) return
    host = null
    for (const [id, resolve] of pending) {
      pending.delete(id)
      resolve({ ok: false, error: '扩展宿主已退出' })
    }
  })
  const started = await callHost({
    t: 'start',
    workspace: workspace || '',
    origin,
    extensions: enabled.map((item) => ({ id: item.id, path: item.path, main: item.main })),
  })
  if (token !== hostGeneration) return { ok: true, extensions: listExtensions() }
  const statuses = started.result?.statuses || []
  for (const status of statuses) runtime.set(status.id, status)
  if (!started.ok && !statuses.length) {
    for (const item of enabled) runtime.set(item.id, { id: item.id, ok: false, error: started.error || '扩展没有启动' })
  }
  return { ok: true, extensions: listExtensions() }
}

async function decorationsFor(paths) {
  if (!host) return { ok: true, marks: [] }
  const result = await callHost({ t: 'decorate', paths: (paths || []).slice(0, 400) })
  return { ok: true, marks: result.result || [] }
}

function noteSaved(file) {
  if (!file) return
  writeHost({ t: 'saved', path: file })
}

async function afterChange(workspace) {
  return syncHost(workspace || '')
}

function registerExtensions(ipcMain) {
  ipcMain.handle('extensions-list', () => ({ ok: true, extensions: listExtensions(), bundled: Boolean(bundledDir()) }))
  ipcMain.handle('extensions-search', (_event, query) => searchMarketplace(query).catch((error) => ({ ok: false, error: error.message })))
  ipcMain.handle('extensions-install', async (_event, publisher, name, workspace) => {
    const installed = await installMarketplace(publisher, name).catch((error) => ({ ok: false, error: error.message }))
    if (installed.ok) await afterChange(workspace || '')
    return installed.ok ? { ...installed, extensions: listExtensions() } : installed
  })
  ipcMain.handle('extensions-install-bundled', async (_event, workspace) => {
    const source = bundledDir()
    if (!source) return { ok: false, error: '项目里没有自带扩展' }
    const installed = installDirectory(source)
    if (installed.ok) await afterChange(workspace || '')
    return installed.ok ? { ...installed, extensions: listExtensions() } : installed
  })
  ipcMain.handle('extensions-install-vsix', async () => {
    const electron = require('electron')
    const win = electron.BrowserWindow.getFocusedWindow() ?? undefined
    const picked = await electron.dialog.showOpenDialog(win, {
      title: '安装 VS Code 扩展',
      filters: [{ name: 'VSIX', extensions: ['vsix'] }],
      properties: ['openFile'],
    })
    if (picked.canceled || !picked.filePaths[0]) return { ok: false, error: '没有选择扩展包' }
    const installed = installVsix(picked.filePaths[0])
    if (installed.ok) await afterChange('')
    return installed.ok ? { ...installed, extensions: listExtensions() } : installed
  })
  ipcMain.handle('extensions-remove', async (_event, id, workspace) => {
    uninstall(id)
    await afterChange(workspace || '')
    return { ok: true, extensions: listExtensions() }
  })
  ipcMain.handle('extensions-enable', async (_event, id, enabled, workspace) => {
    setEnabled(id, Boolean(enabled))
    await afterChange(workspace || '')
    return { ok: true, extensions: listExtensions() }
  })
  ipcMain.handle('extensions-sync', (_event, workspace) => syncHost(workspace))
  ipcMain.handle('extensions-decorations', (_event, paths) => decorationsFor(paths))
  ipcMain.handle('extensions-resolve', async (_event, viewId) => {
    const result = await callHost({ t: 'resolve', viewId })
    return result.ok ? { ok: true, html: result.result?.html || '', url: webviewPage(viewId) } : result
  })
  ipcMain.handle('extensions-tree', async (_event, viewId, elementId) => {
    const result = await callHost({ t: 'tree', viewId, elementId: elementId || '' })
    return result.ok ? { ok: true, items: result.result || [] } : result
  })
  ipcMain.handle('extensions-message', (_event, viewId, message) => {
    writeHost({ t: 'webview-message', viewId, message })
    return { ok: true }
  })
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {})
      } catch (error) {
        reject(error)
      }
    })
  })
}

function sendJson(res, body) {
  res.statusCode = 200
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

async function handleExtensionHttp(req, res, url) {
  try {
    if (req.method === 'GET' && url.pathname === '/extensions/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      })
      ignoreStreamError(res)
      res.write('\n')
      sseClients.add(res)
      req.on('close', () => sseClients.delete(res))
      return
    }
    if (req.method === 'GET' && url.pathname === '/extensions') {
      sendJson(res, { ok: true, extensions: listExtensions(), bundled: Boolean(bundledDir()) })
      return
    }
    if (req.method === 'GET' && url.pathname === '/extensions/search') {
      sendJson(res, await searchMarketplace(url.searchParams.get('q')))
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/sync') {
      const body = await readBody(req)
      sendJson(res, await syncHost(body.workspace || ''))
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/decorations') {
      const body = await readBody(req)
      sendJson(res, await decorationsFor(body.paths || []))
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/install') {
      const body = await readBody(req)
      const installed = await installMarketplace(body.publisher, body.name)
      if (installed.ok) await afterChange(body.workspace || '')
      sendJson(res, installed.ok ? { ...installed, extensions: listExtensions() } : installed)
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/install-bundled') {
      const body = await readBody(req)
      const source = bundledDir()
      const installed = source ? installDirectory(source) : { ok: false, error: '项目里没有自带扩展' }
      if (installed.ok) await afterChange(body.workspace || '')
      sendJson(res, installed.ok ? { ...installed, extensions: listExtensions() } : installed)
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/remove') {
      const body = await readBody(req)
      uninstall(body.id)
      await afterChange(body.workspace || '')
      sendJson(res, { ok: true, extensions: listExtensions() })
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/enable') {
      const body = await readBody(req)
      setEnabled(body.id, Boolean(body.enabled))
      await afterChange(body.workspace || '')
      sendJson(res, { ok: true, extensions: listExtensions() })
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/resolve') {
      const body = await readBody(req)
      const result = await callHost({ t: 'resolve', viewId: body.viewId })
      sendJson(res, result.ok ? { ok: true, html: result.result?.html || '', url: webviewPage(body.viewId) } : result)
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/tree') {
      const body = await readBody(req)
      const result = await callHost({ t: 'tree', viewId: body.viewId, elementId: body.elementId || '' })
      sendJson(res, result.ok ? { ok: true, items: result.result || [] } : result)
      return
    }
    if (req.method === 'POST' && url.pathname === '/extensions/message') {
      const body = await readBody(req)
      writeHost({ t: 'webview-message', viewId: body.viewId, message: body.message })
      sendJson(res, { ok: true })
      return
    }
    sendJson(res, { ok: false, error: '没有这个扩展接口' })
  } catch (error) {
    sendJson(res, { ok: false, error: error.message || '扩展请求失败' })
  }
}

module.exports = {
  bundledDir,
  decorationsFor,
  handleExtensionHttp,
  listExtensions,
  noteSaved,
  registerExtensions,
  searchMarketplace,
  syncHost,
}
