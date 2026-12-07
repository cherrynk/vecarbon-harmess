process.env.VECARBON_HOST = '1'
process.on('unhandledRejection', (error) => {
  console.error(error?.stack || error)
})
const fs = require('fs')
const path = require('path')
const readline = require('readline')
const Module = require('module')
const { createVscode } = require('./vscode-shim.cjs')

console.log = (...args) => console.error(...args)

const registry = {
  commands: new Map(),
  decorations: new Set(),
  trees: new Map(),
  webviews: new Map(),
  nodes: new Map(),
  nodeSeq: 1,
  saved: null,
  watched: null,
  workspace: '',
  origin: 'http://127.0.0.1',
  current: null,
  extensions: new Map(),
  emit(event) {
    process.stdout.write(`${JSON.stringify({ t: 'event', event })}\n`)
  },
}

const vscode = createVscode(registry)

const originalResolve = Module._resolveFilename
Module._resolveFilename = function resolveFilename(request, parent, isMain, options) {
  if (request === 'vscode') return path.join(__dirname, 'vscode-shim.cjs')
  return originalResolve.call(this, request, parent, isMain, options)
}
require.cache[path.join(__dirname, 'vscode-shim.cjs')] = {
  id: 'vscode',
  filename: path.join(__dirname, 'vscode-shim.cjs'),
  loaded: true,
  exports: vscode,
}

function reply(id, result, error) {
  process.stdout.write(`${JSON.stringify({ t: 'reply', id, result, error })}\n`)
}

function colorId(color) {
  if (!color) return ''
  if (typeof color === 'string') return color
  return color.id || ''
}

async function decorate(paths) {
  const marks = []
  for (const file of paths || []) {
    const uri = vscode.Uri.file(file)
    for (const provider of registry.decorations) {
      try {
        const decoration = await provider.provideFileDecoration?.(uri)
        if (!decoration) continue
        marks.push({
          path: file,
          badge: decoration.badge || '',
          tooltip: decoration.tooltip || '',
          color: colorId(decoration.color),
        })
        break
      } catch (error) {
        console.error(error)
      }
    }
  }
  return marks
}

function exposeTreeItem(viewId, element) {
  const provider = registry.trees.get(viewId)
  if (!provider || element == null) return null
  const item = provider.getTreeItem(element)
  const id = `${viewId}:${registry.nodeSeq++}`
  registry.nodes.set(id, { viewId, element })
  const label = typeof item?.label === 'string' ? item.label : (item?.label?.label || '')
  const target = item?.command?.arguments?.find((arg) => arg?.fsPath)?.fsPath || item?.resourceUri?.fsPath || ''
  return {
    id,
    label,
    description: typeof item?.description === 'string' ? item.description : '',
    collapsible: item?.collapsibleState === vscode.TreeItemCollapsibleState.Collapsed || item?.collapsibleState === vscode.TreeItemCollapsibleState.Expanded,
    path: target,
  }
}

async function treeItems(viewId, elementId) {
  const provider = registry.trees.get(viewId)
  if (!provider) return []
  const parent = elementId ? registry.nodes.get(elementId)?.element : undefined
  const children = (await provider.getChildren(parent)) || []
  return children.map((element) => exposeTreeItem(viewId, element)).filter(Boolean)
}

async function resolveWebview(viewId) {
  const record = registry.webviews.get(viewId)
  if (!record) return { html: '' }
  if (record.webview) return { html: record.webview.html || '' }
  record.webview = new registry.Webview(viewId, record.extension)
  {
    const previous = registry.current
    registry.current = record.extension
    try {
      await record.provider.resolveWebviewView?.({
        webview: record.webview,
        viewType: viewId,
        visible: true,
        onDidChangeVisibility: new vscode.EventEmitter().event,
        onDidDispose: new vscode.EventEmitter().event,
        show() {},
      })
    } finally {
      registry.current = previous
    }
  }
  return { html: record.webview.html || '' }
}

function deliverWebviewMessage(viewId, message) {
  const record = registry.webviews.get(viewId)
  record?.webview?.received.fire(message)
}

function createMemento() {
  const data = new Map()
  return {
    keys() {
      return [...data.keys()]
    },
    get(key, defaultValue) {
      return data.has(key) ? data.get(key) : defaultValue
    },
    update(key, value) {
      if (value === undefined) data.delete(key)
      else data.set(key, value)
      return Promise.resolve()
    },
  }
}

function readPackage(extension) {
  try {
    return JSON.parse(fs.readFileSync(path.join(extension.path, 'package.json'), 'utf8'))
  } catch {
    return {}
  }
}

function createExtensionRecord(extension) {
  let pending = null
  const record = {
    id: extension.id,
    extensionPath: extension.path,
    extensionUri: vscode.Uri.file(extension.path),
    isActive: false,
    packageJSON: readPackage(extension),
    exports: undefined,
    activate() {
      if (record.isActive) return Promise.resolve(record.exports)
      if (!pending) pending = run()
      return pending
    },
  }
  async function run() {
    const mainFile = path.resolve(extension.path, extension.main || './extension.js')
    if (!fs.existsSync(mainFile)) throw new Error('没有找到扩展入口')
    const previous = registry.current
    registry.current = extension
    try {
      delete require.cache[mainFile]
      const loaded = require(mainFile)
      const activate = loaded?.activate || loaded
      record.exports = await activate({
        subscriptions: [],
        extensionPath: extension.path,
        extensionUri: vscode.Uri.file(extension.path),
        extensionMode: vscode.ExtensionMode.Production,
        globalState: createMemento(),
        workspaceState: createMemento(),
        secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} },
        asAbsolutePath: (relative) => path.join(extension.path, relative),
        storageUri: undefined,
        globalStorageUri: vscode.Uri.file(extension.path),
        logUri: vscode.Uri.file(extension.path),
      })
      record.isActive = true
      return record.exports
    } catch (error) {
      pending = null
      throw error
    } finally {
      registry.current = previous
    }
  }
  return record
}

async function activateAll(extensions) {
  registry.extensions.clear()
  const records = (extensions || []).map((extension) => {
    const record = createExtensionRecord(extension)
    registry.extensions.set(extension.id, record)
    return record
  })
  const statuses = []
  for (const record of records) {
    try {
      await record.activate()
      statuses.push({ id: record.id, ok: true })
    } catch (error) {
      statuses.push({ id: record.id, ok: false, error: error?.message || '扩展没有启动' })
    }
  }
  registry.current = null
  const views = (extensions || []).flatMap((extension) => viewActions(extension))
  if (views.length) registry.emit({ t: 'extension-actions', views })
  return statuses
}

function viewActions(extension) {
  const manifestPath = path.join(extension.path || '', 'package.json')
  if (!manifestPath || !fs.existsSync(manifestPath)) return []
  let manifest
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  } catch {
    return []
  }
  const titles = new Map()
  for (const command of manifest?.contributes?.commands || []) {
    if (command?.command) titles.set(String(command.command), String(command.title || command.command))
  }
  const byView = new Map()
  const add = (viewId, command, title) => {
    if (!viewId || !command) return
    const list = byView.get(viewId) || []
    if (list.some((item) => item.command === command)) return
    list.push({ command, title: title || titles.get(command) || command })
    byView.set(viewId, list)
  }
  for (const item of manifest?.contributes?.menus?.['view/title'] || []) {
    const when = String(item?.when || '').trim()
    const group = String(item?.group || '')
    const match = when.match(/^view == ([A-Za-z0-9._-]+)$/)
    if (!match || !group.startsWith('navigation')) continue
    add(match[1], String(item.command || ''), titles.get(String(item.command || '')))
  }
  for (const welcome of manifest?.contributes?.viewsWelcome || []) {
    const viewId = String(welcome?.view || '')
    const text = String(welcome?.contents || '')
    for (const link of text.matchAll(/\[([^\]]+)\]\(command:([^)\s]+)\)/g)) {
      add(viewId, link[2], titles.get(link[2]) || link[1])
    }
  }
  return [...byView.entries()].map(([id, actions]) => ({ id, actions }))
}

async function handle(message) {
  if (!message || typeof message !== 'object') return
  try {
    if (message.t === 'start') {
      registry.workspace = message.workspace || ''
      registry.origin = message.origin || registry.origin
      const statuses = await activateAll(message.extensions)
      reply(message.id, { statuses })
      return
    }
    if (message.t === 'decorate') {
      reply(message.id, await decorate(message.paths))
      return
    }
    if (message.t === 'resolve') {
      reply(message.id, await resolveWebview(message.viewId))
      return
    }
    if (message.t === 'tree') {
      reply(message.id, await treeItems(message.viewId, message.elementId || ''))
      return
    }
    if (message.t === 'webview-message' && message.viewId === '__command__') {
      try {
        await vscode.commands.executeCommand(message.message?.command, ...(message.message?.args || []))
      } catch (error) {
        console.error(error)
        registry.emit({ t: 'message', text: error?.message || '命令没有跑起来' })
      }
      return
    }
    if (message.t === 'webview-message') {
      deliverWebviewMessage(message.viewId, message.message)
      return
    }
    if (message.t === 'saved' && message.path) {
      registry.saved.fire({ uri: vscode.Uri.file(message.path), fileName: message.path })
      registry.watched.fire(vscode.Uri.file(message.path))
    }
  } catch (error) {
    if (message.id) reply(message.id, null, error?.message || '扩展宿主处理失败')
    else console.error(error)
  }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const text = line.trim()
  if (!text) return
  try {
    void handle(JSON.parse(text))
  } catch (error) {
    console.error(error)
  }
})
