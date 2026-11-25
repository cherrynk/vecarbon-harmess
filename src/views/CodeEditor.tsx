import Editor from '@monaco-editor/react'
import { useEffect, useState } from 'react'
import { Icon } from '../icons'
import { baseName, localFiles, relativePath } from '../localFiles'
import { languageOf } from '../monaco'
import { useStore } from '../store'

export function CodeEditor() {
  const store = useStore()
  const file = store.editor
  const [saved, setSaved] = useState('')
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'blocked'>('loading')
  const [message, setMessage] = useState('')
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!file) return
    let cancel = false
    const load = async () => {
      setStatus('loading')
      setMessage('')
      const result = await localFiles.read(file.root, file.path)
      if (cancel) return
      if (!result.ok || result.content == null) {
        setStatus('blocked')
        setMessage(result.error || '打不开这个文件')
        return
      }
      setSaved(result.content)
      setDraft(result.content)
      setStatus('ready')
    }
    void load()
    return () => { cancel = true }
  }, [file])

  useEffect(() => {
    const sync = () => setDark(document.documentElement.dataset.theme === 'dark')
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!file || status !== 'ready') return
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!file) return null
  const dirty = status === 'ready' && draft !== saved
  const rel = relativePath(file.root, file.path)
  const name = baseName(file.path)

  const save = async () => {
    if (!dirty || saving) return
    setSaving(true)
    const result = await localFiles.write(file.root, file.path, draft)
    setSaving(false)
    if (!result.ok) {
      store.notify(result.error || '没有保存')
      return
    }
    setSaved(draft)
    store.notify('已保存')
  }

  return (
    <section className="editor">
      <header className="editor-bar">
        {dirty && <i className="dirty" />}
        <b>{name}</b>
        <span className="rel">{rel !== name ? rel : ''}</span>
        <button className="btn" type="button" disabled={!dirty || saving} onClick={() => void save()}>{saving ? '正在保存…' : '保存'}</button>
        <button className="icon-btn" type="button" aria-label="关闭文件" onClick={() => store.closeEditor()}><Icon name="x" size={14} /></button>
      </header>
      {status === 'loading' && <p className="tree-note">正在打开…</p>}
      {status === 'blocked' && <p className="tree-note">{message}</p>}
      {status === 'ready' && (
        <div className="editor-host">
          <Editor
            path={file.path}
            language={languageOf(file.path)}
            theme={dark ? 'vs-dark' : 'vs'}
            value={draft}
            onChange={(value) => setDraft(value ?? '')}
            options={{
              fontSize: 13,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: 'off',
              tabSize: 2,
              automaticLayout: true,
              padding: { top: 12, bottom: 12 },
              renderLineHighlight: 'all',
              overviewRulerLanes: 0,
              hideCursorInOverviewRuler: true,
              scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
            }}
          />
        </div>
      )}
    </section>
  )
}
