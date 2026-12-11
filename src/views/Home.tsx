import { useEffect, useRef, useState } from 'react'
import { modePlaceholder } from '../data'
import { Icon } from '../icons'
import { Logo } from './Logo'
import { useStore } from '../store'
import { ModePicker } from './ModePicker'
import { ModelPicker } from './ModelPicker'
import { SkillField } from './SkillField'

const starters = [
  { icon: 'code' as const, title: '构建一个应用', desc: '从需求到可运行的产品', prompt: '帮我搭建一个极简风格的个人作品集网站，使用 React 和 Tailwind CSS。需要有自我介绍、精选项目和联系方式。' },
  { icon: 'file' as const, title: '处理文档与资料', desc: '提炼信息，生成清晰的结果', prompt: '帮我把零散的产品记录整理成一份结构清晰的需求文档。' },
  { icon: 'chart' as const, title: '分析数据与洞察', desc: '把复杂数据变成下一步行动', prompt: '分析本月用户增长数据，指出变化最大的环节和下一步行动。' },
]

export function Home() {
  const store = useStore()
  const box = useRef<HTMLTextAreaElement>(null)
  const [shots, setShots] = useState<string[]>([])

  useEffect(() => {
    const node = box.current
    if (!store.composerFocus || !node) return
    node.focus()
    const end = node.value.length
    node.setSelectionRange(end, end)
  }, [store.composerFocus])

  const submit = () => {
    if (store.createTask(store.composer, shots)) setShots([])
  }

  return (
    <div className="page">
      <header className="page-head">
        <h2>工作台</h2>
        <span className="muted grow" style={{ textAlign: 'right' }}>{store.workspace}</span>
      </header>
      <div className="hero">
        <div className="mark"><Logo /></div>
        <h2>从一个想法开始。</h2>
        <p className="lead">编写代码、整理文档、探索数据，让 vecarbon 帮你完成下一步。</p>
        <form className="composer" onSubmit={(event) => { event.preventDefault(); submit() }}>
          <strong>今天，你想完成什么？</strong>
          <SkillField
            ref={box}
            value={store.composer}
            shots={shots}
            onShots={setShots}
            placeholder={modePlaceholder(store.settings.workMode)}
            onChange={store.setComposer}
            onSubmit={submit}
          />
          <div className="composer-bar">
            <ModePicker />
            <ModelPicker />
            <span className="shield" title="本地优先"><Icon name="shield" size={16} /></span>
            <button className="send" type="submit" aria-label="发送"><Icon name="up" size={16} /></button>
          </div>
        </form>
        <div className="block-title"><span>快速开始</span></div>
        <div className="cards">
          {starters.map((item) => (
            <button key={item.title} className="quick" type="button" onClick={() => { store.setComposer(item.prompt); store.focusComposer() }}>
              <Icon name="right" size={14} className="go" />
              <span className="ico"><Icon name={item.icon} size={15} /></span>
              <b>{item.title}</b>
              <span>{item.desc}</span>
            </button>
          ))}
        </div>
        <div className="block-title">
          <span>最近打开的项目</span>
          <button className="linkish" type="button" onClick={() => store.go({ name: 'projects' })}>查看全部项目</button>
        </div>
        <div className="recents">
          {store.projects.slice(0, 2).map((project) => (
            <button key={project.id} type="button" onClick={() => store.openProject(project.id)}>
              <Icon name="folder" size={16} />
              {project.name}
              <small className="faint">{project.time}</small>
            </button>
          ))}
        </div>
        <p className="fine">文件与执行环境保留在本机，你始终掌控每一次操作。</p>
      </div>
    </div>
  )
}
