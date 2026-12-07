const fs = require('fs')
const os = require('os')
const path = require('path')

const FileType = { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 }

class Disposable {
  constructor(call) {
    this.call = call
  }

  dispose() {
    const call = this.call
    this.call = null
    call?.()
  }

  static from(...items) {
    return new Disposable(() => items.forEach((item) => item?.dispose?.()))
  }
}

class EventEmitter {
  constructor() {
    this.listeners = new Set()
  }

  get event() {
    return (listener) => {
      this.listeners.add(listener)
      return new Disposable(() => this.listeners.delete(listener))
    }
  }

  fire(value) {
    for (const listener of this.listeners) listener(value)
  }
}

class Uri {
  constructor(scheme, fsPath) {
    this.scheme = scheme
    this.fsPath = fsPath
    this.path = fsPath
  }

  toString() {
    return this.fsPath
  }

  static file(fsPath) {
    return new Uri('file', path.resolve(String(fsPath || '')))
  }

  static joinPath(base, ...parts) {
    return Uri.file(path.join(base?.fsPath || '', ...parts))
  }

  static parse(value) {
    const text = String(value || '')
    if (text.startsWith('file:')) return Uri.file(text.replace(/^file:\/\//, ''))
    return new Uri(text.split(':')[0] || 'file', text)
  }
}

class ThemeColor {
  constructor(id) {
    this.id = id
  }
}

class ThemeIcon {
  constructor(id, color) {
    this.id = id
    this.color = color
  }
}

class TreeItem {
  constructor(label, collapsibleState) {
    this.label = label
    this.collapsibleState = collapsibleState
  }
}

class FileDecoration {
  constructor(badge, tooltip, color) {
    this.badge = badge
    this.tooltip = tooltip
    this.color = color
  }
}

class MarkdownString {
  constructor(value = '') {
    this.value = value
  }
}

class Position {
  constructor(line, character) {
    this.line = line
    this.character = character
  }
}

class Range {
  constructor(startLine, startCharacter, endLine, endCharacter) {
    this.start = new Position(startLine, startCharacter)
    this.end = new Position(endLine, endCharacter)
  }
}

class Selection extends Range {}

class CompletionItem {
  constructor(label, kind) {
    this.label = label
    this.kind = kind
  }
}

class CodeLens {
  constructor(range, command) {
    this.range = range
    this.command = command
  }
}

class DocumentLink {
  constructor(range, target) {
    this.range = range
    this.target = target
  }
}

class CancellationTokenSource {
  constructor() {
    this.token = { isCancellationRequested: false, onCancellationRequested: disposableCall }
  }

  cancel() {
    this.token.isCancellationRequested = true
  }

  dispose() {}
}

class SnippetString {
  constructor(value = '') {
    this.value = value
  }
}

class FoldingRange {
  constructor(start, end, kind) {
    this.start = start
    this.end = end
    this.kind = kind
  }
}

class Color {
  constructor(red, green, blue, alpha) {
    this.red = red
    this.green = green
    this.blue = blue
    this.alpha = alpha
  }
}

class ColorInformation {
  constructor(range, color) {
    this.range = range
    this.color = color
  }
}

class ColorPresentation {
  constructor(label) {
    this.label = label
  }
}

class CallHierarchyItem {
  constructor(kind, name, detail, uri, range, selectionRange) {
    this.kind = kind
    this.name = name
    this.detail = detail
    this.uri = uri
    this.range = range
    this.selectionRange = selectionRange
  }
}

class CallHierarchyIncomingCall {
  constructor(from, fromRanges) {
    this.from = from
    this.fromRanges = fromRanges
  }
}

class CallHierarchyOutgoingCall {
  constructor(to, fromRanges) {
    this.to = to
    this.fromRanges = fromRanges
  }
}

class DataTransferItem {
  constructor(value) {
    this.value = value
  }
}

class DocumentDropEdit {
  constructor(insertText) {
    this.insertText = insertText
  }
}

const ConfigurationTarget = { Global: 1, Workspace: 2, WorkspaceFolder: 3 }
const ProgressLocation = { SourceControl: 1, Window: 10, Notification: 15 }
const FoldingRangeKind = { Comment: 1, Imports: 2, Region: 3 }
const CompletionItemKind = { Text: 0, Method: 1, Function: 2, Constructor: 3, Field: 4, Variable: 5, Class: 6, Interface: 7, Module: 8, Property: 9, Unit: 10, Value: 11, Enum: 12, Keyword: 13, Snippet: 14, Color: 15, File: 16, Reference: 17, Folder: 18, EnumMember: 19, Constant: 20, Struct: 21, Event: 22, Operator: 23, TypeParameter: 24 }
const CompletionItemTag = { Deprecated: 1 }
const CompletionTriggerKind = { Invoke: 0, TriggerCharacter: 1, TriggerForIncompleteCompletions: 2 }
const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 }
const DiagnosticTag = { Unnecessary: 1, Deprecated: 2 }
const DocumentHighlightKind = { Text: 0, Read: 1, Write: 2 }
const SignatureHelpTriggerKind = { Invoke: 1, TriggerCharacter: 2, ContentChange: 3 }
const SymbolKind = { File: 0, Module: 1, Namespace: 2, Package: 3, Class: 4, Method: 5, Property: 6, Field: 7, Constructor: 8, Enum: 9, Interface: 10, Function: 11, Variable: 12, Constant: 13, String: 14, Number: 15, Boolean: 16, Array: 17, Object: 18, Key: 19, Null: 20, EnumMember: 21, Struct: 22, Event: 23, Operator: 24, TypeParameter: 25 }
const TextDocumentSaveReason = { Manual: 1, AfterDelay: 2, FocusOut: 3 }

class CodeActionKind {
  constructor(value) {
    this.value = value
  }

  append(...parts) {
    return new CodeActionKind([this.value, ...parts].filter(Boolean).join('.'))
  }

  contains(other) {
    return other?.value === this.value || String(other?.value || '').startsWith(`${this.value}.`)
  }
}
CodeActionKind.Empty = new CodeActionKind('')
CodeActionKind.QuickFix = new CodeActionKind('quickfix')
CodeActionKind.Refactor = new CodeActionKind('refactor')
CodeActionKind.RefactorExtract = new CodeActionKind('refactor.extract')
CodeActionKind.RefactorInline = new CodeActionKind('refactor.inline')
CodeActionKind.RefactorRewrite = new CodeActionKind('refactor.rewrite')
CodeActionKind.Source = new CodeActionKind('source')
CodeActionKind.SourceOrganizeImports = new CodeActionKind('source.organizeImports')
CodeActionKind.SourceFixAll = new CodeActionKind('source.fixAll')

class CodeAction {
  constructor(title, kind) {
    this.title = title
    this.kind = kind
  }
}

class CompletionList {
  constructor(items = [], isIncomplete = false) {
    this.items = items
    this.isIncomplete = isIncomplete
  }
}

class Diagnostic {
  constructor(range, message, severity) {
    this.range = range
    this.message = message
    this.severity = severity
  }
}

class DiagnosticRelatedInformation {
  constructor(location, message) {
    this.location = location
    this.message = message
  }
}

class DocumentHighlight {
  constructor(range, kind) {
    this.range = range
    this.kind = kind
  }
}

class DocumentSymbol {
  constructor(name, detail, kind, range, selectionRange) {
    this.name = name
    this.detail = detail
    this.kind = kind
    this.range = range
    this.selectionRange = selectionRange
    this.children = []
  }
}

class Hover {
  constructor(contents, range) {
    this.contents = contents
    this.range = range
  }
}

class Location {
  constructor(uri, range) {
    this.uri = uri
    this.range = range
  }
}

class ParameterInformation {
  constructor(label, documentation) {
    this.label = label
    this.documentation = documentation
  }
}

class SelectionRange {
  constructor(range, parent) {
    this.range = range
    this.parent = parent
  }
}

class SemanticTokens {
  constructor(data) {
    this.data = data
  }
}

class SemanticTokensEdit {
  constructor(start, deleteCount, data) {
    this.start = start
    this.deleteCount = deleteCount
    this.data = data
  }
}

class SemanticTokensEdits {
  constructor(edits) {
    this.edits = edits
  }
}

class SignatureInformation {
  constructor(label, documentation) {
    this.label = label
    this.documentation = documentation
    this.parameters = []
  }
}

class SignatureHelp {
  constructor() {
    this.signatures = []
    this.activeSignature = 0
    this.activeParameter = 0
  }
}

class SymbolInformation {
  constructor(name, kind, range, uri) {
    this.name = name
    this.kind = kind
    this.location = new Location(uri, range)
  }
}

class TextEdit {
  constructor(range, newText) {
    this.range = range
    this.newText = newText
  }

  static replace(range, newText) {
    return new TextEdit(range, newText)
  }

  static insert(position, newText) {
    return new TextEdit(new Range(position?.line || 0, position?.character || 0, position?.line || 0, position?.character || 0), newText)
  }

  static delete(range) {
    return new TextEdit(range, '')
  }
}

class WorkspaceEdit {
  constructor() {
    this.entries = []
  }

  set(uri, edits) {
    this.entries.push([uri, edits])
  }
}

const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 }
const ViewColumn = { Active: -1, Beside: -2, One: 1, Two: 2, Three: 3 }
const StatusBarAlignment = { Left: 1, Right: 2 }
const ExtensionMode = { Production: 1, Development: 2, Test: 3 }

function disposableCall() {
  return new Disposable(() => {})
}

const configOverrides = new Map()
let configDefaults = null

function flattenConfig(properties, into) {
  for (const [key, schema] of Object.entries(properties || {})) {
    if (!schema || typeof schema !== 'object') continue
    if (Object.prototype.hasOwnProperty.call(schema, 'default')) into.set(key, schema.default)
    if (schema.type === 'object' && schema.properties) {
      const value = {}
      for (const [child, childSchema] of Object.entries(schema.properties)) {
        if (!childSchema || !Object.prototype.hasOwnProperty.call(childSchema, 'default')) continue
        value[child] = childSchema.default
        into.set(`${key}.${child}`, childSchema.default)
      }
      if (!into.has(key)) into.set(key, value)
    }
  }
}

function configurationDefaults() {
  if (configDefaults) return configDefaults
  configDefaults = new Map()
  const root = path.join(os.homedir(), '.vecarbon', 'extensions')
  if (!fs.existsSync(root)) return configDefaults
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const manifestPath = path.join(root, entry.name, 'package.json')
    if (!fs.existsSync(manifestPath)) continue
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      const configuration = manifest?.contributes?.configuration
      const sections = Array.isArray(configuration) ? configuration : configuration ? [configuration] : []
      for (const section of sections) flattenConfig(section.properties, configDefaults)
    } catch {
      // 某个扩展的 package.json 读不了就跳过，不影响其它扩展
    }
  }
  return configDefaults
}

function assignConfigPath(target, dotted, value) {
  const parts = dotted.split('.')
  let cursor = target
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index]
    if (!cursor[part] || typeof cursor[part] !== 'object') cursor[part] = {}
    cursor = cursor[part]
  }
  cursor[parts[parts.length - 1]] = value
}

function copyConfig(value) {
  if (Array.isArray(value)) return value.slice()
  if (value && typeof value === 'object') return { ...value }
  return value
}

function lookupConfig(fullKey) {
  if (configOverrides.has(fullKey)) return configOverrides.get(fullKey)
  const defaults = configurationDefaults()
  if (defaults.has(fullKey)) return copyConfig(defaults.get(fullKey))
  const prefix = `${fullKey}.`
  const nested = {}
  let found = false
  for (const [key, value] of defaults) {
    if (!key.startsWith(prefix)) continue
    found = true
    assignConfigPath(nested, key.slice(prefix.length), configOverrides.has(key) ? configOverrides.get(key) : value)
  }
  return found ? nested : undefined
}

function outputChannel(name) {
  return {
    name,
    append() {},
    appendLine() {},
    replace() {},
    clear() {},
    show() {},
    hide() {},
    dispose() {},
  }
}

function statusBarItem() {
  return {
    text: '',
    tooltip: '',
    show() {},
    hide() {},
    dispose() {},
  }
}

function createVscode(registry) {
  if (!registry.saved) registry.saved = new EventEmitter()
  if (!registry.watched) registry.watched = new EventEmitter()
  const webviewHtml = new Map()

  function currentExtension() {
    return registry.current
  }

  function emit(event) {
    registry.emit(event)
  }

  class Webview {
    constructor(viewId, extension, options = {}) {
      this.viewId = viewId
      this.extension = extension
      this.kind = options.kind || 'view'
      this.title = options.title || ''
      this.options = {}
      this._html = ''
      this.cspSource = registry.origin
      this.received = new EventEmitter()
      this.onDidReceiveMessage = this.received.event
    }

    get html() {
      return this._html
    }

    set html(value) {
      this._html = String(value ?? '')
      webviewHtml.set(this.viewId, this._html)
      if (this.kind === 'panel') emit({ t: 'panel', viewId: this.viewId, title: this.title })
      else emit({ t: 'webview', viewId: this.viewId, html: this._html })
    }

    postMessage(message) {
      emit({ t: 'webview-post', viewId: this.viewId, message })
      return Promise.resolve(true)
    }

    asWebviewUri(uri) {
      const extension = this.extension || currentExtension()
      const base = extension?.path || ''
      const rel = path.relative(base, uri?.fsPath || '')
      if (!base || !rel || rel.startsWith('..') || path.isAbsolute(rel)) return Uri.file(uri?.fsPath || '')
      const url = `${registry.origin}/asset?id=${encodeURIComponent(extension.id)}&path=${encodeURIComponent(rel.replace(/\\/g, '/'))}`
      return { scheme: 'http', fsPath: uri.fsPath, path: url, toString: () => url }
    }
  }

  const vscode = {
    FileType,
    TreeItemCollapsibleState,
    ViewColumn,
    StatusBarAlignment,
    ExtensionMode,
    Disposable,
    EventEmitter,
    Uri,
    ThemeColor,
    ThemeIcon,
    TreeItem,
    FileDecoration,
    MarkdownString,
    Position,
    Range,
    Selection,
    CompletionItem,
    CodeLens,
    DocumentLink,
    CancellationTokenSource,
    SnippetString,
    FoldingRange,
    FoldingRangeKind,
    Color,
    ColorInformation,
    ColorPresentation,
    CallHierarchyItem,
    CallHierarchyIncomingCall,
    CallHierarchyOutgoingCall,
    DataTransferItem,
    DocumentDropEdit,
    ConfigurationTarget,
    ProgressLocation,
    CompletionItemKind,
    CompletionItemTag,
    CompletionTriggerKind,
    DiagnosticSeverity,
    DiagnosticTag,
    DocumentHighlightKind,
    SignatureHelpTriggerKind,
    SymbolKind,
    TextDocumentSaveReason,
    CodeActionKind,
    CodeAction,
    CompletionList,
    Diagnostic,
    DiagnosticRelatedInformation,
    DocumentHighlight,
    DocumentSymbol,
    Hover,
    Location,
    ParameterInformation,
    SelectionRange,
    SemanticTokens,
    SemanticTokensEdit,
    SemanticTokensEdits,
    SignatureInformation,
    SignatureHelp,
    SymbolInformation,
    TextEdit,
    WorkspaceEdit,
    version: '1.85.0',
    env: {
      appName: 'vecarbon',
      language: 'zh-cn',
      uriScheme: 'vecarbon',
      shell: process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : (process.env.SHELL || '/bin/zsh'),
      clipboard: { writeText: async () => {}, readText: async () => '' },
      openExternal: async () => false,
      open: async () => false,
    },
    extensions: {
      get all() {
        return [...(registry.extensions?.values() || [])]
      },
      getExtension(id) {
        return registry.extensions?.get(id)
      },
      onDidChange: disposableCall,
    },
    commands: {
      registerCommand(command, callback) {
        registry.commands.set(command, { callback, extension: currentExtension() })
        return new Disposable(() => registry.commands.delete(command))
      },
      registerTextEditorCommand(command, callback) {
        return vscode.commands.registerCommand(command, callback)
      },
      async executeCommand(command, ...args) {
        if (command === 'vscode.open' && args[0]?.fsPath) {
          emit({ t: 'open', path: args[0].fsPath, root: registry.workspace })
          return
        }
        const record = registry.commands.get(command)
        const callback = record?.callback || record
        if (!callback) return undefined
        const previous = registry.current
        if (record?.extension) registry.current = record.extension
        try {
          return await callback(...args)
        } finally {
          registry.current = previous
        }
      },
      getCommands: async () => [...registry.commands.keys()],
    },
    window: {
      activeTextEditor: undefined,
      visibleTextEditors: [],
      terminals: [],
      state: { focused: true },
      onDidChangeActiveTextEditor: disposableCall,
      onDidChangeVisibleTextEditors: disposableCall,
      onDidChangeTextEditorSelection: disposableCall,
      onDidChangeWindowState: disposableCall,
      registerWebviewViewProvider(viewId, provider) {
        const extension = currentExtension()
        registry.webviews.set(viewId, { provider, extension, webview: null })
        return new Disposable(() => registry.webviews.delete(viewId))
      },
      registerTreeDataProvider(viewId, provider) {
        registry.trees.set(viewId, provider)
        return new Disposable(() => registry.trees.delete(viewId))
      },
      registerFileDecorationProvider(provider) {
        registry.decorations.add(provider)
        return new Disposable(() => registry.decorations.delete(provider))
      },
      registerWebviewPanelSerializer: () => disposableCall(),
      createTreeView(viewId, options) {
        if (options?.treeDataProvider) registry.trees.set(viewId, options.treeDataProvider)
        return { dispose() {}, reveal: async () => {}, onDidChangeSelection: disposableCall, onDidExpandElement: disposableCall, onDidCollapseElement: disposableCall }
      },
      createOutputChannel: outputChannel,
      createStatusBarItem: statusBarItem,
      createWebviewPanel(viewType, title) {
        const extension = currentExtension()
        const viewId = `panel:${viewType || 'view'}`
        const webview = new Webview(viewId, extension, { kind: 'panel', title: String(title || '扩展') })
        registry.webviews.set(viewId, { extension, webview })
        const panel = {
          title: String(title || '扩展'),
          visible: true,
          webview,
          reveal() {
            emit({ t: 'panel', viewId, title: panel.title })
          },
          dispose() {
            registry.webviews.delete(viewId)
            emit({ t: 'panel-close', viewId })
          },
          onDidDispose: disposableCall,
          onDidChangeViewState: disposableCall,
        }
        return panel
      },
      showInformationMessage(message) {
        emit({ t: 'message', text: String(message ?? '') })
        return Promise.resolve(undefined)
      },
      showWarningMessage(message) {
        return vscode.window.showInformationMessage(message)
      },
      showErrorMessage(message) {
        return vscode.window.showInformationMessage(message)
      },
      showTextDocument(document) {
        const uri = document?.uri || document
        const file = typeof uri?.fsPath === 'string' ? uri.fsPath : ''
        if (file) {
          emit({
            t: 'open',
            path: file,
            root: registry.workspace,
            untitled: Boolean(document?.untitled || uri?.scheme === 'untitled'),
            content: document?.untitled || uri?.scheme === 'untitled' ? String(document?.getText?.() ?? '') : undefined,
          })
        }
        const editor = { document, viewColumn: 1, selection: undefined }
        vscode.window.activeTextEditor = editor
        vscode.window.visibleTextEditors = [editor]
        return Promise.resolve(editor)
      },
      showQuickPick: async () => undefined,
      showInputBox: async () => undefined,
      showOpenDialog: async () => undefined,
      showSaveDialog: async () => undefined,
      withProgress(_options, task) {
        return task?.({ report() {} })
      },
      createTerminal: () => ({ sendText() {}, show() {}, dispose() {}, processId: Promise.resolve(0) }),
      createTextEditorDecorationType: () => ({ dispose() {} }),
      createQuickPick: () => ({
        items: [],
        onDidAccept: disposableCall,
        onDidHide: disposableCall,
        onDidChangeValue: disposableCall,
        show() {},
        hide() {},
        dispose() {},
      }),
      createInputBox: () => ({
        onDidAccept: disposableCall,
        onDidHide: disposableCall,
        show() {},
        hide() {},
        dispose() {},
      }),
      onDidCloseTerminal: disposableCall,
      setStatusBarMessage: () => disposableCall(),
    },
    workspace: {
      get name() {
        return path.basename(registry.workspace || '') || 'vecarbon'
      },
      get workspaceFolders() {
        if (!registry.workspace) return []
        return [{ uri: Uri.file(registry.workspace), name: path.basename(registry.workspace), index: 0 }]
      },
      textDocuments: [],
      workspaceFile: undefined,
      getWorkspaceFolder(uri) {
        if (!registry.workspace) return undefined
        return { uri: Uri.file(registry.workspace), name: path.basename(registry.workspace), index: 0 }
      },
      onDidSaveTextDocument: registry.saved.event,
      onDidChangeTextDocument: disposableCall,
      onDidOpenTextDocument: disposableCall,
      onDidCloseTextDocument: disposableCall,
      onDidChangeConfiguration: disposableCall,
      onDidChangeWorkspaceFolders: disposableCall,
      onWillSaveTextDocument: disposableCall,
      applyEdit: async () => true,
      getConfiguration(section) {
        const prefix = section ? `${section}.` : ''
        const full = (key) => `${prefix}${key || ''}`
        return {
          get(key, defaultValue) {
            const value = lookupConfig(full(key))
            return value === undefined ? defaultValue : value
          },
          has: (key) => lookupConfig(full(key)) !== undefined,
          update: async (key, value) => {
            configOverrides.set(full(key), value)
          },
          inspect(key) {
            const name = full(key)
            return { key: name, defaultValue: configurationDefaults().get(name), globalValue: configOverrides.get(name) }
          },
        }
      },
      createFileSystemWatcher() {
        return { onDidChange: registry.watched.event, onDidCreate: registry.watched.event, onDidDelete: registry.watched.event, dispose() {} }
      },
      async openTextDocument(uri) {
        if (uri && typeof uri === 'object' && !uri.fsPath && (typeof uri.language === 'string' || typeof uri.content === 'string')) {
          const language = String(uri.language || 'plaintext')
          const text = String(uri.content || '')
          const ext = language === 'sql' ? '.sql' : '.txt'
          const stem = language === 'sql' ? '未命名查询' : '未命名文件'
          const dir = registry.workspace || process.cwd()
          if (!registry.untitled) registry.untitled = new Set()
          let name = `${stem}${ext}`
          let n = 2
          while (fs.existsSync(path.join(dir, name)) || registry.untitled.has(name)) {
            name = `${stem}-${n}${ext}`
            n += 1
          }
          registry.untitled.add(name)
          const file = path.join(dir, name)
          const untitled = { scheme: 'untitled', fsPath: file, path: file, toString: () => file }
          return { uri: untitled, fileName: file, getText: () => text, languageId: language, lineCount: Math.max(1, text.split(/\n/).length), untitled: true }
        }
        const file = typeof uri === 'string' ? uri : String(uri?.fsPath || '')
        const text = file && fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : ''
        return { uri: Uri.file(file), fileName: file, getText: () => text, languageId: 'plaintext', lineCount: text.split(/\n/).length }
      },
      findFiles: async () => [],
      saveAll: async () => true,
      fs: {
        async stat(uri) {
          const file = uri?.fsPath
          if (!file || !fs.existsSync(file)) {
            const error = new Error('文件不存在')
            error.code = 'FileNotFound'
            throw error
          }
          const stat = fs.statSync(file)
          return { type: stat.isDirectory() ? FileType.Directory : FileType.File, ctime: stat.ctimeMs, mtime: stat.mtimeMs, size: stat.size }
        },
        async readFile(uri) {
          return fs.readFileSync(uri.fsPath)
        },
        async writeFile(uri, content) {
          fs.writeFileSync(uri.fsPath, content)
        },
        async readDirectory(uri) {
          return fs.readdirSync(uri.fsPath, { withFileTypes: true }).map((entry) => [entry.name, entry.isDirectory() ? FileType.Directory : FileType.File])
        },
      },
    },
    languages: {
      getLanguages: async () => [],
      getDiagnostics: () => [],
      match: () => 0,
      registerCallHierarchyProvider: disposableCall,
      registerCodeActionsProvider: disposableCall,
      registerCodeLensProvider: disposableCall,
      registerColorProvider: disposableCall,
      registerCompletionItemProvider: disposableCall,
      registerDeclarationProvider: disposableCall,
      registerDefinitionProvider: disposableCall,
      registerDocumentDropEditProvider: disposableCall,
      registerDocumentFormattingEditProvider: disposableCall,
      registerDocumentHighlightProvider: disposableCall,
      registerDocumentLinkProvider: disposableCall,
      registerDocumentRangeFormattingEditProvider: disposableCall,
      registerDocumentSymbolProvider: disposableCall,
      registerFoldingRangeProvider: disposableCall,
      registerHoverProvider: disposableCall,
      registerImplementationProvider: disposableCall,
      registerOnTypeFormattingEditProvider: disposableCall,
      registerReferenceProvider: disposableCall,
      registerRenameProvider: disposableCall,
      registerSelectionRangeProvider: disposableCall,
      registerSignatureHelpProvider: disposableCall,
      registerTypeDefinitionProvider: disposableCall,
      registerWorkspaceSymbolProvider: disposableCall,
      registerDocumentSemanticTokensProvider: disposableCall,
      registerDocumentRangeSemanticTokensProvider: disposableCall,
      setTextDocumentLanguage: async (document) => document,
      createDiagnosticCollection: () => ({ set() {}, delete() {}, clear() {}, dispose() {} }),
    },
    debug: { onDidStartDebugSession: disposableCall, onDidTerminateDebugSession: disposableCall, startDebugging: async () => false },
    tasks: { onDidStartTask: disposableCall, fetchTasks: async () => [], executeTask: async () => undefined },
    comments: { createCommentController: () => ({ dispose() {}, commentingRangeProvider: undefined }) },
    authentication: {
      getSession: async () => undefined,
      onDidChangeSessions: disposableCall,
      registerAuthenticationProvider: disposableCall,
    },
    scm: { createSourceControl: () => ({ dispose() {}, createResourceGroup: () => ({ resourceStates: [], dispose() {} }) }) },
    notebooks: { registerNotebookSerializer: disposableCall },
  }

  registry.Webview = Webview
  registry.webviewHtml = webviewHtml
  return vscode
}

module.exports = { createVscode, Uri, Disposable }
