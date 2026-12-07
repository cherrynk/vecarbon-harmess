import { useEffect, useRef, useState } from 'react'
import { extensionsApi, workspaceRoot } from '../extensions'
import { Icon } from '../icons'
import { useStore } from '../store'
import { Toggle } from '../ui'
import type { ExtensionAction, GalleryExtension, InstalledExtension } from '../vite-env'

export function ExtensionsSettings() {
  const store = useStore()
  const [installed, setInstalled] = useState<InstalledExtension[]>([])
  const [bundled, setBundled] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GalleryExtension[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const reload = async () => {
    const workspace = await workspaceRoot(store.settings.workspaceDir)
    const listed = await extensionsApi.list()
    if (!listed.ok) {
      setError(listed.error || '没有读到已安装的扩展')
      return
    }
    setBundled(Boolean(listed.bundled))
    setInstalled(listed.extensions || [])
    if (workspace) {
      const synced = await extensionsApi.sync(workspace)
      if (synced.extensions) setInstalled(synced.extensions)
    }
  }

  useEffect(() => { void reload() }, [store.settings.workspaceDir])

  const run = async (key: string, action: (workspace: string) => Promise<{ ok: boolean; extensions?: InstalledExtension[]; error?: string }>) => {
    setBusy(key)
    setError('')
    const workspace = await workspaceRoot(store.settings.workspaceDir)
    const result = await action(workspace)
    setBusy('')
    if (!result.ok) {
      setError(result.error || '没有完成')
      return
    }
    if (result.extensions) setInstalled(result.extensions)
    else await reload()
  }

  const search = async () => {
    const text = query.trim()
    if (!text) return
    setBusy('search')
    setError('')
    const result = await extensionsApi.search(text)
    setBusy('')
    if (!result.ok) {
      setError(result.error || '没有搜到扩展')
      return
    }
    setResults(result.results || [])
  }

  const [picked, setPicked] = useState('')
  const shown = installed.some((item) => item.id === picked) ? picked : (installed[0]?.id || '')

  return (
    <div className="ext-page">
      <div className="ext-main">
        <header className="ext-page-head">
          <div>
            <h2>扩展</h2>
            <p>安装与管理 VS Code 扩展，为你的工作区添加更多能力。</p>
          </div>
          <button className="ext-ghost" type="button" disabled={busy === 'vsix'} onClick={() => void run('vsix', () => extensionsApi.installVsix())}>安装 .vsix</button>
        </header>
        <form className="ext-searchbar" onSubmit={(event) => { event.preventDefault(); void search() }}>
          <label>
            <Icon name="search" size={16} />
            <input value={query} placeholder="搜索扩展，例如 prettier" onChange={(event) => setQuery(event.target.value)} />
            <button className="ext-search-btn" type="submit" disabled={busy === 'search'}>{busy === 'search' ? '搜索中' : '搜索'}</button>
          </label>
          <span>搜索 Visual Studio Marketplace</span>
        </form>
        {error && <p className="failure">{error}</p>}
        {bundled && (
          <article className="ext-bundled">
            <Icon name="bolt" size={20} />
            <div>
              <b>vecarbon 自带扩展</b>
              <p>把项目里的扩展装进 harness，用来看任务面板和文件修改颜色。</p>
            </div>
            <button className="ext-search-btn" type="button" disabled={busy === 'bundled'} onClick={() => void run('bundled', (workspace) => extensionsApi.installBundled(workspace))}>
              {busy === 'bundled' ? '安装中' : '安装'}
            </button>
          </article>
        )}
        <section className="ext-block">
          <header>
            <b>已安装</b>
            <span className="ext-count">{installed.length}</span>
            <small className="ext-aside">停用后不再加载，移除会从本机删除这份扩展。</small>
          </header>
          {installed.length === 0 && <p className="ext-empty">还没有安装扩展。</p>}
          {installed.map((item) => (
            <article className={item.id === shown ? 'ext-row on' : 'ext-row'} key={item.id} onClick={() => setPicked(item.id)}>
              <i className={item.id.startsWith('vecarbon.') ? 'tint' : ''}><Icon name={extensionIcon(item)} size={18} /></i>
              <div>
                <b>{item.name}</b>
                <small>{item.publisher} · v{item.version}</small>
                <p>{item.description}</p>
              </div>
              <div className="ext-row-side">
                <em className={item.error ? 'bad' : item.running ? 'run' : ''}>{statusText(item)}</em>
                <Toggle label={`${item.enabled ? '停用' : '启用'} ${item.name}`} on={item.enabled} onClick={() => void run(item.id, (workspace) => extensionsApi.enable(item.id, !item.enabled, workspace))} />
                <button type="button" onClick={(event) => { event.stopPropagation(); void run(`remove:${item.id}`, (workspace) => extensionsApi.remove(item.id, workspace)) }}>移除</button>
              </div>
            </article>
          ))}
        </section>
        <section className="ext-block market">
          <header>
            <b>扩展市场</b>
            <small>{query.trim() ? `“${query.trim()}” 的搜索结果` : '输入关键词后搜索'}</small>
            <span className="ext-aside">Visual Studio Marketplace</span>
          </header>
          {results.map((item) => {
            const have = installed.some((row) => row.id === item.id)
            return (
              <article className="ext-market" key={item.id}>
                <i><Icon name={/mysql|postgres|sqlite|redis/i.test(item.name) ? 'folder' : 'layout'} size={18} /></i>
                <div>
                  <b>{item.name}</b>
                  <small>{item.publisher}{item.installs ? ` · ${formatCount(item.installs)} 次安装` : ''}</small>
                  <p>{item.description}</p>
                </div>
                <button className={have ? 'ext-ghost' : 'ext-search-btn'} type="button" disabled={have || busy === item.id} onClick={() => void run(item.id, (workspace) => extensionsApi.install(item.publisher, item.id.slice(item.publisher.length + 1), workspace))}>
                  {have ? '已安装' : busy === item.id ? '安装中' : '安装'}
                </button>
              </article>
            )
          })}
        </section>
      </div>
      <ExtensionOps installed={installed} focus={shown} />
    </div>
  )
}

function extensionIcon(item: InstalledExtension) {
  if (item.id.startsWith('vecarbon.')) return 'bolt' as const
  if (/mysql|driver|postgres|sqlite|redis/i.test(`${item.name} ${item.id}`)) return 'folder' as const
  return 'layout' as const
}

function statusText(item: InstalledExtension) {
  if (!item.enabled) return '已停用'
  if (item.error) return '依赖异常'
  return item.running ? '运行中' : '已启用'
}

function formatCount(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`
  return String(value)
}

const hostViews = new Set(['vecarbon.chat', 'vecarbon.changes'])

function extensionBlurb(item: InstalledExtension) {
  if (item.id === 'vecarbon.vecarbon') return '没有侧栏标签。改过的文件在资源管理器里看，颜色由这个扩展标出。'
  return '没有侧栏标签。'
}

function ExtensionOps({ installed, focus }: { installed: InstalledExtension[]; focus: string }) {
  const [actions, setActions] = useState<Record<string, ExtensionAction[]>>({})
  useEffect(() => extensionsApi.subscribe((event) => {
    if (event.t !== 'extension-actions') return
    const next: Record<string, ExtensionAction[]> = {}
    for (const view of event.views || []) next[view.id] = view.actions || []
    setActions(next)
  }), [])
  const list = [...installed.filter((item) => item.id === focus), ...installed.filter((item) => item.id !== focus && item.enabled)]
  return (
    <aside className="ext-ops">
      {list.length === 0 && <p className="ext-empty">安装扩展后，视图和操作会出现在这里。</p>}
      {list.map((item) => {
        const views = item.views.filter((view) => !hostViews.has(view.id))
        return (
          <section key={item.id}>
            {views.length > 0 && (
              <header>
                <div>
                  <b>{item.name}</b>
                  <small>{item.id}</small>
                </div>
                <span>扩展视图</span>
              </header>
            )}
            {item.error && (
              <div className="ext-warn">
                <b>依赖异常</b>
                <p>{item.error}</p>
              </div>
            )}
            {views.map((view) => (
              <OpsView key={view.id} id={view.id} name={plainViewName(view.name)} actions={actions[view.id] || []} />
            ))}
            {item.enabled && views.length === 0 && (
              <p className="ext-ops-note"><Icon name={item.id.startsWith('vecarbon.') ? 'bolt' : 'layout'} size={14} /> <span><b>{item.name}</b><small>{item.id}</small>{extensionBlurb(item)}</span></p>
            )}
          </section>
        )
      })}
    </aside>
  )
}

function OpsView({ id, name, actions }: { id: string; name: string; actions: ExtensionAction[] }) {
  const [items, setItems] = useState<{ id: string; label: string }[]>([])
  useEffect(() => {
    let cancel = false
    void extensionsApi.tree(id).then((result) => {
      if (!cancel && result.ok) setItems((result.items || []).map((item) => ({ id: item.id, label: item.label })))
    })
    const onRefresh = () => {
      void extensionsApi.tree(id).then((result) => {
        if (result.ok) setItems((result.items || []).map((item) => ({ id: item.id, label: item.label })))
      })
    }
    window.addEventListener('vecarbon-tree-refresh', onRefresh)
    return () => {
      cancel = true
      window.removeEventListener('vecarbon-tree-refresh', onRefresh)
    }
  }, [id])
  const chips = actions.length >= 3 ? actions.slice(0, 2) : []
  const trailing = actions.length === 1 || actions.length >= 3 ? actions.slice(actions.length >= 3 ? 2 : 0) : []
  const row = actions.length === 2 ? actions : []
  const run = (command: string) => void extensionsApi.message('__command__', { command })
  return (
    <div className="ext-ops-view">
      <header>
        <b>{name}</b>
        {trailing.map((action) => (
          <button key={action.command} type="button" onClick={() => run(action.command)}>{actionTitles[action.command] || action.title}</button>
        ))}
      </header>
      {chips.length > 0 && (
        <div className="ext-chips">
          {chips.map((action) => (
            <button key={action.command} type="button" onClick={() => run(action.command)}>{actionTitles[action.command] || action.title}</button>
          ))}
        </div>
      )}
      {row.length > 0 && (
        <div className="ext-ops-links">
          {row.map((action) => (
            <button key={action.command} type="button" onClick={() => run(action.command)}>{actionTitles[action.command] || action.title}</button>
          ))}
        </div>
      )}
      {items.length === 0 && <p>还没有内容。</p>}
      {items.map((item) => <p key={item.id}>{item.label}</p>)}
    </div>
  )
}

export function ExtensionPane() {
  const store = useStore()
  const [note, setNote] = useState('安装、搜索和每个扩展的操作都在右侧页面。')

  useEffect(() => {
    if (store.route.name === 'home') store.go({ name: 'settings', tab: 'extensions' })
  }, [])

  useEffect(() => {
    let cancel = false
    const load = async () => {
      const workspace = await workspaceRoot(store.settings.workspaceDir)
      const synced = await extensionsApi.sync(workspace)
      if (cancel) return
      const installed = synced.extensions || []
      setNote(installed.length ? '安装、搜索和每个扩展的操作都在右侧页面。' : '还没有安装扩展。')
    }
    void load()
    return () => { cancel = true }
  }, [store.settings.workspaceDir])

  return (
    <div className="ext-pane">
      <div className="explorer-head">
        <b>扩展</b>
        <button className="icon-btn" type="button" aria-label="管理扩展" onClick={() => store.go({ name: 'settings', tab: 'extensions' })}><Icon name="settings" size={14} /></button>
      </div>
      <p className="tree-note">{note}</p>
      <button className="btn ext-manage" type="button" onClick={() => store.go({ name: 'settings', tab: 'extensions' })}>安装和管理</button>
    </div>
  )
}

const viewTitles: Record<string, string> = {
  Connections: '连接',
  Bookmarks: '书签',
  'Query History': '查询历史',
  Messages: '消息',
}

function plainViewName(name: string) {
  const split = name.split(' · ')
  const title = split[split.length - 1] || name
  return viewTitles[title] || title
}

const actionTitles: Record<string, string> = {
  'sqltools.openAddConnectionScreen': '新建连接',
  'sqltools.newSqlFile': '新建查询',
  'sqltools.refreshTree': '刷新',
  'sqltools.clearBookmarks': '清空书签',
  'sqltools.clearHistory': '清空历史',
  'sqltools.bookmarkSelection': '收藏所选查询',
}

function ViewActions({ actions }: { actions: ExtensionAction[] }) {
  if (!actions.length) return null
  return (
    <div className="ext-actions">
      {actions.map((action) => (
        <button key={action.command} className="ext-action" type="button" onClick={() => void extensionsApi.message('__command__', { command: action.command })}>
          {actionTitles[action.command] || action.title}
        </button>
      ))}
    </div>
  )
}

function WebviewSlot({ id, name, actions }: { id: string; name: string; actions: ExtensionAction[] }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [page, setPage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let cancel = false
    void extensionsApi.resolve(id).then((result) => {
      if (cancel) return
      if (!result.ok || !result.url) setError(result.error || '视图没有打开')
      else setPage(`${result.url}${result.url.includes('?') ? '&' : '?'}fresh=${Date.now()}`)
    })
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      void extensionsApi.message(id, event.data)
    }
    window.addEventListener('message', onMessage)
    const stop = extensionsApi.subscribe((event) => {
      if (event.t === 'webview-post' && event.viewId === id) frame.current?.contentWindow?.postMessage(event.message, '*')
    })
    return () => {
      cancel = true
      window.removeEventListener('message', onMessage)
      stop()
    }
  }, [id])
  return (
    <section className="ext-view web">
      <header>{name}</header>
      <ViewActions actions={actions} />
      {error && <p className="tree-note">{error}</p>}
      {page && (
        <iframe
          ref={frame}
          title={name}
          src={page}
        />
      )}
    </section>
  )
}

function TreeSlot({ id, name, actions }: { id: string; name: string; actions: ExtensionAction[] }) {
  const store = useStore()
  const [items, setItems] = useState<{ id: string; label: string; description: string; collapsible: boolean; path: string; depth: number; open: boolean }[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let cancel = false
    void extensionsApi.tree(id).then((result) => {
      if (cancel) return
      if (!result.ok) setError(result.error || '没有读到这个视图')
      else setItems((result.items || []).map((item) => ({ ...item, depth: 0, open: false })))
    })
    return () => { cancel = true }
  }, [id])

  const toggle = async (item: { id: string; depth: number; open: boolean }, index: number) => {
    if (item.open) {
      setItems((current) => current.filter((row, rowIndex) => rowIndex <= index || row.depth <= item.depth).map((row) => row.id === item.id ? { ...row, open: false } : row))
      return
    }
    const result = await extensionsApi.tree(id, item.id)
    const children = (result.items || []).map((child) => ({ ...child, depth: item.depth + 1, open: false }))
    setItems((current) => {
      const next = current.map((row) => row.id === item.id ? { ...row, open: true } : row)
      next.splice(index + 1, 0, ...children)
      return next
    })
  }

  const reload = () => {
    void extensionsApi.tree(id).then((result) => {
      if (!result.ok) setError(result.error || '没有读到这个视图')
      else {
        setError('')
        setItems((result.items || []).map((item) => ({ ...item, depth: 0, open: false })))
      }
    })
  }

  useEffect(() => {
    const onRefresh = () => reload()
    window.addEventListener('vecarbon-tree-refresh', onRefresh)
    return () => window.removeEventListener('vecarbon-tree-refresh', onRefresh)
  }, [id])

  return (
    <section className="ext-view tree">
      <header>{name}</header>
      <ViewActions actions={actions} />
      {error && <p className="tree-note">{error}</p>}
      {!error && items.length === 0 && <p className="tree-note">还没有内容。</p>}
      {items.map((item, index) => (
        <button
          key={item.id}
          className="tree-row"
          type="button"
          style={{ paddingLeft: 8 + item.depth * 14 }}
          onClick={() => {
            if (item.collapsible) void toggle(item, index)
            else if (item.path) {
              void workspaceRoot(store.settings.workspaceDir).then((root) => store.openEditor({ root: root || item.path, path: item.path }))
            }
          }}
        >
          <span className="twist">{item.collapsible ? <Icon name={item.open ? 'chevron' : 'right'} size={12} /> : null}</span>
          <span className="name">{item.label}</span>
          {item.description && <small className="git-mark">{item.description}</small>}
        </button>
      ))}
    </section>
  )
}

export function ExtensionScreen() {
  const frame = useRef<HTMLIFrameElement>(null)
  const [panel, setPanel] = useState<{ viewId: string; title: string; url: string } | null>(null)
  const panelRef = useRef(panel)
  panelRef.current = panel

  useEffect(() => extensionsApi.subscribe((event) => {
    if (event.t === 'panel' && event.viewId) {
      const viewId = event.viewId
      void extensionsApi.resolve(viewId).then((result) => {
        if (!result.ok || !result.url) return
        const join = result.url.includes('?') ? '&' : '?'
        setPanel({ viewId, title: event.title || '扩展', url: `${result.url}${join}fresh=${Date.now()}` })
      })
    }
    if (event.t === 'panel-close' && event.viewId && panelRef.current?.viewId === event.viewId) setPanel(null)
    if (event.t === 'webview-post' && event.viewId && panelRef.current?.viewId === event.viewId) {
      frame.current?.contentWindow?.postMessage(event.message, '*')
    }
  }), [])

  useEffect(() => {
    if (!panel) return
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      void extensionsApi.message(panel.viewId, event.data)
      window.dispatchEvent(new Event('vecarbon-tree-refresh'))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [panel])

  if (!panel) return null
  return (
    <div className="ext-screen" role="dialog" aria-label={panel.title}>
      <header>
        <b>{panel.title}</b>
        <button className="btn" type="button" onClick={() => setPanel(null)}>关闭</button>
      </header>
      <iframe ref={frame} title={panel.title} src={panel.url} />
    </div>
  )
}
