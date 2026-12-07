import { useMemo, useState } from 'react'
import { Icon } from '../icons'
import { useStore } from '../store'
import { Modal } from '../ui'

export function Projects() {
  const store = useStore()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('全部项目')
  const [sort, setSort] = useState('最近更新')
  const [list, setList] = useState(false)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')

  const visible = useMemo(() => {
    const items = store.projects.filter((project) => {
      const text = `${project.name} ${project.desc} ${project.tags.join(' ')}`.toLowerCase()
      if (query && !text.includes(query.toLowerCase())) return false
      if (filter === '进行中') return Boolean(project.running)
      if (filter !== '全部项目') return project.tags.includes(filter)
      return true
    })
    if (sort === '名称') return [...items].sort((a, b) => a.name.localeCompare(b.name))
    return items
  }, [store.projects, query, filter, sort])

  const running = store.projects.reduce((sum, project) => sum + (project.running ?? 0), 0)

  return (
    <div className="page projects">
      <header className="page-head" style={{ margin: '0 -28px' }}>
        <h2 style={{ fontSize: 14 }}>项目</h2>
        <span className="muted grow" style={{ textAlign: 'right' }}>本地工作区</span>
      </header>
      <div className="row-between" style={{ marginTop: 22 }}>
        <div>
          <h2>你的项目，一目了然。</h2>
          <p className="sub">把文件、任务和上下文放在一起，让每次工作都有迹可循。</p>
        </div>
        <div className="row">
          <button className="btn" type="button" onClick={() => store.chooseDirectory()}><Icon name="folder" size={15} /> 导入文件夹</button>
          <button className="btn primary" type="button" onClick={() => setCreating(true)}><Icon name="plus" size={15} /> 新建项目</button>
        </div>
      </div>
      <div className="stats">
        <article className="stat"><small>项目总数</small><b>{store.projects.length}</b><span>所有项目均保存在本机</span></article>
        <article className="stat"><small>进行中的任务</small><b>{running}</b><span>在 {running} 个项目中运行</span></article>
        <article className="stat"><small>本地文件占用</small><b>128 MB</b><span>最近同步于 2 分钟前</span></article>
      </div>
      <div className="toolbar">
        <label className="searchline">
          <Icon name="search" size={15} />
          <input value={query} placeholder="搜索项目名称或路径" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select className="selectish" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="筛选项目">
          {['全部项目', '进行中', 'React', 'Python', '文档'].map((item) => <option key={item}>{item}</option>)}
        </select>
        <select className="selectish" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="排序" style={{ marginLeft: 'auto' }}>
          <option>最近更新</option>
          <option>名称</option>
        </select>
        <button className="icon-btn" type="button" aria-label={list ? '网格' : '列表'} onClick={() => setList((v) => !v)}>
          <Icon name={list ? 'layout' : 'panel'} />
        </button>
      </div>
      <div className={list ? 'grid list' : 'grid'}>
        {visible.map((project) => (
          <article className="project" key={project.id} onClick={() => store.openProject(project.id)}>
            <header>
              <Icon name="folder" size={16} />
              <b>{project.name}</b>
              <button className="icon-btn" style={{ marginLeft: 'auto' }} type="button" aria-label="更多" onClick={(event) => { event.stopPropagation(); store.notify(`已定位 ${project.name}`) }}><Icon name="more" /></button>
            </header>
            <p>{project.desc}</p>
            <div className="tags">
              {project.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}
              {project.running ? <span className="tag live">{project.running} 个任务进行中</span> : null}
            </div>
            <footer><small>{project.tasks} 个任务</small><small>{project.time}</small></footer>
          </article>
        ))}
      </div>
      <div className="page-foot">
        <span>共 {visible.length} 个项目</span>
        <span><Icon name="shield" size={14} /> 项目文件保存在本机，未经确认不会上传。</span>
      </div>
      {creating && (
        <Modal title="新建项目" onClose={() => setCreating(false)}>
          <label className="field">名称<input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如 notes-app" /></label>
          <label className="field">描述<textarea value={desc} onChange={(event) => setDesc(event.target.value)} placeholder="这个项目用来做什么" /></label>
          <div className="actions">
            <button className="btn" type="button" onClick={() => setCreating(false)}>取消</button>
            <button className="btn primary" type="button" onClick={() => { store.createProject(name, desc); setCreating(false); setName(''); setDesc('') }}>创建</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
