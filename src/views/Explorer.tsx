import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { DirEntry, GitEntry } from '../vite-env'
import { decorationKind, extensionsApi } from '../extensions'
import { indexGit, markFor, parentDir, pathKey, type GitIndex } from '../gitMarks'
import { Icon } from '../icons'
import { baseName, localFiles } from '../localFiles'
import { useStore } from '../store'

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
  const target = pane ? (source || '') : store.settings.workspaceDir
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
        setNote(pane ? '这个项目还没有本机目录。' : '')
        setError(pane ? '' : '没有读到文件')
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
        const fallback = await localFiles.appRoot()
        const second = fallback ? await localFiles.list(fallback) : null
        if (cancel) return
        if (second?.ok && second.root && second.entries) {
          setRoot(second.root)
          setEntries(second.entries)
          setNote('默认工作区还不存在，先显示当前项目')
          setLoading(false)
          return
        }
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

  return (
    <div className="explorer">
      <div className="explorer-label">{pane ? '代码结构' : '资源管理器'}</div>
      <div className="explorer-head">
        <b title={root}>{root ? baseName(root) : '项目'}</b>
        {!pane && <button className="icon-btn" type="button" aria-label="打开文件夹" onClick={() => void store.chooseDirectory()}><Icon name="folder" size={14} /></button>}
        <button className="icon-btn" type="button" aria-label="刷新" onClick={() => setTick((n) => n + 1)}><Icon name="refresh" size={14} /></button>
        {!pane && <button className="icon-btn" type="button" aria-label="新建任务" onClick={() => store.setNewTaskOpen(true)}><Icon name="plus" size={14} /></button>}
      </div>
      {note && <p className="tree-note">{note}</p>}
      {loading && <p className="tree-note">正在读取…</p>}
      {error && <p className="tree-note">{error}</p>}
      {!loading && !error && entries.length === 0 && <p className="tree-note">这个文件夹是空的。</p>}
      {root && <GitMarks.Provider value={marks}><ExtMarks.Provider value={extMarks}>
        <GitLegend entries={gitEntries} />
        <div className="tree" key={`${root}:${tick}`}>
          {withDeleted(root, entries, gitEntries).map((entry) => entry.kind === 'dir'
            ? <TreeDir key={entry.path} root={root} dir={entry.path} name={entry.name} depth={0} addExt={addExt} />
            : <FileRow key={entry.path} root={root} file={entry.path} name={entry.name} depth={0} />)}
        </div>
      </ExtMarks.Provider></GitMarks.Provider>}
    </div>
  )
}

function FileRow({ root, file, name, depth }: { root: string; file: string; name: string; depth: number }) {
  const store = useStore()
  const marks = useContext(GitMarks)
  const ext = useContext(ExtMarks).get(pathKey(file))
  const mark = markFor(marks, file) || ext
  const on = store.editor?.path === file
  const title = mark ? `${file} · ${statusText(mark)}` : file
  return (
    <button className={rowClass(on, mark)} type="button" style={{ paddingLeft: 8 + depth * 14 }} title={title} onClick={() => openFile(store, root, file, mark)}>
      <span className="twist" />
      <Icon name="file" size={14} />
      <span className="name">{name}</span>
      {mark?.label && <span className="git-mark">{mark.label}</span>}
    </button>
  )
}

function TreeDir({ root, dir, name, depth, addExt }: { root: string; dir: string; name: string; depth: number; addExt: (paths: string[]) => void }) {
  const marks = useContext(GitMarks)
  const mark = markFor(marks, dir, true)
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
      <button className={rowClass(false, mark)} type="button" style={{ paddingLeft: 8 + depth * 14 }} title={mark ? `${dir} · 里面有${statusText(mark)}` : dir} onClick={() => void toggle()}>
        <span className="twist"><Icon name={open ? 'chevron' : 'right'} size={12} /></span>
        <Icon name="folder" size={14} />
        <span className="name">{name}</span>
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

function openFile(store: { openEditor: (file: { root: string; path: string }) => void; notify: (message: string) => void }, root: string, file: string, mark?: GitEntry) {
  if (mark?.kind === 'deleted') {
    store.notify('这个文件已经从工作区删掉了')
    return
  }
  store.openEditor({ root, path: file })
}
