import { createContext, useCallback, useContext, useEffect, useMemo, useState, type MouseEvent } from 'react'
import type { DirEntry, GitEntry } from '../vite-env'
import { decorationKind, extensionsApi } from '../extensions'
import { indexGit, markFor, parentDir, pathKey, type GitIndex } from '../gitMarks'
import { Icon } from '../icons'
import { baseName, localFiles, projectRelative } from '../localFiles'
import { useStore } from '../store'

type Clip = { root: string; path: string; name: string; kind: 'file' | 'dir'; mode: 'copy' | 'cut' }
type MenuTarget = { x: number; y: number; root: string; path: string; name: string; kind: 'file' | 'dir' }
type TreeApi = {
  openMenu: (event: MouseEvent, item: Omit<MenuTarget, 'x' | 'y'>) => void
  renaming: string
  commitRename: (path: string, name: string) => void
  cancelRename: () => void
}

const TreeApiCtx = createContext<TreeApi | null>(null)

const GitMarks = createContext<GitIndex>({ files: new Map(), dirs: new Map() })
const ExtMarks = createContext<Map<string, GitEntry>>(new Map())

export function Explorer({ source, pane = false }: { source?: string; pane?: boolean }) {
  const store = useStore()
  const [root, setRoot] = useState('')
  const [entries, setEntries] = useState<DirEntry[]>([])
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const [gitEntries, setGitEntries] = useState<GitEntry[]>([])
  const [extMarks, setExtMarks] = useState<Map<string, GitEntry>>(new Map())
  const [menu, setMenu] = useState<MenuTarget | null>(null)
  const [clip, setClip] = useState<Clip | null>(null)
  const [renaming, setRenaming] = useState('')
  const target = pane ? (source || '') : (store.workspaceReady ? store.settings.workspaceDir : '')
  const marks = useMemo(() => indexGit(gitEntries), [gitEntries])
  const addExt = useCallback((paths: string[]) => {
    void extensionsApi.decorations(paths).then((items) => {
      setExtMarks((current) => {
        const next = new Map(current)
        for (const item of items) {
          const kind = decorationKind(item)
          if (!kind) continue
          next.set(pathKey(item.path), { path: item.path, kind, label: item.badge || '', directory: false })
        }
        return next
      })
    })
  }, [])

  useEffect(() => {
    let cancel = false
    const load = async () => {
      setLoading(true)
      setError('')
      if (!target) {
        if (cancel) return
        setRoot('')
        setEntries([])
        setNote(pane ? '这个项目还没有本机目录。' : store.workspaceReady ? '' : '正在打开最近的项目')
        setError(pane || !store.workspaceReady ? '' : '没有读到文件')
        setLoading(false)
        return
      }
      const first = await localFiles.list(target)
      if (cancel) return
      if (first.ok && first.root && first.entries) {
        setRoot(first.root)
        setEntries(first.entries)
        setNote(first.clipped ? '只显示了前一部分' : '')
        setLoading(false)
        return
      }
      if (first.missing && !pane) {
        if (cancel) return
        setRoot('')
        setEntries([])
        setNote('默认工作区还不存在。在对话里说明要搭建的项目，会先把这个目录建出来。')
        setLoading(false)
        return
      }
      setRoot('')
      setEntries([])
      setNote('')
      setError(first.missing ? '这个目录还不在本机上。' : (first.error || '没有读到文件'))
      setLoading(false)
    }
    void load()
    return () => { cancel = true }
  }, [target, tick, pane])

  useEffect(() => {
    if (!root) return undefined
    let cancel = false
    const load = async () => {
      const result = await localFiles.gitChanges(root)
      if (cancel || !result.ok || !result.entries) return
      setGitEntries(result.entries)
    }
    void load()
    const timer = window.setInterval(() => void load(), 4000)
    return () => {
      cancel = true
      window.clearInterval(timer)
    }
  }, [root, tick, store.editorTick])

  useEffect(() => {
    if (!root) return
    void extensionsApi.sync(root)
  }, [root])

  useEffect(() => {
    if (!entries.length) return
    addExt(entries.map((entry) => entry.path))
  }, [entries, addExt])

  const refresh = useCallback(() => setTick((n) => n + 1), [])
  const openMenu = useCallback((event: MouseEvent, item: Omit<MenuTarget, 'x' | 'y'>) => {
    event.preventDefault()
    event.stopPropagation()
    setMenu({ ...item, x: event.clientX, y: event.clientY })
  }, [])
  const commitRename = useCallback((file: string, name: string) => {
    setRenaming('')
    const next = name.trim()
    if (!next || next === baseName(file)) return
    void localFiles.act({ op: 'rename', root, target: file, name: next }).then((result) => {
      if (!result.ok || !result.path) {
        store.notify(result.error || '没有重命名')
        return
      }
      if (store.editor && pathKey(store.editor.path) === pathKey(file)) store.openEditor({ root, path: result.path })
      store.notify('已重命名')
      refresh()
    })
  }, [refresh, root, store])
  const treeApi = useMemo<TreeApi>(() => ({
    openMenu,
    renaming,
    commitRename,
    cancelRename: () => setRenaming(''),
  }), [commitRename, openMenu, renaming])

  return (
    <div className="explorer">
      <div className="explorer-label">{pane ? '代码结构' : '资源管理器'}</div>
      <div className="explorer-head">
        <b
          title={root}
          onContextMenu={(event) => root && openMenu(event, { root, path: root, name: baseName(root), kind: 'dir' })}
        >{root ? baseName(root) : '项目'}</b>
        {!pane && <button className="icon-btn" type="button" aria-label="打开文件夹" onClick={() => void store.chooseDirectory()}><Icon name="folder" size={14} /></button>}
        <button className="icon-btn" type="button" aria-label="刷新" onClick={() => setTick((n) => n + 1)}><Icon name="refresh" size={14} /></button>
        {!pane && <button className="icon-btn" type="button" aria-label="新建任务" onClick={() => store.setNewTaskOpen(true)}><Icon name="plus" size={14} /></button>}
      </div>
      {note && <p className="tree-note">{note}</p>}
      {loading && <p className="tree-note">正在读取…</p>}
      {error && <p className="tree-note">{error}</p>}
      {!loading && !error && entries.length === 0 && <p className="tree-note">这个文件夹是空的。</p>}
      {root && <GitMarks.Provider value={marks}><ExtMarks.Provider value={extMarks}><TreeApiCtx.Provider value={treeApi}>
        <GitLegend entries={gitEntries} />
        <div className="tree" key={`${root}:${tick}`}>
          {withDeleted(root, entries, gitEntries).map((entry) => entry.kind === 'dir'
            ? <TreeDir key={entry.path} root={root} dir={entry.path} name={entry.name} depth={0} addExt={addExt} />
            : <FileRow key={entry.path} root={root} file={entry.path} name={entry.name} depth={0} />)}
        </div>
        {menu && (
          <FileMenu
            menu={menu}
            clip={clip}
            onClose={() => setMenu(null)}
            onOpen={() => openFile(store, root, menu.path)}
            onReveal={() => runFile(store, root, menu, 'reveal')}
            onOpenSystem={(browser) => runFile(store, root, menu, 'open', { browser })}
            onTerminal={() => {
              const cwd = menu.kind === 'dir' ? menu.path : parentDir(menu.path)
              if (cwd) store.openTerminalAt(cwd)
            }}
            onChat={() => {
              const rel = projectRelative(root, menu.path)
              store.setComposer(store.composer ? `${store.composer} ${rel}` : rel)
              store.focusComposer()
            }}
            onClip={(mode) => {
              setClip({ root, path: menu.path, name: menu.name, kind: menu.kind, mode })
              store.notify(mode === 'cut' ? '已剪切' : '已复制')
            }}
            onPaste={() => {
              if (!clip) return
              const dir = menu.kind === 'dir' ? menu.path : parentDir(menu.path)
              void localFiles.act({ op: 'transfer', root, target: clip.path, dir, mode: clip.mode === 'cut' ? 'move' : 'copy' }).then((result) => {
                if (!result.ok) {
                  store.notify(result.error || '没有粘贴')
                  return
                }
                if (clip.mode === 'cut') {
                  if (store.editor && pathKey(store.editor.path) === pathKey(clip.path) && result.path) store.openEditor({ root, path: result.path })
                  setClip(null)
                }
                store.notify('已粘贴')
                refresh()
              })
            }}
            onCopyPath={(relative) => {
              const text = relative ? projectRelative(root, menu.path) : menu.path
              void window.vecarbon?.clipboardWrite(text)
              store.notify(relative ? '已复制相对路径' : '已复制路径')
            }}
            onRename={() => setRenaming(menu.path)}
            onDelete={() => {
              const label = menu.kind === 'dir' ? `删除文件夹 ${menu.name}？` : `删除 ${menu.name}？`
              if (!window.confirm(label)) return
              void localFiles.act({ op: 'remove', root, target: menu.path }).then((result) => {
                if (!result.ok) {
                  store.notify(result.error || '没有删除')
                  return
                }
                if (store.editor && (pathKey(store.editor.path) === pathKey(menu.path) || pathKey(store.editor.path).startsWith(`${pathKey(menu.path)}/`))) store.closeEditor()
                store.notify('已删除')
                refresh()
              })
            }}
          />
        )}
      </TreeApiCtx.Provider></ExtMarks.Provider></GitMarks.Provider>}
    </div>
  )
}

function FileRow({ root, file, name, depth }: { root: string; file: string; name: string; depth: number }) {
  const store = useStore()
  const marks = useContext(GitMarks)
  const tree = useContext(TreeApiCtx)
  const ext = useContext(ExtMarks).get(pathKey(file))
  const mark = markFor(marks, file) || ext
  const on = store.editor?.path === file
  const title = mark ? `${file} · ${statusText(mark)}` : file
  const editing = tree?.renaming === file
  return (
    <button
      className={rowClass(on, mark)}
      type="button"
      style={{ paddingLeft: 8 + depth * 14 }}
      title={title}
      onClick={() => { if (!editing) openFile(store, root, file, mark) }}
      onContextMenu={(event) => tree?.openMenu(event, { root, path: file, name, kind: 'file' })}
    >
      <span className="twist" />
      <Icon name="file" size={14} />
      {editing
        ? <RenameField name={name} onCommit={(value) => tree?.commitRename(file, value)} onCancel={() => tree?.cancelRename()} />
        : <span className="name">{name}</span>}
      {mark?.label && <span className="git-mark">{mark.label}</span>}
    </button>
  )
}

function TreeDir({ root, dir, name, depth, addExt }: { root: string; dir: string; name: string; depth: number; addExt: (paths: string[]) => void }) {
  const marks = useContext(GitMarks)
  const tree = useContext(TreeApiCtx)
  const mark = markFor(marks, dir, true)
  const editing = tree?.renaming === dir
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<DirEntry[] | null>(null)
  const [error, setError] = useState('')

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || entries) return
    const result = await localFiles.list(root, dir)
    if (!result.ok || !result.entries) {
      setError(result.error || '打不开')
      return
    }
    setEntries(result.entries)
    addExt(result.entries.map((entry) => entry.path))
  }

  return (
    <div>
      <button
        className={rowClass(false, mark)}
        type="button"
        style={{ paddingLeft: 8 + depth * 14 }}
        title={mark ? `${dir} · 里面有${statusText(mark)}` : dir}
        onClick={() => { if (!editing) void toggle() }}
        onContextMenu={(event) => tree?.openMenu(event, { root, path: dir, name, kind: 'dir' })}
      >
        <span className="twist"><Icon name={open ? 'chevron' : 'right'} size={12} /></span>
        <Icon name="folder" size={14} />
        {editing
          ? <RenameField name={name} onCommit={(value) => tree?.commitRename(dir, value)} onCancel={() => tree?.cancelRename()} />
          : <span className="name">{name}</span>}
      </button>
      {open && error && <p className="tree-note" style={{ paddingLeft: 28 + depth * 14 }}>{error}</p>}
      {open && entries && withDeleted(dir, entries, [...marks.files.values()]).map((entry) => entry.kind === 'dir'
        ? <TreeDir key={entry.path} root={root} dir={entry.path} name={entry.name} depth={depth + 1} addExt={addExt} />
        : <FileRow key={entry.path} root={root} file={entry.path} name={entry.name} depth={depth + 1} />)}
    </div>
  )
}

function GitLegend({ entries }: { entries: GitEntry[] }) {
  const added = entries.filter((entry) => entry.kind === 'added').length
  const modified = entries.filter((entry) => entry.kind === 'modified').length
  const deleted = entries.filter((entry) => entry.kind === 'deleted').length
  const conflict = entries.filter((entry) => entry.kind === 'conflict').length
  if (!added && !modified && !deleted && !conflict) return null
  return (
    <p className="git-legend">
      {added > 0 && <span className="git-added">新增 {added}</span>}
      {modified > 0 && <span className="git-modified">修改 {modified}</span>}
      {deleted > 0 && <span className="git-deleted">删除 {deleted}</span>}
      {conflict > 0 && <span className="git-conflict">冲突 {conflict}</span>}
    </p>
  )
}

function withDeleted(dir: string, entries: DirEntry[], changes: GitEntry[]) {
  const seen = new Set(entries.map((entry) => pathKey(entry.path)))
  const extra = changes
    .filter((change) => !change.directory && change.kind === 'deleted' && pathKey(parentDir(change.path)) === pathKey(dir) && !seen.has(pathKey(change.path)))
    .map((change) => ({ name: baseName(change.path), path: change.path, kind: 'file' as const }))
  return [...entries, ...extra].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'zh') : a.kind === 'dir' ? -1 : 1))
}

function rowClass(on: boolean, mark?: GitEntry) {
  return ['tree-row', on ? 'on' : '', mark ? `git-${mark.kind}` : ''].filter(Boolean).join(' ')
}

function statusText(mark: GitEntry) {
  if (mark.kind === 'added') return '新增'
  if (mark.kind === 'deleted') return '已删除'
  if (mark.kind === 'conflict') return '有冲突'
  return '已修改'
}

function RenameField({ name, onCommit, onCancel }: { name: string; onCommit: (value: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(name)
  const [done, setDone] = useState(false)
  const finish = (next: string) => {
    if (done) return
    setDone(true)
    onCommit(next)
  }
  return (
    <input
      className="tree-rename"
      value={value}
      autoFocus
      aria-label="重命名"
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(value)
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          if (!done) {
            setDone(true)
            onCancel()
          }
        }
      }}
    />
  )
}

function FileMenu({
  menu, clip, onClose, onOpen, onReveal, onOpenSystem, onTerminal, onChat, onClip, onPaste, onCopyPath, onRename, onDelete,
}: {
  menu: MenuTarget
  clip: Clip | null
  onClose: () => void
  onOpen: () => void
  onReveal: () => void
  onOpenSystem: (browser: boolean) => void
  onTerminal: () => void
  onChat: () => void
  onClip: (mode: 'copy' | 'cut') => void
  onPaste: () => void
  onCopyPath: (relative: boolean) => void
  onRename: () => void
  onDelete: () => void
}) {
  useEffect(() => {
    const close = () => onClose()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', close)
    }
  }, [onClose])
  const rootItem = pathKey(menu.path) === pathKey(menu.root)
  const html = menu.kind === 'file' && /\.html?$/i.test(menu.name)
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - 228))
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - 420))
  const run = (action: () => void) => {
    onClose()
    action()
  }
  return (
    <div className="tree-menu" style={{ left, top }} onMouseDown={(event) => event.stopPropagation()}>
      {menu.kind === 'file' && <button type="button" onClick={() => run(onOpen)}>打开</button>}
      {menu.kind === 'file' && <button type="button" onClick={() => run(() => onOpenSystem(false))}>用系统程序打开</button>}
      {html && <button type="button" onClick={() => run(() => onOpenSystem(true))}>在浏览器中打开</button>}
      <button type="button" onClick={() => run(onReveal)}>在文件资源管理器中显示</button>
      <button type="button" onClick={() => run(onTerminal)}>在集成终端中打开</button>
      <hr />
      <button type="button" onClick={() => run(onChat)}>添加到对话</button>
      <hr />
      {!rootItem && <button type="button" onClick={() => run(() => onClip('cut'))}>剪切</button>}
      {!rootItem && <button type="button" onClick={() => run(() => onClip('copy'))}>复制</button>}
      {clip && <button type="button" onClick={() => run(onPaste)}>粘贴</button>}
      <button type="button" onClick={() => run(() => onCopyPath(false))}>复制路径</button>
      <button type="button" onClick={() => run(() => onCopyPath(true))}>复制相对路径</button>
      {!rootItem && <hr />}
      {!rootItem && <button type="button" onClick={() => run(onRename)}>重命名</button>}
      {!rootItem && <button type="button" className="danger" onClick={() => run(onDelete)}>删除</button>}
    </div>
  )
}

function runFile(
  store: { notify: (message: string) => void },
  root: string,
  menu: MenuTarget,
  op: 'reveal' | 'open',
  extra?: { browser?: boolean },
) {
  void localFiles.act({ op, root, target: menu.path, browser: extra?.browser }).then((result) => {
    if (!result.ok) store.notify(result.error || '没有完成')
  })
}

function openFile(store: { openEditor: (file: { root: string; path: string }) => void; notify: (message: string) => void }, root: string, file: string, mark?: GitEntry) {
  if (mark?.kind === 'deleted') {
    store.notify('这个文件已经从工作区删掉了')
    return
  }
  store.openEditor({ root, path: file })
}
