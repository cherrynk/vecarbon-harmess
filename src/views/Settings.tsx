import { useMemo, useState, type ReactNode } from 'react'
import { changelog, modelChoices, resources, shortcuts, type SettingsTab } from '../data'
import { ExtensionsSettings } from './Extensions'
import { runtimeLabel, shortcutPlatformFromHost } from '../platform'
import { Icon, type IconName } from '../icons'
import { Logo } from './Logo'
import { useStore } from '../store'
import { Keys, Modal, Toggle } from '../ui'

const pages: Record<SettingsTab, () => ReactNode> = {
  general: General,
  models: Models,
  mcp: Mcp,
  skills: Skills,
  extensions: ExtensionsSettings,
  privacy: Privacy,
  shortcuts: Shortcuts,
  about: About,
}

const menu: { id: SettingsTab; label: string; icon: IconName }[] = [
  { id: 'general', label: '通用', icon: 'settings' },
  { id: 'models', label: '模型', icon: 'bolt' },
  { id: 'mcp', label: 'MCP', icon: 'box' },
  { id: 'skills', label: '技能', icon: 'book' },
  { id: 'extensions', label: '扩展', icon: 'plug' },
  { id: 'privacy', label: '隐私', icon: 'shield' },
  { id: 'shortcuts', label: '快捷键', icon: 'code' },
  { id: 'about', label: '关于', icon: 'globe' },
]

export function Settings({ tab }: { tab: SettingsTab }) {
  const store = useStore()
  const Page = pages[tab] ?? General
  return (
    <div className="settings">
      <aside className="set-nav">
        <p className="crumb">设置</p>
        <p className="set-label">偏好</p>
        {menu.map((item) => (
          <button key={item.id} className={tab === item.id ? 'set-link on' : 'set-link'} type="button" onClick={() => store.go({ name: 'settings', tab: item.id })}>
            <Icon name={item.icon} size={15} /> {item.label}
          </button>
        ))}
      </aside>
      <div className="set-body">
        <Page />
      </div>
    </div>
  )
}

function General() {
  const { settings, patch, chooseDirectory, resetSettings, notify } = useStore()
  return (
    <>
      <h2>通用</h2>
      <p className="lede">按照你的习惯，打造顺手的工作环境。</p>
      <section className="panel soft">
        <div className="set-row">
          <div><b>外观</b><p>选择应用的显示主题</p></div>
        </div>
        <div className="themes">
          {([
            ['light', '浅色', 'light'],
            ['dark', '深色', 'dark'],
            ['system', '跟随系统', 'system'],
          ] as const).map(([id, label, look]) => (
            <button key={id} className={settings.theme === id ? 'theme on' : 'theme'} type="button" onClick={() => patch({ theme: id })}>
              <i className={look} />
              <span>{label} {settings.theme === id && <Icon name="check" size={14} />}</span>
            </button>
          ))}
        </div>
        <div className="set-row">
          <div><b>界面语言</b><p>选择显示语言，切换后立即生效</p></div>
          <select className="selectish" value={settings.language} aria-label="界面语言" onChange={(event) => patch({ language: event.target.value })}>
            <option>简体中文</option>
            <option>English</option>
          </select>
        </div>
        <div className="set-row">
          <div><b>开机自动启动</b><p>登录电脑后自动打开 vecarbon harness</p></div>
          <Toggle label="开机自动启动" on={settings.openAtLogin} onClick={() => {
            const next = !settings.openAtLogin
            patch({ openAtLogin: next })
            void window.vecarbon?.setOpenAtLogin(next)
          }} />
        </div>
        <div className="set-row">
          <div><b>关闭窗口后继续运行</b><p>保留后台任务，随时从菜单栏返回</p></div>
          <Toggle label="关闭窗口后继续运行" on={settings.keepRunning} onClick={() => {
            const next = !settings.keepRunning
            patch({ keepRunning: next })
            void window.vecarbon?.setKeepRunning(next)
          }} />
        </div>
      </section>
      <section className="panel">
        <div className="set-row"><div><b>默认工作目录</b><p>新项目默认保存在此，你也可以为每个项目单独选择目录。</p></div></div>
        <div className="dir">
          <Icon name="folder" size={15} />
          <input aria-label="默认工作目录" value={settings.workspaceDir} onChange={(event) => patch({ workspaceDir: event.target.value })} />
          <button className="btn" type="button" onClick={() => void chooseDirectory()}>更改目录</button>
        </div>
      </section>
      <div className="actions">
        <button className="btn" type="button" onClick={resetSettings}>恢复默认设置</button>
        <span className="grow"><Icon name="check" size={14} /> 所有更改已保存</span>
        <button className="btn primary" type="button" onClick={() => notify('所有更改已保存')}>保存设置</button>
      </div>
    </>
  )
}

function Models() {
  const store = useStore()
  const current = store.providers.find((item) => item.id === store.settings.providerId) ?? store.providers[0]
  const [pending, setPending] = useState(false)
  const [probe, setProbe] = useState<{ id: string; ok: boolean; ms?: number; count?: number; error?: string } | null>(null)
  const versions = modelChoices.filter((item) => item.providerId === current.id)
  const extra = versions.some((item) => item.label === store.settings.defaultModel) ? '' : store.settings.defaultModel
  const test = async () => {
    setPending(true)
    const result = await store.testProvider(current.id)
    setProbe({ id: current.id, ok: result.ok, ms: result.ms, count: result.models?.length, error: result.error })
    setPending(false)
  }
  return (
    <>
      <h2>模型与服务</h2>
      <p className="lede">连接你信任的模型，选择适合每项任务的能力。</p>
      <div className="split">
        <div>
          <div className="row-between" style={{ marginBottom: 8 }}><span className="muted">已添加的服务</span><b>{store.providers.length}</b></div>
          {store.providers.map((item) => (
            <button key={item.id} className={item.id === current.id ? 'provider on' : 'provider'} type="button" onClick={() => {
              const own = modelChoices.filter((choice) => choice.providerId === item.id)
              const keep = own.some((choice) => choice.label === item.model) ? item.model : own[0]?.label || item.model
              store.chooseModel(keep)
            }}>
              <b>{item.name}</b> {item.id === current.id && <Icon name="check" size={14} />}
              <small>{item.status}</small>
            </button>
          ))}
          <div className="side-note">
            <b>让模型在本地运行？</b>
            <p>启动 Ollama 预设可连接本地模型，数据无需离开设备。</p>
            <button className="btn wide" type="button" onClick={store.addProvider}>添加模型服务</button>
          </div>
        </div>
        <section className="panel">
          <div className="set-row">
            <div>
              <b>{current.name}</b> {current.connected && <span className="badge">已连接</span>}
              <p>{current.desc}</p>
            </div>
            <button className="btn" type="button" onClick={() => store.notify('文档保留在本机说明里')}>文档 <Icon name="external" size={13} /></button>
          </div>
          <label className="field">API 地址
            <input value={current.base} onChange={(event) => store.updateProvider(current.id, { base: event.target.value })} />
          </label>
          <label className="field">API 密钥
            <span className="secret">
              <input type="password" value={current.secret} placeholder={current.local ? '本地服务不需要密钥' : ''} onChange={(event) => store.updateProvider(current.id, { secret: event.target.value })} />
              <button className="btn" type="button" onClick={() => store.notify('密钥只写在这台电脑上')}>更换</button>
            </span>
            <p className="help"><Icon name="lock" size={13} /> 密钥仅保存在本机密钥链中</p>
          </label>
          <label className="field">默认模型
            <select value={store.settings.defaultModel} onChange={(event) => store.chooseModel(event.target.value)}>
              {extra && <option>{extra}</option>}
              {versions.map((item) => <option key={item.label}>{item.label}</option>)}
            </select>
            <p className="help">这里只列出 {current.name} 的模型版本。换左侧服务时，上面的接口地址会一起换成那家的地址。</p>
          </label>
          <div className="set-row">
            <div><b>启用流式输出</b><p>实时呈现模型的生成过程</p></div>
            <Toggle label="启用流式输出" on={store.settings.stream} onClick={() => store.patch({ stream: !store.settings.stream })} />
          </div>
          {probe?.id === current.id && probe.ok && <div className="success"><Icon name="check" size={15} /> 连接成功　网络耗时 {probe.ms ?? 0} ms · 已读到 {probe.count ?? 0} 个模型</div>}
          {probe?.id === current.id && !probe.ok && <div className="failure"><Icon name="x" size={15} /> {probe.error || '没有连上。'}</div>}
          <div className="actions">
            <button className="btn" type="button" disabled={pending} onClick={() => void test()}>{pending ? '正在测试…' : '测试连接'}</button>
            <button className="btn primary" type="button" onClick={() => store.notify('服务设置已保存')}>保存设置</button>
          </div>
        </section>
      </div>
    </>
  )
}

function Mcp() {
  const store = useStore()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [command, setCommand] = useState('')
  const current = store.mcp.find((item) => item.id === store.settings.mcpId) ?? store.mcp[0]
  const connected = store.mcp.filter((item) => item.connected).length
  const tools = store.mcp.reduce((sum, item) => sum + item.tools.length, 0)
  return (
    <>
      <div className="row-between">
        <div><h2>MCP 连接</h2><p className="lede">将外部服务接入工作流，扩展 Agent 能力。</p></div>
        <button className="btn primary" type="button" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> 添加连接</button>
      </div>
      <div className="metrics">
        <div className="metric"><b>{store.mcp.length}</b><span>个服务</span></div>
        <div className="metric"><b>{connected}</b><span>个已连接</span></div>
        <div className="metric"><b>{tools}</b><span>个可用工具</span></div>
      </div>
      <div className="split">
        <div>
          <p className="set-label">已配置的服务</p>
          {store.mcp.map((item) => (
            <button key={item.id} className={item.id === current.id ? 'mcp-item on' : 'mcp-item'} type="button" onClick={() => store.patch({ mcpId: item.id })}>
              <b>{item.name}</b> {item.id === current.id && <Icon name="check" size={14} />}
              <small>{item.transport} · {item.via}</small>
              <small className={item.connected ? 'ok' : ''}>{item.connected ? `${item.tools.length} 个工具` : '未连接'}</small>
            </button>
          ))}
          <p className="side-note">连接仅在你授权的范围生效。</p>
        </div>
        <section className="panel">
          <div className="set-row">
            <div><b>{current.name}</b> {current.connected && <span className="badge">已连接</span>}<p>{current.blurb}</p></div>
            <button className="icon-btn" type="button" aria-label="更多" onClick={() => store.notify('可以在添加连接里修改命令')}><Icon name="more" /></button>
          </div>
          <label className="field">启动命令<input value={current.command} readOnly /></label>
          {current.dir && (
            <label className="field">允许访问的目录
              <span className="dir"><Icon name="folder" size={15} /><input value={current.dir} readOnly /></span>
            </label>
          )}
          <div className="field"><label>已暴露的工具</label><div className="tools">{current.tools.length ? current.tools.map((tool) => <span className="tool" key={tool}>{tool}</span>) : <span className="muted">未连接时不暴露工具</span>}</div></div>
          <div className="set-row">
            <div><b>启动时自动连接</b><p>打开应用后自动恢复此服务</p></div>
            <Toggle label="启动时自动连接" on={store.settings.mcpAutostart} onClick={() => store.patch({ mcpAutostart: !store.settings.mcpAutostart })} />
          </div>
        </section>
      </div>
      <div className="callout"><Icon name="shield" /><div><b>仅连接你信任的服务。</b><p>MCP 服务可访问其授权目录和工具，请谨慎授予权限。</p></div></div>
      <div className="actions"><span className="grow" /><button className="btn primary" type="button" onClick={() => store.notify('连接已保存')}>保存连接</button></div>
      {adding && (
        <Modal title="添加连接" onClose={() => setAdding(false)}>
          <label className="field">名称<input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如 数据库" /></label>
          <label className="field">启动命令<input value={command} onChange={(event) => setCommand(event.target.value)} placeholder="pnpm dlx ..." /></label>
          <div className="actions">
            <button className="btn" type="button" onClick={() => setAdding(false)}>取消</button>
            <button className="btn primary" type="button" onClick={() => { store.addMcp(name, command); setAdding(false); setName(''); setCommand('') }}>添加</button>
          </div>
        </Modal>
      )}
    </>
  )
}

function skillSource(source: 'app' | 'workspace' | 'local') {
  if (source === 'workspace') return '当前项目'
  if (source === 'local') return '已导入'
  return '应用自带'
}

function Skills() {
  const store = useStore()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [body, setBody] = useState('')
  const enabled = store.skills.filter((skill) => skill.on).length
  const visible = useMemo(() => store.skills.filter((skill) => {
    if (store.settings.skillTab === 'on' && !skill.on) return false
    if (store.settings.skillTab === 'local' && skill.source === 'app') return false
    const text = `${skill.name} ${skill.handle} ${skill.desc} ${skill.tags}`.toLowerCase()
    return text.includes(store.settings.skillQuery.toLowerCase())
  }), [store.skills, store.settings.skillTab, store.settings.skillQuery])

  return (
    <>
      <div className="skill-head">
        <div><h2>技能与工具</h2><p className="lede">启用后，在对话里输入 @ 选择技能。选中的做法会和这句话一起发给模型。</p></div>
        <button className="btn primary" type="button" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> 导入技能</button>
      </div>
      <section className="panel">
        <div className="set-row">
          <div><b>GitHub 令牌</b><p>安装 GitHub 上的技能时带上你的账号。公开仓库用 Contents 只读令牌即可，填上后每小时可下载 5000 次。</p></div>
        </div>
        <label className="field">个人访问令牌
          <input type="password" autoComplete="off" spellCheck={false} value={store.settings.githubToken} placeholder="github_pat_ 或 ghp_ 开头" onChange={(event) => store.patch({ githubToken: event.target.value })} />
        </label>
      </section>
      <div className="skill-toolbar">
        <div className="tabs">
          <button type="button" className={store.settings.skillTab === 'on' ? 'on' : ''} onClick={() => store.patch({ skillTab: 'on' })}>已启用 {enabled}</button>
          <button type="button" className={store.settings.skillTab === 'all' ? 'on' : ''} onClick={() => store.patch({ skillTab: 'all' })}>全部技能 {store.skills.length}</button>
          <button type="button" className={store.settings.skillTab === 'local' ? 'on' : ''} onClick={() => store.patch({ skillTab: 'local' })}>本机 {store.skills.filter((skill) => skill.source !== 'app').length}</button>
        </div>
        <label className="searchline">
          <Icon name="search" size={14} />
          <input value={store.settings.skillQuery} placeholder="搜索技能" aria-label="搜索技能" onChange={(event) => store.patch({ skillQuery: event.target.value })} />
        </label>
      </div>
      <div className="skill-grid">
        {visible.map((skill) => (
          <article className={skill.on ? 'skill' : 'skill off'} key={skill.id}>
            <header>
              <span className="ico"><Icon name={skill.icon} size={16} /></span>
              <div className="skill-title">
                <b>{skill.name}</b>
                <code>@{skill.handle}</code>
              </div>
              <Toggle label={skill.name} on={skill.on} onClick={() => store.toggleSkill(skill.id)} />
            </header>
            <p>{skill.desc}</p>
            <footer>
              <span>{skill.tags}</span>
              <span className="skill-meta">
                <span className="tag">{skillSource(skill.source)}</span>
                {skill.source === 'local' && <button type="button" onClick={() => store.removeSkill(skill.id)}>移除</button>}
              </span>
            </footer>
          </article>
        ))}
      </div>
      {visible.length === 0 && <p className="tree-note">这一栏还没有技能。可以导入一份，写清要模型怎么做。</p>}
      <div className="skill-section">
        <h3>工具权限</h3>
        <span>这些开关决定模型能不能使用对应能力</span>
      </div>
      <section className="panel">
        <Perm label="终端执行" desc="执行命令前始终请求确认" value={store.settings.shellPerm} options={['每次询问', '始终允许', '已关闭']} onChange={(shellPerm) => store.patch({ shellPerm })} />
        <Perm label="文件操作" desc="仅允许读写当前项目目录" value={store.settings.filePerm} options={['仅工作区', '工作区与子目录', '已关闭']} onChange={(filePerm) => store.patch({ filePerm })} />
        <Perm label="浏览器访问" desc="允许打开网页与读取页面内容" value={store.settings.browserPerm} options={['已关闭', '每次询问', '始终允许']} onChange={(browserPerm) => store.patch({ browserPerm })} />
      </section>
      <div className="actions">
        <label className="row"><input type="checkbox" checked={store.settings.allowLocalSkills} onChange={() => store.patch({ allowLocalSkills: !store.settings.allowLocalSkills })} /> 允许技能在本地运行</label>
        <button className="linkish grow" type="button" onClick={() => store.go({ name: 'settings', tab: 'privacy' })}>了解权限与工作方式</button>
      </div>
      {adding && (
        <Modal title="导入技能" onClose={() => setAdding(false)}>
          <label className="field">名称<input value={name} placeholder="例如 接口说明" onChange={(event) => setName(event.target.value)} /></label>
          <label className="field">一句话说明<input value={desc} placeholder="对话里 @ 这个名字时会看到" onChange={(event) => setDesc(event.target.value)} /></label>
          <label className="field">具体做法<textarea value={body} placeholder="写下要模型遵守的步骤。这段会在 @ 之后发给模型。" onChange={(event) => setBody(event.target.value)} /></label>
          <div className="actions">
            <button className="btn" type="button" onClick={() => setAdding(false)}>取消</button>
            <button className="btn primary" type="button" onClick={() => { if (store.addSkill(name, desc, body)) { setAdding(false); setName(''); setDesc(''); setBody('') } }}>导入</button>
          </div>
        </Modal>
      )}
    </>
  )
}

function Perm({ label, desc, value, options, onChange }: { label: string; desc: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <div className="set-row">
      <div><b>{label}</b><p>{desc}</p></div>
      <select className="selectish" value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </div>
  )
}

function Privacy() {
  const store = useStore()
  const [confirm, setConfirm] = useState(false)
  return (
    <>
      <h2>隐私与安全</h2>
      <p className="lede">明确数据去向，掌控每一次授权与执行。</p>
      <div className="callout"><Icon name="shield" /><div><b>本地优先，授权可见</b><p>项目与历史保存在本机；调用远程模型时，仅发送任务所需的上下文。</p></div></div>
      <h3 style={{ fontSize: 14, margin: '8px 0' }}>执行安全</h3>
      <section className="panel">
        <div className="set-row">
          <div><b>安全沙箱</b><p>在隔离环境中运行命令，限制对系统资源的访问。</p></div>
          <Toggle label="安全沙箱" on={store.settings.sandbox} onClick={() => store.patch({ sandbox: !store.settings.sandbox })} />
        </div>
        <div className="set-row">
          <div><b>高风险操作确认</b><p>删除文件、安装依赖或访问工作区外路径前，始终询问。</p></div>
          <Toggle label="高风险操作确认" on={store.settings.confirmRisk} onClick={() => store.patch({ confirmRisk: !store.settings.confirmRisk })} />
        </div>
      </section>
      <h3 style={{ fontSize: 14, margin: '16px 0 8px' }}>数据与隐私</h3>
      <section className="panel">
        <div className="set-row">
          <div><b>保存任务历史</b><p>历史保存在本地磁盘，超过保留时限后自动清理。</p></div>
          <select className="selectish" value={store.settings.history} aria-label="保存任务历史" onChange={(event) => store.patch({ history: event.target.value })}>
            <option>保留 7 天</option>
            <option>保留 30 天</option>
            <option>永久保留</option>
          </select>
        </div>
        <div className="set-row">
          <div><b>分享匿名诊断信息</b><p>帮助改进稳定性。不包含对话、项目内容或密钥。</p></div>
          <Toggle label="分享匿名诊断信息" on={store.settings.shareDiag} onClick={() => store.patch({ shareDiag: !store.settings.shareDiag })} />
        </div>
        <div className="set-row">
          <div><b>缓存与存储</b><p>缓存 14 MB · 项目与历史 114 MB</p></div>
          <button className="btn" type="button" onClick={() => store.notify('缓存已清理')}>清理缓存</button>
        </div>
      </section>
      <section className="panel warn">
        <div className="set-row">
          <div><b>清空全部本地数据</b><p>移除任务历史、项目索引与本地配置。不会删除项目源文件。此操作无法撤销。</p></div>
          <button className="btn danger" type="button" onClick={() => setConfirm(true)}>清空数据</button>
        </div>
      </section>
      <div className="actions">
        <span className="row"><Icon name="check" size={14} /> 本地数据已加密</span>
        <button className="linkish grow" type="button" onClick={() => store.notify('隐私说明：数据默认留在本机')}>查看隐私声明</button>
      </div>
      {confirm && (
        <Modal title="清空全部本地数据" onClose={() => setConfirm(false)}>
          <p className="lede">任务历史和本机配置会被移除。项目文件夹本身会留在磁盘上。</p>
          <div className="actions">
            <button className="btn" type="button" onClick={() => setConfirm(false)}>取消</button>
            <button className="btn danger" type="button" onClick={() => { setConfirm(false); store.clearLocal() }}>清空数据</button>
          </div>
        </Modal>
      )}
    </>
  )
}

function Shortcuts() {
  const store = useStore()
  const mod = store.settings.shortcutPlatform === 'Windows' ? 'Ctrl' : '⌘'
  const query = store.settings.shortcutQuery.trim().toLowerCase()
  const groups = shortcuts.map((group) => ({
    ...group,
    items: group.items.filter((item) => !query || item.name.toLowerCase().includes(query) || item.keys.join(' ').toLowerCase().includes(query)),
  })).filter((group) => group.items.length > 0)
  const count = groups.reduce((sum, group) => sum + group.items.length, 0)
  return (
    <>
      <div className="row-between">
        <div><h2>快捷键</h2><p className="lede">少一点切换，多一点专注。单击组合键即可自定义。</p></div>
        <select className="selectish" value={store.settings.shortcutPlatform} aria-label="平台" onChange={(event) => store.patch({ shortcutPlatform: event.target.value as 'macOS' | 'Windows' })}>
          <option>macOS</option>
          <option>Windows</option>
        </select>
      </div>
      <label className="searchline box">
        <Icon name="search" size={15} />
        <input value={store.settings.shortcutQuery} placeholder="搜索操作名称或快捷键" onChange={(event) => store.patch({ shortcutQuery: event.target.value })} />
      </label>
      <p className="faint" style={{ textAlign: 'right', margin: '8px 0' }}>{count} 个操作</p>
      {groups.map((group) => (
        <section className="shortcut-group" key={group.group}>
          <h3>{group.group}</h3>
          {group.items.map((item) => (
            <div className="shortcut" key={item.name}>
              <span>{item.name}</span>
              <Keys keys={item.keys} mod={mod} />
            </div>
          ))}
        </section>
      ))}
      <div className="actions">
        <span className="legend"><span>{mod === 'Ctrl' ? 'Ctrl Control' : '⌘ Command'}</span><span>⇧ Shift</span><span>⏎ Return</span></span>
        <button className="btn" style={{ marginLeft: 'auto' }} type="button" onClick={() => { store.patch({ shortcutQuery: '', shortcutPlatform: shortcutPlatformFromHost() }); store.notify('已恢复默认快捷键') }}>恢复默认</button>
      </div>
    </>
  )
}

function About() {
  const store = useStore()
  return (
    <>
      <h2>关于 vecarbon</h2>
      <p className="lede">一个专注于将想法变成行动的 AI 工作空间。</p>
      <section className="panel about-hero">
        <span className="mark"><Logo /></span>
        <div>
          <b style={{ fontSize: 18 }}>vecarbon harness</b>
          <p className="help">让想法，成为下一步。</p>
          <div className="ver"><span>版本 0.1.8</span><span className="badge">已是最新</span></div>
          <p className="help">运行环境 · {runtimeLabel()}</p>
        </div>
        <button className="btn grow" type="button" onClick={() => store.notify('已是最新版本')}><Icon name="refresh" size={14} /> 检查更新</button>
      </section>
      <div className="about-grid">
        <article className="panel">
          <h3>这一版的新变化 <span className="faint">v0.1.8</span></h3>
          <ul>{changelog.map((item) => <li key={item}>{item}</li>)}</ul>
          <button className="linkish" type="button" onClick={() => store.notify('更新记录就是上面这三条')}>查看完整更新记录 <Icon name="external" size={12} /></button>
        </article>
        <article className="panel">
          <h3>支持与资源 <span className="faint">了解核心功能与常见问题</span></h3>
          {resources.map((item) => (
            <button className="resource" type="button" key={item.name} onClick={() => store.notify(item.desc)}>
              <span><b>{item.name}</b><small>{item.desc}</small></span>
              <Icon name="external" size={13} />
            </button>
          ))}
        </article>
      </div>
      <section className="panel">
        <div className="set-row">
          <div><b>自动检查更新</b><p>新版本可用时提示你，安装前始终确认。</p></div>
          <Toggle label="自动检查更新" on={store.settings.autoUpdate} onClick={() => store.patch({ autoUpdate: !store.settings.autoUpdate })} />
        </div>
        <div className="set-row">
          <div><b>诊断信息</b><p>遇到问题时，复制应用版本与运行环境信息以便排查。不包含对话、对话或项目内容。</p></div>
          <button className="btn" type="button" onClick={() => { void navigator.clipboard?.writeText(`vecarbon harness 0.1.8\n${runtimeLabel()}`); store.notify('已复制诊断信息') }}><Icon name="copy" size={14} /> 复制诊断信息</button>
        </div>
      </section>
      <div className="legal">
        <span>© 2026 vecarbon</span>
        <button type="button" onClick={() => store.notify('隐私政策：数据默认留在本机')}>隐私政策</button>
        <button type="button" onClick={() => store.notify('服务条款尚未在此版本中展开')}>服务条款</button>
      </div>
    </>
  )
}
