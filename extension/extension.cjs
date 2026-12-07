const fs = require('fs')
const path = require('path')
const vscode = require('vscode')
const { gitChanges } = require('./gitstatus.cjs')

const STATUS_TEXT = { added: '新增', modified: '已修改', deleted: '已删除', conflict: '有冲突' }
const STATUS_COLOR = {
  added: 'gitDecoration.untrackedResourceForeground',
  modified: 'gitDecoration.modifiedResourceForeground',
  deleted: 'gitDecoration.deletedResourceForeground',
  conflict: 'gitDecoration.conflictingResourceForeground',
}

const DIST = path.join(__dirname, 'dist')

function webviewHtml(webview) {
  const file = path.join(DIST, 'embed.html')
  if (!fs.existsSync(file)) {
    return `<!doctype html><html><body style="font-family:sans-serif;padding:16px">面板还没构建。在项目目录运行 npm run build:embed。</body></html>`
  }
  let html = fs.readFileSync(file, 'utf8').replace(/\s+crossorigin(?:="[^"]*")?/g, '')
  const csp = webview.cspSource
  html = html.replace(/(href|src)="(\.\/[^"]+)"/g, (_match, attr, rel) => {
    const uri = webview.asWebviewUri(vscode.Uri.file(path.join(DIST, rel.replace(/^\.\//, ''))))
    return `${attr}="${uri}"`
  })
  const meta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${csp} data:; style-src ${csp} 'unsafe-inline'; script-src ${csp}; font-src ${csp};">`
  return html.replace('<head>', `<head>${meta}`)
}

async function openMatch(text) {
  const folder = vscode.workspace.workspaceFolders?.[0]
  if (!folder) return null
  const mentioned = String(text || '').match(/[\w./-]+\.(?:tsx?|jsx?|css|json|py|md)/g) || []
  const hinted = []
  if (/作品集|首页|Home/.test(text)) hinted.push('src/views/Home.tsx')
  if (/设置/.test(text)) hinted.push('src/views/Settings.tsx')
  if (/终端|terminal/.test(text)) hinted.push('src/views/TerminalPane.tsx')
  const candidates = [...mentioned, ...hinted, 'src/App.tsx', 'package.json']
  for (const rel of candidates) {
    const uri = vscode.Uri.joinPath(folder.uri, ...rel.split('/'))
    try {
      await vscode.workspace.fs.stat(uri)
      await vscode.window.showTextDocument(uri, { preview: false, viewColumn: vscode.ViewColumn.One })
      return rel
    } catch {
      // try the next candidate
    }
  }
  return null
}

async function reveal() {
  try {
    await openMatch('src/App.tsx')
  } catch {
    // the editor can open later, when a task arrives
  }
  try {
    await vscode.commands.executeCommand('vecarbon.chat.focus')
  } catch {
    // the view is registered on startup; a later task can focus it again
  }
}

function activate(context) {
  const changes = new ChangeTree()
  const decorations = new ChangeColors(changes)
  const watcher = vscode.workspace.createFileSystemWatcher('**/*')
  let pending = null
  const schedule = () => {
    clearTimeout(pending)
    pending = setTimeout(() => changes.refresh(), 800)
  }
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('vecarbon.changes', changes),
    vscode.window.registerFileDecorationProvider(decorations),
    vscode.commands.registerCommand('vecarbon.refreshChanges', () => changes.refresh()),
    vscode.workspace.onDidSaveTextDocument(schedule),
    watcher,
    watcher.onDidChange(schedule),
    watcher.onDidCreate(schedule),
    watcher.onDidDelete(schedule),
  )
  changes.refresh()

  const provider = {
    resolveWebviewView(webviewView) {
      const webview = webviewView.webview
      webview.options = {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.file(DIST)],
      }
      webview.html = webviewHtml(webview)
      webview.onDidReceiveMessage(async (message) => {
        if (!message || typeof message !== 'object') return
        if (message.type === 'ready') {
          const folder = vscode.workspace.workspaceFolders?.[0]
          webview.postMessage({ type: 'workspace', name: folder?.name || '未打开文件夹' })
          return
        }
        if (message.type === 'task') {
          const rel = await openMatch(message.text)
          if (rel) webview.postMessage({ type: 'opened', path: rel })
          else vscode.window.showInformationMessage('先用这个窗口打开一个文件夹，文件才会出现在编辑器里。')
        }
      }, null, context.subscriptions)
    },
  }

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('vecarbon.chat', provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  )
  if (!process.env.VECARBON_HOST) setTimeout(() => { void reveal() }, 700)
}

class ChangeTree {
  constructor() {
    this.entries = []
    this.byPath = new Map()
    this._onDidChange = new vscode.EventEmitter()
    this.onDidChangeTreeData = this._onDidChange.event
  }

  refresh() {
    const folder = vscode.workspace.workspaceFolders?.[0]
    const result = folder ? gitChanges(folder.uri.fsPath) : { ok: true, entries: [] }
    this.entries = result.entries || []
    this.byPath = new Map(this.entries.map((entry) => [normPath(entry.path), entry]))
    this._onDidChange.fire()
  }

  getTreeItem(element) {
    if (element.group) {
      const item = new vscode.TreeItem(element.group, vscode.TreeItemCollapsibleState.Expanded)
      item.description = String(element.count)
      return item
    }
    const item = new vscode.TreeItem(element.name, vscode.TreeItemCollapsibleState.None)
    item.resourceUri = element.uri
    item.description = STATUS_TEXT[element.kind] || ''
    item.tooltip = `${element.uri.fsPath} · ${STATUS_TEXT[element.kind] || ''}`
    item.command = {
      command: 'vscode.open',
      title: '打开文件',
      arguments: [element.uri],
    }
    return item
  }

  getChildren(element) {
    if (element?.group) return element.items
    if (element) return []
    const groups = [
      ['已修改', 'modified'],
      ['新增', 'added'],
      ['已删除', 'deleted'],
      ['冲突', 'conflict'],
    ]
    return groups.flatMap(([title, kind]) => {
      const items = this.entries
        .filter((entry) => entry.kind === kind)
        .map((entry) => ({
          kind,
          name: path.basename(entry.path) + (entry.directory ? '/' : ''),
          uri: vscode.Uri.file(entry.path),
        }))
      if (!items.length) return []
      return [{ group: title, count: items.length, items }]
    })
  }
}

class ChangeColors {
  constructor(tree) {
    this.tree = tree
    this._onDidChange = new vscode.EventEmitter()
    this.onDidChangeFileDecorations = this._onDidChange.event
    tree.onDidChangeTreeData(() => this._onDidChange.fire(undefined))
  }

  provideFileDecoration(uri) {
    const key = normPath(uri.fsPath)
    let hit = this.tree.byPath?.get(key)
    if (!hit) {
      hit = this.tree.entries.find((entry) => entry.directory && entry.kind === 'added' && key.startsWith(`${normPath(entry.path)}/`))
    }
    if (!hit) return undefined
    const color = new vscode.ThemeColor(STATUS_COLOR[hit.kind] || STATUS_COLOR.modified)
    return new vscode.FileDecoration(hit.label || undefined, STATUS_TEXT[hit.kind], color)
  }
}

function normPath(file) {
  return path.resolve(file).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

function deactivate() {}

module.exports = { activate, deactivate }
