import { useEffect, useRef, useState } from 'react'
import { modePlaceholder } from '../data'
import { Icon } from '../icons'
import { useStore } from '../store'
import { UserBubble } from './UserBubble'
import { ModePicker } from './ModePicker'
import { ModelPicker } from './ModelPicker'
import { PaneResize } from './PaneResize'
import { SkillField } from './SkillField'

export function ChatDock({ onResize }: { onResize?: (width: number) => void }) {
  const store = useStore()
  const box = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const [shots, setShots] = useState<string[]>([])
  const task = store.projectChat
  const tail = task?.messages.at(-1)

  useEffect(() => {
    if (store.composerFocus) box.current?.focus()
  }, [store.composerFocus])

  useEffect(() => {
    const node = thread.current
    if (node) node.scrollTop = node.scrollHeight
  }, [task?.id, task?.messages.length, tail?.text, tail?.steps?.length])

  const submit = () => {
    const sent = task ? store.reply(task.id, store.composer, shots) : store.createTask(store.composer, shots)
    if (sent) setShots([])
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
                </>
              )}
          </div>
        )) : <p className="prose">文件保持打开。想改什么，直接写在下面。</p>}
      </div>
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
          <ModelPicker />
          {task?.status === 'running'
            ? <button className="send stop" type="button" aria-label="停止" onClick={() => store.stopChat()}><Icon name="stop" size={12} /></button>
            : <button className="send" type="submit" aria-label="发送"><Icon name="up" /></button>}
        </div>
      </form>
      <p className="disclaimer">AI 生成的内容仅供参考，敏感执行仍需你确认。</p>
    </aside>
  )
}
