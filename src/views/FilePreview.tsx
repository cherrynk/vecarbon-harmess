import { useEffect, useState } from 'react'
import { useDraft } from '../editorDraft'
import { localFiles } from '../localFiles'
import { useStore } from '../store'

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function inline(value: string) {
  return value
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
}

export function renderMarkdown(source: string) {
  const lines = escapeHtml(source).split('\n')
  const out: string[] = []
  let code = false
  let list: string[] | null = null
  const flush = () => {
    if (!list) return
    out.push(`<ul>${list.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`)
    list = null
  }
  for (const line of lines) {
    if (line.startsWith('```')) {
      flush()
      out.push(code ? '</code></pre>' : '<pre><code>')
      code = !code
      continue
    }
    if (code) {
      out.push(`${line}\n`)
      continue
    }
    const heading = /^(#{1,3}) (.+)$/.exec(line)
    if (heading) {
      flush()
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`)
      continue
    }
    if (/^[-*] /.test(line)) {
      list = list ?? []
      list.push(line.slice(2))
      continue
    }
    flush()
    if (line.trim()) out.push(`<p>${inline(line)}</p>`)
  }
  flush()
  if (code) out.push('</code></pre>')
  return out.join('')
}

function kindOf(file: string) {
  const ext = file.split('.').pop()?.toLowerCase() || ''
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (ext === 'html' || ext === 'htm' || ext === 'svg') return 'frame'
  return 'text'
}

export function AppPreview({ url, title }: { url: string; title: string }) {
  return (
    <div className="file-preview frame app-preview">
      <div className="app-preview-bar">
        <span>{title}</span>
        <span className="app-preview-url" title={url}>{url}</span>
      </div>
      <iframe title={title} src={url} />
    </div>
  )
}

export function FilePreview() {
  const file = useStore().editor
  const live = useDraft()
  const [disk, setDisk] = useState<{ content?: string; image?: string; error?: string } | null>(null)

  useEffect(() => {
    if (!file) return
    let cancel = false
    setDisk(null)
    void localFiles.read(file.root, file.path).then((result) => {
      if (cancel) return
      setDisk(result.ok ? { content: result.content, image: result.image, error: result.error } : { error: result.error || '没有读到这个文件' })
    })
    return () => { cancel = true }
  }, [file])

  if (!file) return <div className="empty-pane">先点开一个文件，这里会显示预览。</div>
  if (disk?.image) {
    return <div className="file-preview"><img src={disk.image} alt={file.path} /></div>
  }
  const content = live?.path === file.path ? live.content : disk?.content
  if (content == null) return <p className="tree-note">{disk?.error || '正在读取…'}</p>
  const kind = kindOf(file.path)
  if (kind === 'markdown') {
    return <div className="file-preview md" dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
  }
  if (kind === 'frame') {
    return (
      <div className="file-preview frame">
        <iframe title={file.path} sandbox="" srcDoc={content} />
      </div>
    )
  }
  return <pre className="file-preview src">{content}</pre>
}
