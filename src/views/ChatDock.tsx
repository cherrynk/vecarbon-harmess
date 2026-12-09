import { useEffect, useRef } from 'react'
import { modePlaceholder } from '../data'
import { Icon } from '../icons'
import { useStore } from '../store'
import { CiteText } from './CiteText'
import { ModePicker } from './ModePicker'
import { ModelPicker } from './ModelPicker'
import { PaneResize } from './PaneResize'
import { SkillField } from './SkillField'

export function ChatDock({ onResize }: { onResize?: (width: number) => void }) {
  const store = useStore()
  const box = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const task = store.projectChat

  useEffect(() => {
    if (store.composerFocus) box.current?.focus()
  }, [store.composerFocus])

  useEffect(() => {
    const node = thread.current
    if (node) node.scrollTop = node.scrollHeight
  }, [task?.id, task?.messages.length])

  const submit = () => {
    if (task) store.reply(task.id, store.composer)
    else store.createTask(store.composer)
  }

  return (
    <aside className="chat-dock">
      {onResize && <PaneResize onResize={onResize} />}
      <header className="task-head">
        <h2>{task?.title || '对话'}</h2>
      </header>
      <div className="thread" ref={thread}>
        {task ? task.messages.map((message, index) => (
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
                </>
              )}
          </div>
        )) : <p className="prose">文件保持打开。想改什么，直接写在下面。</p>}
      </div>
      <form className="composer dock" onSubmit={(event) => { event.preventDefault(); submit() }}>
        <SkillField
          ref={box}
          value={store.composer}
          placeholder={modePlaceholder(store.settings.workMode, true)}
          onChange={store.setComposer}
          onSubmit={submit}
        />
        <div className="composer-bar">
          <ModePicker />
          <ModelPicker />
          <button className="send" type="submit" aria-label="发送"><Icon name="up" /></button>
        </div>
      </form>
      <p className="disclaimer">AI 生成的内容仅供参考，敏感执行仍需你确认。</p>
    </aside>
  )
}
