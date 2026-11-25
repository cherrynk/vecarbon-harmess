import { Component, lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { StoreProvider, useStore } from './store'
import { Explorer } from './views/Explorer'
import { Home } from './views/Home'
import { Projects } from './views/Projects'
import { Settings } from './views/Settings'
import { Splash } from './views/Splash'
import { NewTask } from './views/NewTask'
import { TaskView } from './views/TaskView'

const CodeEditor = lazy(() => import('./views/CodeEditor').then((mod) => ({ default: mod.CodeEditor })))

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

function Shell() {
  const store = useStore()
  const splash = store.route.name === 'splash'

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      if (meta && key === 'k') {
        event.preventDefault()
        store.setSearchOpen(true)
      } else if (meta && key === 'b') {
        event.preventDefault()
        store.toggleSidebar()
      } else if (meta && event.key === ',') {
        event.preventDefault()
        store.go({ name: 'settings', tab: 'general' })
      } else if (meta && event.shiftKey && key === 'n') {
        event.preventDefault()
        store.setComposer('')
        store.go({ name: 'home' })
        store.focusComposer()
      } else if (meta && key === 'n') {
        event.preventDefault()
        store.setNewTaskOpen(true)
      } else if (meta && key === 'p') {
        event.preventDefault()
        store.setSearchOpen(true)
      } else if (meta && event.key === '1') {
        store.setPreviewTab('preview')
      } else if (meta && event.key === '2') {
        store.setPreviewTab('files')
      } else if (meta && event.key === '3') {
        store.setPreviewTab('terminal')
      } else if (event.key === 'Escape') {
        store.setSearchOpen(false)
        store.setWorkspacesOpen(false)
        store.setNewTaskOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store])

  return (
    <div className="app">
      <header className="titlebar">
        <span className="lights" aria-hidden><i /><i /><i /></span>
        <h1>vecarbon harness</h1>
        <div className="no-drag" style={{ position: 'relative' }}>
          <button className="workspace" type="button" onClick={() => store.setWorkspacesOpen(!store.workspacesOpen)}>
            {store.workspace} <Icon name="chevron" size={14} />
          </button>
          {store.workspacesOpen && (
            <div className="menu">
              {['个人工作区', '演示工作区'].map((name) => (
                <button key={name} className={store.workspace === name ? 'on' : ''} type="button" onClick={() => { store.setWorkspace(name); store.setWorkspacesOpen(false) }}>
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>
      <div className={splash ? 'body plain' : store.sidebar ? 'body' : 'body collapsed'}>
        {!splash && store.sidebar && <Sidebar />}
        <main className={store.editor ? 'main clip' : 'main'}>
          {store.editor ? (
            <EditorBoundary key={store.editor.path}>
              <Suspense fallback={<p className="tree-note">正在打开编辑器…</p>}>
                <CodeEditor />
              </Suspense>
            </EditorBoundary>
          ) : (
            <>
              {store.route.name === 'splash' && <Splash onDone={() => store.go({ name: 'home' })} />}
              {store.route.name === 'home' && <Home />}
              {store.route.name === 'task' && <TaskView id={store.route.id} />}
              {store.route.name === 'projects' && <Projects />}
              {store.route.name === 'settings' && <Settings tab={store.route.tab} />}
            </>
          )}
        </main>
      </div>
      <footer className="status">
        {splash
          ? <span>正在初始化本地环境</span>
          : <span><i className="dot" />所有服务正常</span>}
        {!splash && <span>main</span>}
        {!splash && <span>本地沙箱</span>}
        <span className="grow"><span>UTF-8</span><span>v0.1.8</span></span>
      </footer>
      {store.searchOpen && <Search />}
      {store.newTaskOpen && <NewTask />}
      {store.toast && <div className="toast" role="status">{store.toast}</div>}
    </div>
  )
}

class EditorBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(error: Error) {
    return { error: error.message || '编辑器没有打开' }
  }
  render() {
    if (this.state.error) return <p className="tree-note">编辑器没有打开。</p>
    return this.props.children
  }
}

function Sidebar() {
  const store = useStore()
  return (
    <aside className="sidebar">
      <nav className="activity" aria-label="侧栏">
        <button className={store.sideView === 'explorer' ? 'on' : ''} type="button" aria-label="资源管理器" onClick={() => store.setSideView('explorer')}>
          <Icon name="file" size={18} />
        </button>
        <button className={store.sideView === 'tasks' ? 'on' : ''} type="button" aria-label="任务" onClick={() => store.setSideView('tasks')}>
          <Icon name="message" size={18} />
        </button>
        <button className={store.route.name === 'settings' ? 'bottom on' : 'bottom'} type="button" aria-label="设置" onClick={() => store.go({ name: 'settings', tab: 'general' })}>
          <Icon name="settings" size={18} />
        </button>
      </nav>
      <div className="side-pane">
        {store.sideView === 'explorer' ? <Explorer /> : <TaskList />}
      </div>
    </aside>
  )
}

function TaskList() {
  const store = useStore()
  const today = store.tasks.filter((task) => task.group === 'today')
  const yesterday = store.tasks.filter((task) => task.group === 'yesterday')
  const current = store.route.name === 'task' ? store.route.id : ''
  return (
    <>
      <div className="brand">
        <span className="mark"><Icon name="bolt" size={18} /></span>
        <span><strong>vecarbon</strong><small>HARNESS</small></span>
      </div>
      <button className="btn primary wide" type="button" onClick={() => store.setNewTaskOpen(true)}>
        <span className="left"><Icon name="plus" size={16} /> 新建任务</span>
        <kbd className="kbd">⌘ N</kbd>
      </button>
      <button className="nav-item" type="button" onClick={() => store.setSearchOpen(true)}>
        <Icon name="search" size={16} /> <span>搜索任务</span> <kbd className="kbd">⌘ K</kbd>
      </button>
      <button className={store.route.name === 'home' ? 'nav-item on' : 'nav-item'} type="button" onClick={() => store.go({ name: 'home' })}>
        <Icon name="layout" size={16} /> <span>工作台</span>
      </button>
      <button className={store.route.name === 'projects' ? 'nav-item on' : 'nav-item'} type="button" onClick={() => store.go({ name: 'projects' })}>
        <Icon name="folder" size={16} /> <span>项目</span>
      </button>
      <div className="section">最近任务 <button className="icon-btn" type="button" aria-label="新建任务" onClick={() => store.setNewTaskOpen(true)}><Icon name="plus" size={14} /></button></div>
      {today.map((task) => <TaskButton key={task.id} id={task.id} title={task.title} project={task.project} on={current === task.id} />)}
      <div className="section">昨天</div>
      {yesterday.map((task) => <TaskButton key={task.id} id={task.id} title={task.title} project={task.project} on={current === task.id} />)}
      <div className="trust">
        <Icon name="check" size={16} />
        <div><b>本地优先，安全可控</b><p>文件与执行环境保留在本机</p></div>
      </div>
      <button className={store.route.name === 'settings' ? 'nav-item settings-link on' : 'nav-item settings-link'} type="button" onClick={() => store.go({ name: 'settings', tab: 'general' })}>
        <Icon name="settings" size={16} /> <span>设置与偏好</span> <kbd className="kbd">⌘ ,</kbd>
      </button>
    </>
  )
}

function TaskButton({ id, title, project, on }: { id: string; title: string; project: string; on: boolean }) {
  const store = useStore()
  return (
    <button className={on ? 'task-row on' : 'task-row'} type="button" onClick={() => store.go({ name: 'task', id })}>
      <Icon name="message" size={15} />
      <span><b>{title}</b><small>{project}</small></span>
    </button>
  )
}

function Search() {
  const store = useStore()
  const [query, setQuery] = useState('')
  const hits = useMemo(() => {
    const text = query.trim().toLowerCase()
    const tasks = store.tasks.filter((task) => !text || `${task.title} ${task.project}`.toLowerCase().includes(text))
    const projects = store.projects.filter((project) => !text || `${project.name} ${project.desc}`.toLowerCase().includes(text))
    return { tasks, projects }
  }, [query, store.tasks, store.projects])

  return (
    <div className="modal-back" onMouseDown={() => store.setSearchOpen(false)}>
      <div className="modal search-modal" role="dialog" aria-label="搜索任务" onMouseDown={(event) => event.stopPropagation()}>
        <label className="searchline">
          <Icon name="search" size={16} />
          <input autoFocus value={query} placeholder="搜索任务、项目或路径" onChange={(event) => setQuery(event.target.value)} />
        </label>
        {hits.tasks.map((task) => (
          <button key={task.id} className="search-hit" type="button" onClick={() => { store.go({ name: 'task', id: task.id }); store.setSearchOpen(false) }}>
            {task.title}<small>{task.project}</small>
          </button>
        ))}
        {hits.projects.map((project) => (
          <button key={project.id} className="search-hit" type="button" onClick={() => { store.go({ name: 'projects' }); store.setSearchOpen(false) }}>
            {project.name}<small>{project.desc}</small>
          </button>
        ))}
        {hits.tasks.length + hits.projects.length === 0 && <p className="lede">没有匹配的任务或项目。</p>}
      </div>
    </div>
  )
}
