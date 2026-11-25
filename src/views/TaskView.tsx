import { useState } from 'react'
import { modePlaceholder, workModes } from '../data'
import { Icon } from '../icons'
import { useStore } from '../store'
import { ModePicker } from './ModePicker'
import { TerminalPane } from './TerminalPane'

const files = [
  { name: 'src / App.tsx', add: '+142', del: '-8' },
  { name: 'src / index.css', add: '+38', del: '-4' },
  { name: 'tailwind.config.ts', add: '+6', del: '' },
]

export function TaskView({ id }: { id: string }) {
  const store = useStore()
  const task = store.tasks.find((item) => item.id === id)
  const [openThought, setOpenThought] = useState(false)
  const [menu, setMenu] = useState(false)
  const [draft, setDraft] = useState('')
  if (!task) return <div className="empty-pane">这则任务已经不在列表里。</div>

  const send = () => {
    store.reply(task.id, draft)
    setDraft('')
  }

  return (
    <div className="task">
      <section className="chat">
        <header className="task-head">
          <h2>{task.title}</h2>
          <span className={task.status === 'done' ? 'badge' : 'badge run'}>
            <Icon name="check" size={12} /> {task.status === 'done' ? '已完成' : '进行中'}
          </span>
          {task.mode && <span className="badge mode">{workModes.find((mode) => mode.id === task.mode)?.label}</span>}
          <button className="icon-btn grow" type="button" aria-label="更多" onClick={() => setMenu((v) => !v)}>
            <Icon name="more" />
          </button>
          {menu && (
            <div className="menu popover">
              <button type="button" onClick={() => { setMenu(false); store.notify('已复制任务标题') }}>复制标题</button>
              <button type="button" onClick={() => { setMenu(false); store.go({ name: 'home' }) }}>回到工作台</button>
            </div>
          )}
        </header>
        <div className="thread">
          {task.id === 'portfolio' && <PortfolioThread open={openThought} onToggle={() => setOpenThought((v) => !v)} />}
            {task.messages.map((message, index) => (
            <div key={index} className={`simple ${message.role}`}>
              {message.role === 'user'
                ? <div className="bubble">{message.text}</div>
                : (
                  <>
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
          <textarea
            value={draft}
            placeholder={modePlaceholder(store.settings.workMode, true)}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Tab' && event.shiftKey) {
                event.preventDefault()
                store.cycleMode()
              } else if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                send()
              }
            }}
          />
          <div className="composer-bar">
            <button className="icon-btn" type="button" aria-label="添加"><Icon name="plus" /></button>
            <ModePicker />
            <span className="pill">{store.settings.defaultModel} <Icon name="chevron" size={14} /></span>
            <span className="shield"><Icon name="shield" size={16} /></span>
            <button className="send" type="submit" aria-label="发送"><Icon name="up" /></button>
          </div>
        </form>
        <p className="disclaimer">AI 生成的内容仅供参考，敏感执行仍需你确认。</p>
      </section>
      <aside className="preview">
        <div className="preview-tabs">
          <Tab id="preview" icon="preview" label="预览" />
          <Tab id="files" icon="file" label="文件" />
          <Tab id="terminal" icon="terminal" label="终端" />
          <button className="icon-btn grow" type="button" aria-label="在新窗口打开" onClick={() => store.notify('预览保留在本窗口')}>
            <Icon name="external" size={15} />
          </button>
        </div>
        {store.previewTab === 'preview' && (task.id === 'portfolio' ? <PortfolioPreview /> : <EmptyPreview project={task.project} />)}
        {store.previewTab === 'files' && <FileList />}
        <TerminalPane active={store.previewTab === 'terminal'} cwd={store.settings.workspaceDir} />
      </aside>
    </div>
  )
}

function Tab({ id, icon, label }: { id: 'preview' | 'files' | 'terminal'; icon: 'preview' | 'file' | 'terminal'; label: string }) {
  const store = useStore()
  return (
    <button type="button" className={store.previewTab === id ? 'on' : ''} onClick={() => store.setPreviewTab(id)}>
      <Icon name={icon} size={15} /> {label}
    </button>
  )
}

function PortfolioThread({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <>
      <div className="when">今天 14:32</div>
      <div className="bubble">帮我搭建一个极简风格的个人作品集网站，使用 React 和 Tailwind CSS。需要有自我介绍、精选项目和联系方式。</div>
      <div className="who"><span className="mark"><Icon name="bolt" size={14} /></span> vecarbon <small>14:32</small></div>
      <button className="thought" type="button" onClick={onToggle}>
        <Icon name="check" size={14} /> 已深度思考 <span>8 秒</span>
        <em><Icon name="chevron" size={14} /></em>
      </button>
      {open && <p className="help" style={{ margin: '8px 2px' }}>先看页面结构，再决定配色和组件边界。</p>}
      <p className="prose" style={{ marginTop: 14 }}>我会先梳理页面结构，再搭建界面并检查运行效果。整体采用暖白底色与大字号排版，让作品成为视觉焦点。</p>
      <div className="plan">
        <header>执行计划 <span>3 / 3 已完成</span></header>
        <ul>
          {['分析项目结构与依赖', '搭建页面与响应式布局', '启动预览并检查运行结果'].map((item) => (
            <li key={item}><Icon name="check" size={14} /> {item}</li>
          ))}
        </ul>
      </div>
      <div className="command">
        <Icon name="terminal" size={15} /> 执行终端命令 <code>pnpm dev</code>
        <span className="ok">成功 <Icon name="right" size={14} /></span>
      </div>
      <p className="prose" style={{ marginTop: 16 }}>已完成。网站包含首页介绍、3 个精选项目和联系入口，并适配了桌面与移动端。你可以在右侧预览查看效果。</p>
      <div className="meta"><Icon name="copy" size={13} /> <Icon name="refresh" size={13} /> 共耗时 1 分 24 秒</div>
    </>
  )
}

function PortfolioPreview() {
  return (
    <>
      <div className="address"><Icon name="refresh" size={14} /> <span>localhost:5173</span> <Icon name="external" size={14} /></div>
      <div className="site-wrap">
        <div className="site">
          <div className="site-top"><b>alex.design</b><nav><span>Work</span><span>About</span><span>Contact</span></nav></div>
          <div className="avail">Available for work</div>
          <h3>Designing digital, feeling human.</h3>
          <p>I’m Alex, a product designer turning complex ideas into thoughtful, everyday experiences.</p>
          <button className="talk" type="button">Let’s talk <Icon name="right" size={14} /></button>
          <div className="works">
            <div className="work">
              <div className="mini"><em>Axis</em><div className="bars">{[40, 55, 35, 70, 48, 80, 62].map((h) => <i key={h} style={{ height: h * 0.4 }} />)}</div><b>$24,680.00</b></div>
              <b>Axis — Financial clarity</b>
            </div>
            <div className="work alt">
              <div className="mini"><b>Today, with intention.</b><small>Keep a little list.</small></div>
              <b>Bloom — A calmer day</b>
            </div>
          </div>
        </div>
      </div>
      <div className="diff-head"><Icon name="check" size={14} /> 预览已更新 <span className="grow" /> 5173</div>
      <div className="diff-head">文件变更 <span className="count">3</span></div>
      {files.map((file) => (
        <div className="file-row" key={file.name}>
          <Icon name="file" size={14} /> {file.name}
          <span className="add">{file.add}</span>
          <span className="del">{file.del}</span>
        </div>
      ))}
      <div className="diff-foot">portfolio-web <button className="btn" type="button" style={{ marginLeft: 'auto' }}>查看全部变更 <Icon name="right" size={14} /></button></div>
    </>
  )
}

function EmptyPreview({ project }: { project: string }) {
  return <div className="empty-pane">预览会在 {project} 开始运行后出现在这里。</div>
}

function FileList() {
  return (
    <div>
      <div className="diff-head">文件变更 <span className="count">3</span></div>
      {files.map((file) => (
        <div className="file-row" key={file.name}><Icon name="file" size={14} /> {file.name}<span className="add">{file.add}</span><span className="del">{file.del}</span></div>
      ))}
    </div>
  )
}
