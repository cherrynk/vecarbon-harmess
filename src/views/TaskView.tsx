import { useState } from 'react'
import { modePlaceholder, workModes } from '../data'
import { Icon } from '../icons'
import { useStore } from '../store'
import { CodePane } from './CodePane'
import { AppPreview, FilePreview } from './FilePreview'
import { ModePicker } from './ModePicker'
import { ModelPicker } from './ModelPicker'
import { CiteText } from './CiteText'
import { PaneResize } from './PaneResize'
import { SkillField } from './SkillField'
import { TerminalPane } from './TerminalPane'

export function TaskView({ id }: { id: string }) {
  const store = useStore()
  const task = store.tasks.find((item) => item.id === id)
  const [menu, setMenu] = useState(false)
  const [draft, setDraft] = useState('')
  const [chatWidth, setChatWidth] = useState<number | null>(null)
  if (!task) return <div className="empty-pane">这则任务已经不在列表里。</div>

  const send = () => {
    store.reply(task.id, draft)
    setDraft('')
  }

  return (
    <div className={store.chatOpen ? `task${chatWidth != null ? ' sized' : ''}` : 'task solo'} style={chatWidth != null ? { ['--chat-width' as string]: `${Math.round(chatWidth)}px` } : undefined}>
      {store.chatOpen && <section className="chat">
        <PaneResize onResize={setChatWidth} />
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
          {task.messages.map((message, index) => (
            <div key={index} className={`simple ${message.role}`}>
              {message.role === 'user'
                ? <div className="bubble"><CiteText text={message.text} /></div>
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
            placeholder={modePlaceholder(store.settings.workMode, true)}
            onChange={setDraft}
            onSubmit={send}
          />
          <div className="composer-bar">
            <button className="icon-btn" type="button" aria-label="添加"><Icon name="plus" /></button>
            <ModePicker />
            <ModelPicker />
            <span className="shield"><Icon name="shield" size={16} /></span>
            <button className="send" type="submit" aria-label="发送"><Icon name="up" /></button>
          </div>
        </form>
        <p className="disclaimer">AI 生成的内容仅供参考，敏感执行仍需你确认。</p>
      </section>}
      <aside className="preview">
        <div className="preview-tabs">
          <Tab id="preview" icon="preview" label="预览" />
          <Tab id="files" icon="file" label="代码" />
          <Tab id="terminal" icon="terminal" label="终端" />
          <button className="icon-btn grow" type="button" aria-label="在浏览器打开" onClick={() => {
            if (store.livePreview) window.open(store.livePreview.url)
            else store.notify('先启动项目，预览里才会有页面')
          }}>
            <Icon name="external" size={15} />
          </button>
        </div>
        <div className="preview-fill">
          {store.previewTab === 'preview' && (store.livePreview ? <AppPreview url={store.livePreview.url} title={store.livePreview.title} /> : store.editor ? <FilePreview /> : <EmptyPreview project={task.project} />)}
          {store.previewTab === 'files' && <CodePane />}
          {store.previewTab === 'terminal' && <TerminalPane active cwd={store.terminalLaunch?.cwd || store.settings.workspaceDir} launch={store.terminalLaunch} onLaunchDone={store.finishTerminalLaunch} />}
        </div>
        {store.terminalOpen && store.previewTab !== 'terminal' && (
          <div className="file-term">
            <TerminalPane active cwd={store.terminalLaunch?.cwd || store.settings.workspaceDir} launch={store.terminalLaunch} onLaunchDone={store.finishTerminalLaunch} />
          </div>
        )}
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

function EmptyPreview({ project }: { project: string }) {
  return <div className="empty-pane">预览会在 {project} 开始运行后出现在这里。</div>
}

