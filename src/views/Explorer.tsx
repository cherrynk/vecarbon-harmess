import { useEffect, useState } from 'react'
import type { DirEntry } from '../vite-env'
import { Icon } from '../icons'
import { baseName, localFiles } from '../localFiles'
import { useStore } from '../store'

export function Explorer() {
  const store = useStore()
  const [root, setRoot] = useState('')
  const [entries, setEntries] = useState<DirEntry[]>([])
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancel = false
    const load = async () => {
      setLoading(true)
      setError('')
      const first = await localFiles.list(store.settings.workspaceDir)
      if (cancel) return
      if (first.ok && first.root && first.entries) {
        setRoot(first.root)
        setEntries(first.entries)
        setNote(first.clipped ? '只显示了前一部分' : '')
        setLoading(false)
        return
      }
      if (first.missing) {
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
      setError(first.error || '没有读到文件')
      setLoading(false)
    }
    void load()
    return () => { cancel = true }
  }, [store.settings.workspaceDir, tick])

  return (
    <div className="explorer">
      <div className="explorer-label">资源管理器</div>
      <div className="explorer-head">
        <b title={root}>{root ? baseName(root) : '项目'}</b>
        <button className="icon-btn" type="button" aria-label="打开文件夹" onClick={() => void store.chooseDirectory()}><Icon name="folder" size={14} /></button>
        <button className="icon-btn" type="button" aria-label="刷新" onClick={() => setTick((n) => n + 1)}><Icon name="refresh" size={14} /></button>
        <button className="icon-btn" type="button" aria-label="新建任务" onClick={() => store.setNewTaskOpen(true)}><Icon name="plus" size={14} /></button>
      </div>
      {note && <p className="tree-note">{note}</p>}
      {loading && <p className="tree-note">正在读取…</p>}
      {error && <p className="tree-note">{error}</p>}
      {!loading && !error && entries.length === 0 && <p className="tree-note">这个文件夹是空的。</p>}
      {root && <div className="tree" key={`${root}:${tick}`}>
        {entries.map((entry) => entry.kind === 'dir'
          ? <TreeDir key={entry.path} root={root} dir={entry.path} name={entry.name} depth={0} />
          : <FileRow key={entry.path} root={root} file={entry.path} name={entry.name} depth={0} />)}
      </div>}
    </div>
  )
}

function FileRow({ root, file, name, depth }: { root: string; file: string; name: string; depth: number }) {
  const store = useStore()
  const on = store.editor?.path === file
  return (
    <button className={on ? 'tree-row on' : 'tree-row'} type="button" style={{ paddingLeft: 8 + depth * 14 }} title={file} onClick={() => store.openEditor({ root, path: file })}>
      <span className="twist" />
      <Icon name="file" size={14} />
      <span>{name}</span>
    </button>
  )
}

function TreeDir({ root, dir, name, depth }: { root: string; dir: string; name: string; depth: number }) {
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
  }

  return (
    <div>
      <button className="tree-row" type="button" style={{ paddingLeft: 8 + depth * 14 }} onClick={() => void toggle()}>
        <span className="twist"><Icon name={open ? 'chevron' : 'right'} size={12} /></span>
        <Icon name="folder" size={14} />
        <span>{name}</span>
      </button>
      {open && error && <p className="tree-note" style={{ paddingLeft: 28 + depth * 14 }}>{error}</p>}
      {open && entries && entries.map((entry) => entry.kind === 'dir'
        ? <TreeDir key={entry.path} root={root} dir={entry.path} name={entry.name} depth={depth + 1} />
        : <FileRow key={entry.path} root={root} file={entry.path} name={entry.name} depth={depth + 1} />)}
    </div>
  )
}
