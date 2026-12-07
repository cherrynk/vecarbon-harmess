import { Component, lazy, Suspense, type ReactNode } from 'react'
import { useStore } from '../store'

const CodeEditor = lazy(() => import('./CodeEditor').then((mod) => ({ default: mod.CodeEditor })))

export function FileEditor() {
  const path = useStore().editor?.path
  return (
    <EditorBoundary key={path}>
      <Suspense fallback={<p className="tree-note">正在打开编辑器…</p>}>
        <CodeEditor />
      </Suspense>
    </EditorBoundary>
  )
}

export function CodePane() {
  const store = useStore()
  return (
    <div className="code-pane">
      <div className="code-edit">
        {store.editor ? <FileEditor /> : <div className="empty-pane">在左侧资源管理器里点一个文件，就可以在这里修改，或切换到预览。</div>}
      </div>
    </div>
  )
}

class EditorBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : '编辑器没有打开。' }
  }

  render() {
    if (this.state.error) return <div className="empty-pane">编辑器没有打开。</div>
    return this.props.children
  }
}
