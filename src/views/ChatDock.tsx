import { useEffect, useRef } from 'react'
import { modePlaceholder } from '../data'
import { Icon } from '../icons'
import { useStore } from '../store'
import { ModePicker } from './ModePicker'
import { SkillField } from './SkillField'

export function ChatDock() {
  const store = useStore()
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (store.composerFocus) box.current?.focus()
  }, [store.composerFocus])

  const submit = () => store.createTask(store.composer)

  return (
    <aside className="chat-dock">
      <header className="task-head">
        <h2>对话</h2>
      </header>
      <div className="thread">
        <p className="prose">文件保持打开。想改什么，直接写在下面。</p>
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
          <span className="pill">{store.settings.defaultModel} <Icon name="chevron" size={14} /></span>
          <button className="send" type="submit" aria-label="发送"><Icon name="up" /></button>
        </div>
      </form>
      <p className="disclaimer">AI 生成的内容仅供参考，敏感执行仍需你确认。</p>
    </aside>
  )
}
