import { Icon } from '../icons'
import { Logo } from './Logo'
import { useStore } from '../store'
import { ProjectSetup } from './ProjectSetup'

export function StartView() {
  const store = useStore()
  const recent = store.projects.filter((project) => project.path).slice(0, 6)

  return (
    <div className="start">
      <div className="start-card">
        <span className="mark"><Logo /></span>
        <h2>打开项目</h2>
        <p className="lede">选择本机文件夹，或把仓库克隆下来。这个窗口会一直停在你选中的项目上。</p>
        <ProjectSetup />
        {recent.length > 0 && (
          <div className="start-recent">
            <div className="block-title"><span>最近</span></div>
            {recent.map((project) => (
              <button key={project.id} type="button" onClick={() => store.openProject(project.id)}>
                <Icon name="folder" size={16} />
                <span>
                  <b>{project.name}</b>
                  <small>{project.path}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
