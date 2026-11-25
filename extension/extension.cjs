const fs = require('fs')
const path = require('path')
const vscode = require('vscode')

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
  setTimeout(() => { void reveal() }, 700)
}

function deactivate() {}

module.exports = { activate, deactivate }
