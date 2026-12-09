import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { Task } from './data'
import { Icon } from './icons'
import { StoreProvider, useStore } from './store'
import { ChatDock } from './views/ChatDock'
import { EmptyEditor } from './views/EmptyEditor'
import { DockButtons } from './views/DockButtons'
import { Logo } from './views/Logo'
import { FileEditor } from './views/CodePane'
import { TerminalPane } from './views/TerminalPane'
import { Explorer } from './views/Explorer'
import { ProjectView } from './views/ProjectView'
import { Projects } from './views/Projects'
import { Settings } from './views/Settings'
import { Splash } from './views/Splash'
import { commandLabel } from './platform'
import { NewTask } from './views/NewTask'
import { StartView } from './views/StartView'
import { TaskView } from './views/TaskView'
import { ExtensionPane, ExtensionScreen } from './views/Extensions'
import { extensionsApi } from './extensions'

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

function Shell() {
  const store = useStore()
  const storeRef = useRef(store)
  storeRef.current = store
  const splash = store.route.name === 'splash'
  const start = store.route.name === 'start'
  const bare = splash || start
  const filePage = Boolean(store.editor) && (store.route.name === 'home' || store.route.name === 'projects')
  const workbench = filePage || (store.route.name === 'home' && !store.editor)
  const homeTerm = store.terminalOpen && !workbench && store.route.name === 'projects'
  const [chatWidth, setChatWidth] = useState<number | null>(null)

  useEffect(() => extensionsApi.subscribe((event) => {
    if (event.t === 'message' && event.text) storeRef.current.notify(event.text)
    if (event.t === 'open' && event.path) {
      storeRef.current.openEditor({
        root: event.root || event.path,
        path: event.path,
        untitled: Boolean(event.untitled),
        content: event.content || '',
      })
    }
  }), [])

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
        store.showTerminal()
      } else if (meta && key === 'j' && !event.altKey) {
        event.preventDefault()
        store.toggleTerminal()
      } else if (meta && event.shiftKey && key === 'l') {
        event.preventDefault()
        if (!store.chatOpen) store.toggleChat()
        store.focusComposer()
      } else if (meta && event.altKey && key === 'e') {
        event.preventDefault()
        store.toggleChatMax()
      } else if (meta && event.altKey && key === 'a') {
        event.preventDefault()
        void store.chooseDirectory()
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
        <h1><Logo /> vecarbon harness</h1>
        <div className="no-drag title-actions">
          {!bare && <DockButtons />}
          <button className="btn" type="button" onClick={() => store.openStartWindow()}>
            <Icon name="plus" size={14} /> 新窗口
          </button>
          <div className="workspace-wrap">
          <button className="workspace" type="button" onClick={() => store.setWorkspacesOpen(!store.workspacesOpen)}>
            <span className="workspace-name">{store.workspace}</span> <Icon name="chevron" size={14} />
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
        </div>
      </header>
      <div className={bare ? 'body plain' : !store.sidebar ? 'body collapsed' : store.route.name === 'settings' ? 'body rail' : 'body'}>
        {!bare && store.sidebar && <Sidebar />}
        <main className={`${workbench || store.route.name === 'task' || store.route.name === 'project' ? 'main clip' : 'main'}${homeTerm ? ' with-term' : ''}`}>
          {workbench ? (
            store.chatMax && store.chatOpen ? <ChatDock /> : (
              <div className={store.chatOpen ? `file-split${chatWidth != null ? ' sized' : ''}` : 'file-split solo'} style={chatWidth != null ? { ['--chat-width' as string]: `${Math.round(chatWidth)}px` } : undefined}>
                <div className="file-work">
                  {store.editor ? <FileEditor /> : <EmptyEditor />}
                  {store.terminalOpen && (
                    <div className="file-term">
                      <TerminalPane active cwd={store.terminalLaunch?.cwd || store.settings.workspaceDir} launch={store.terminalLaunch} onLaunchDone={store.finishTerminalLaunch} />
                    </div>
                  )}
                </div>
                {store.chatOpen && <ChatDock onResize={setChatWidth} />}
              </div>
            )
          ) : (
            <>
              {store.route.name === 'splash' && <Splash onDone={() => store.go({ name: 'home' })} />}
              {store.route.name === 'task' && <TaskView id={store.route.id} />}
              {store.route.name === 'project' && <ProjectView id={store.route.id} />}
              {store.route.name === 'projects' && <Projects />}
              {store.route.name === 'start' && <StartView />}
              {store.route.name === 'settings' && <Settings tab={store.route.tab} />}
            </>
          )}
          {homeTerm && (
            <div className="file-term">
              <TerminalPane active cwd={store.terminalLaunch?.cwd || store.settings.workspaceDir} launch={store.terminalLaunch} onLaunchDone={store.finishTerminalLaunch} />
            </div>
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
      <ExtensionScreen />
      {store.searchOpen && <Search />}
      {store.newTaskOpen && <NewTask />}
      {store.toast && <div className="toast" role="status">{store.toast}</div>}
    </div>
  )
}

function Sidebar() {
  const store = useStore()
  const settingsOpen = store.route.name === 'settings'
  const leaveSettings = (view: 'explorer' | 'tasks') => {
    store.setSideView(view)
    if (settingsOpen) store.go({ name: 'home' })
  }
  return (
    <aside className={settingsOpen ? 'sidebar rail' : 'sidebar'}>
      <nav className="activity" aria-label="侧栏">
        <button className={!settingsOpen && store.sideView === 'explorer' ? 'on' : ''} type="button" aria-label="资源管理器" onClick={() => leaveSettings('explorer')}>
          <Icon name="file" size={18} />
        </button>
        <button className={!settingsOpen && store.sideView === 'tasks' ? 'on' : ''} type="button" aria-label="任务" onClick={() => leaveSettings('tasks')}>
          <Icon name="message" size={18} />
        </button>
        <button className={store.sideView === 'extensions' ? 'on' : ''} type="button" aria-label="扩展" onClick={() => { store.setSideView('extensions'); store.go({ name: 'settings', tab: 'extensions' }) }}>
          <Icon name="plug" size={18} />
        </button>
        <button className={settingsOpen ? 'bottom on' : 'bottom'} type="button" aria-label="设置" onClick={() => store.go({ name: 'settings', tab: 'general' })}>
          <Icon name="settings" size={18} />
        </button>
      </nav>
      {!settingsOpen && (
        <div className="side-pane">
          {store.sideView === 'explorer' ? <Explorer /> : store.sideView === 'extensions' ? <ExtensionPane /> : <TaskList />}
        </div>
      )}
    </aside>
  )
}

function dayTitle(stamp: number) {
  if (!stamp) return '更早'
  const date = new Date(stamp)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000)
  if (diff <= 0) return '今天'
  if (diff === 1) return '昨天'
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function TaskList() {
  const store = useStore()
  const current = store.route.name === 'task' ? store.route.id : ''
  const groups = useMemo(() => {
    const buckets = new Map<string, { title: string; order: number; tasks: Task[] }>()
    const sorted = [...store.projectTasks].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    for (const task of sorted) {
      const title = dayTitle(task.createdAt)
      const order = title === '今天' ? 0 : title === '昨天' ? 1 : task.createdAt ? 2 : 3
      const bucket = buckets.get(title) ?? { title, order, tasks: [] }
      bucket.tasks.push(task)
      buckets.set(title, bucket)
    }
    return [...buckets.values()].sort((a, b) => a.order - b.order || b.tasks[0].createdAt - a.tasks[0].createdAt)
  }, [store.projectTasks])
  return (
    <>
      <div className="brand">
        <span className="mark"><Logo /></span>
        <span><strong>vecarbon</strong><small>HARNESS</small></span>
      </div>
      <button className="btn primary wide" type="button" onClick={() => store.setNewTaskOpen(true)}>
        <span className="left"><Icon name="plus" size={16} /> 新建任务</span>
        <kbd className="kbd">{commandLabel()} N</kbd>
      </button>
      <button className="nav-item" type="button" onClick={() => store.setSearchOpen(true)}>
        <Icon name="search" size={16} /> <span>搜索任务</span> <kbd className="kbd">{commandLabel()} K</kbd>
      </button>
      <button className={store.route.name === 'home' ? 'nav-item on' : 'nav-item'} type="button" onClick={() => store.go({ name: 'home' })}>
        <Icon name="layout" size={16} /> <span>工作台</span>
      </button>
      <button className={store.route.name === 'projects' ? 'nav-item on' : 'nav-item'} type="button" onClick={() => store.go({ name: 'projects' })}>
        <Icon name="folder" size={16} /> <span>项目</span>
      </button>
      <div className="section">最近任务 <button className="icon-btn" type="button" aria-label="新建任务" onClick={() => store.setNewTaskOpen(true)}><Icon name="plus" size={14} /></button></div>
      {groups.length === 0 && <p className="side-empty">还没有任务</p>}
      {groups.map((group) => (
        <Fragment key={group.title}>
          {(groups.length > 1 || group.title !== '今天') && <div className="section">{group.title}</div>}
          {group.tasks.map((task) => <TaskButton key={task.id} id={task.id} title={task.title} project={task.project} on={current === task.id} />)}
        </Fragment>
      ))}
      <button className={store.route.name === 'settings' ? 'nav-item settings-link on' : 'nav-item settings-link'} type="button" onClick={() => store.go({ name: 'settings', tab: 'general' })}>
        <Icon name="settings" size={16} /> <span>设置与偏好</span> <kbd className="kbd">{commandLabel()} ,</kbd>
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
    const tasks = store.projectTasks.filter((task) => !text || `${task.title} ${task.project}`.toLowerCase().includes(text))
    const projects = store.projects.filter((project) => !text || `${project.name} ${project.desc}`.toLowerCase().includes(text))
    return { tasks, projects }
  }, [query, store.projectTasks, store.projects])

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
          <button key={project.id} className="search-hit" type="button" onClick={() => { store.openProject(project.id); store.setSearchOpen(false) }}>
            {project.name}<small>{project.desc}</small>
          </button>
        ))}
        {hits.tasks.length + hits.projects.length === 0 && <p className="lede">没有匹配的任务或项目。</p>}
      </div>
    </div>
  )
}
