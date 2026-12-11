import { useEffect, useRef, useState } from 'react'
import { modePlaceholder, workModes } from '../data'
import { tellHost } from '../host'
import { Icon } from '../icons'
import { Logo } from './Logo'
import { StoreProvider, useStore } from '../store'
import { ModePicker } from './ModePicker'
import { UserBubble } from './UserBubble'
import { SkillField } from './SkillField'

export function EmbedApp() {
  return (
    <StoreProvider>
      <EmbedShell />
    </StoreProvider>
  )
}

function EmbedShell() {
  const store = useStore()
  const storeRef = useRef(store)
  const posted = useRef('')
  const [opened, setOpened] = useState('')
  storeRef.current = store

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; name?: string; path?: string } | null
      if (!data) return
      if (data.type === 'workspace' && data.name) storeRef.current.setWorkspace(data.name)
      if (data.type === 'opened' && data.path) setOpened(data.path)
    }
    window.addEventListener('message', onMessage)
    tellHost({ type: 'ready' })
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    const route = store.route
    if (route.name !== 'task') return
    if (posted.current === route.id) return
    const task = store.tasks.find((item) => item.id === route.id)
    if (!task || !task.id.startsWith('t-')) return
    posted.current = task.id
    const text = task.messages.find((message) => message.role === 'user')?.text || task.title
    tellHost({ type: 'task', text })
  }, [store.route, store.tasks])

  const route = store.route
  const task = route.name === 'task' ? store.tasks.find((item) => item.id === route.id) : undefined

  return (
    <div className="embed">
      <header className="embed-bar">
        <span className="mark"><Logo /></span>
        <b>任务</b>
        <span title={store.workspace}>{store.workspace}</span>
      </header>
      {opened && <p className="embed-opened">已在编辑器打开 {opened}</p>}
      <div className="embed-body">
        {store.route.name === 'home' && <EmbedHome />}
        {store.route.name === 'projects' && <EmbedProjects />}
        {task && <EmbedTask id={task.id} />}
        {store.route.name === 'task' && !task && <p className="tree-note">这则任务已经不在列表里。</p>}
      </div>
      {store.toast && <div className="toast" role="status">{store.toast}</div>}
    </div>
  )
}

function EmbedHome() {
  const store = useStore()
  const box = useRef<HTMLTextAreaElement>(null)
  const [shots, setShots] = useState<string[]>([])
  const submit = () => {
    if (store.createTask(store.composer, shots)) setShots([])
  }

  return (
    <div className="embed-home">
      <p className="embed-note">写下要做的事。文件会在旁边的编辑器里打开，输入 @ 可以选择技能。</p>
      <form className="composer dock" onSubmit={(event) => { event.preventDefault(); submit() }}>
        <SkillField
          ref={box}
          value={store.composer}
          shots={shots}
          onShots={setShots}
          placeholder={modePlaceholder(store.settings.workMode, true)}
          onChange={store.setComposer}
          onSubmit={submit}
        />
        <div className="composer-bar">
          <ModePicker />
          <button className="send" type="submit" aria-label="发送"><Icon name="up" size={16} /></button>
        </div>
      </form>
    </div>
  )
}

function EmbedProjects() {
  const store = useStore()
  return (
    <div className="page">
      <header className="page-head">
        <button className="icon-btn" type="button" aria-label="返回" onClick={() => store.go({ name: 'home' })}><Icon name="right" size={14} className="back" /></button>
        <h2>项目</h2>
      </header>
      <div className="embed-list">
        {store.projects.map((project) => (
          <button key={project.id} type="button" onClick={() => store.go({ name: 'home' })}>
            <Icon name="folder" size={15} />
            <span><b>{project.name}</b><small>{project.desc}</small></span>
          </button>
        ))}
      </div>
    </div>
  )
}

function EmbedTask({ id }: { id: string }) {
  const store = useStore()
  const task = store.tasks.find((item) => item.id === id)
  const [draft, setDraft] = useState('')
  const [shots, setShots] = useState<string[]>([])
  if (!task) return null

  const send = () => {
    if (!store.reply(task.id, draft, shots)) return
    setDraft('')
    setShots([])
  }

  return (
    <div className="embed-task">
      <header className="page-head">
        <button className="icon-btn" type="button" aria-label="返回工作台" onClick={() => store.go({ name: 'home' })}><Icon name="right" size={14} className="back" /></button>
        <h2>{task.title}</h2>
        {task.mode && <span className="badge mode">{workModes.find((mode) => mode.id === task.mode)?.label}</span>}
      </header>
      <div className="thread">
        {task.messages.map((message, index) => (
          <div key={index} className={`simple ${message.role}`}>
            {message.role === 'user'
              ? (
                <UserBubble
                  text={message.text}
                  images={message.images}
                  taskId={task.id}
                  canResend={task.status !== 'running'}
                  onResend={() => { void store.resend(task.id, index) }}
                />
              )
              : (
                <>
                  {message.steps && message.steps.length > 0 && (
                    <div className="reason">
                      <header><Icon name="check" size={14} /> 推理</header>
                      <ol>
                        {message.steps.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}
                      </ol>
                    </div>
                  )}
                  <p className="prose">{message.text}</p>
                  {message.plan && (
                    <div className="plan">
                      <header>执行计划 <span>{message.built ? '已开始' : '待确认'}</span></header>
                      <ul>
                        {message.plan.map((item) => <li key={item}><Icon name={message.built ? 'check' : 'right'} size={14} /> {item}</li>)}
                      </ul>
                      {!message.built && (
                        <button className="btn primary" type="button" onClick={() => store.buildPlan(task.id, index)}>按此计划执行</button>
                      )}
                    </div>
                  )}
                </>
              )}
          </div>
        ))}
      </div>
      <form className="composer dock" onSubmit={(event) => { event.preventDefault(); send() }}>
        <SkillField
          value={draft}
          shots={shots}
          onShots={setShots}
          placeholder={modePlaceholder(store.settings.workMode, true)}
          onChange={setDraft}
          onSubmit={send}
        />
        <div className="composer-bar">
          <ModePicker />
          {task.status === 'running'
            ? <button className="send stop" type="button" aria-label="停止" onClick={() => store.stopChat()}><Icon name="stop" size={12} /></button>
            : <button className="send" type="submit" aria-label="发送"><Icon name="up" size={16} /></button>}
        </div>
      </form>
    </div>
  )
}
