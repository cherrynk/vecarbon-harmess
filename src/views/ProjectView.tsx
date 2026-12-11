import { useState } from 'react'
import { modePlaceholder } from '../data'
import { Icon } from '../icons'
import { useStore } from '../store'
import { CodePane } from './CodePane'
import { AppPreview, FilePreview } from './FilePreview'
import { ModePicker } from './ModePicker'
import { ModelPicker } from './ModelPicker'
import { PaneResize } from './PaneResize'
import { SkillField } from './SkillField'
import { TerminalPane } from './TerminalPane'

export function ProjectView({ id }: { id: string }) {
  const store = useStore()
  const project = store.projects.find((item) => item.id === id)
  const [draft, setDraft] = useState('')
  const [shots, setShots] = useState<string[]>([])
  const [chatWidth, setChatWidth] = useState<number | null>(null)
  if (!project) return <div className="empty-pane">这个项目已经不在列表里。</div>

  const send = () => {
    if (!store.createTask(draft, shots)) return
    setDraft('')
    setShots([])
  }

  return (
    <div className={store.chatOpen ? `task${chatWidth != null ? ' sized' : ''}` : 'task solo'} style={chatWidth != null ? { ['--chat-width' as string]: `${Math.round(chatWidth)}px` } : undefined}>
      {store.chatOpen && <section className="chat">
        <PaneResize onResize={setChatWidth} />
        <header className="task-head">
          <button className="icon-btn" type="button" aria-label="回到工作台" onClick={() => store.go({ name: 'home' })}>
            <Icon name="right" size={14} className="back" />
          </button>
          <h2 title={project.name}>{project.name}</h2>
        </header>
        <div className="thread">
          {project.path
            ? <p className="task-path" title={project.path}>{project.path}</p>
            : <p className="tree-note">还没有对应的本机目录。</p>}
          {project.desc && project.desc !== project.path && <p className="prose">{project.desc}</p>}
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
            <ModelPicker />
            <span className="shield"><Icon name="shield" size={16} /></span>
            <button className="send" type="submit" aria-label="发送"><Icon name="up" /></button>
          </div>
        </form>
        <p className="disclaimer">AI 生成的内容仅供参考，敏感执行仍需你确认。</p>
      </section>}
      <aside className="preview">
        <div className="preview-tabs">
          <Tab id="files" icon="file" label="代码" />
          <Tab id="preview" icon="preview" label="预览" />
          <Tab id="terminal" icon="terminal" label="终端" />
        </div>
        <div className="preview-fill">
          {store.previewTab === 'files' && <CodePane />}
          {store.previewTab === 'preview' && (store.livePreview ? <AppPreview url={store.livePreview.url} title={store.livePreview.title} /> : store.editor ? <FilePreview /> : <div className="empty-pane">先在左侧资源管理器里点开一个文件，这里会显示预览。</div>)}
          {store.previewTab === 'terminal' && <TerminalPane active cwd={store.terminalLaunch?.cwd || project.path || store.settings.workspaceDir} launch={store.terminalLaunch} onLaunchDone={store.finishTerminalLaunch} />}
        </div>
        {store.terminalOpen && store.previewTab !== 'terminal' && (
          <div className="file-term">
            <TerminalPane active cwd={store.terminalLaunch?.cwd || project.path || store.settings.workspaceDir} launch={store.terminalLaunch} onLaunchDone={store.finishTerminalLaunch} />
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
