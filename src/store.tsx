import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  defaultSettings,
  modeReply,
  seedMcp,
  seedProjects,
  seedProviders,
  seedSkills,
  seedTasks,
  workModes,
  type McpServer,
  type PreviewTab,
  type Project,
  type Provider,
  type Route,
  type Settings,
  type SettingsTab,
  type Skill,
  type Task,
  type WorkMode,
} from './data'

const SETTINGS_KEY = 'vecarbon-harmess-settings'
const DATA_KEY = 'vecarbon-harmess-data'

type Persisted = {
  tasks: Task[]
  projects: Project[]
  providers: Provider[]
  mcp: McpServer[]
  skills: Skill[]
}

type Store = {
  route: Route
  go: (route: Route) => void
  tasks: Task[]
  projects: Project[]
  providers: Provider[]
  mcp: McpServer[]
  skills: Skill[]
  settings: Settings
  patch: (partial: Partial<Settings>) => void
  resetSettings: () => void
  sidebar: boolean
  toggleSidebar: () => void
  searchOpen: boolean
  setSearchOpen: (open: boolean) => void
  previewTab: PreviewTab
  setPreviewTab: (tab: PreviewTab) => void
  toast: string | null
  notify: (message: string) => void
  composer: string
  setComposer: (value: string) => void
  composerFocus: number
  focusComposer: () => void
  workspace: string
  setWorkspace: (value: string) => void
  workspacesOpen: boolean
  setWorkspacesOpen: (open: boolean) => void
  createTask: (prompt: string) => void
  reply: (taskId: string, text: string) => void
  setMode: (mode: WorkMode) => void
  cycleMode: () => void
  buildPlan: (taskId: string, index: number) => void
  createProject: (name: string, desc: string) => void
  updateProvider: (id: string, partial: Partial<Provider>) => void
  addProvider: () => void
  testProvider: (id: string) => void
  addMcp: (name: string, command: string) => void
  toggleSkill: (id: string) => void
  addSkill: (name: string, desc: string) => void
  chooseDirectory: () => Promise<void>
  clearLocal: () => void
  newTaskOpen: boolean
  setNewTaskOpen: (open: boolean) => void
  startInProject: (project: { name: string; desc: string; path?: string; tags: string[] }) => void
  sideView: 'explorer' | 'tasks'
  setSideView: (view: 'explorer' | 'tasks') => void
  editor: { root: string; path: string } | null
  openEditor: (file: { root: string; path: string }) => void
  closeEditor: () => void
}

const Ctx = createContext<Store | null>(null)

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return defaultSettings
    return { ...defaultSettings, ...JSON.parse(raw) }
  } catch {
    return defaultSettings
  }
}

function loadData(): Persisted {
  try {
    const raw = localStorage.getItem(DATA_KEY)
    if (!raw) return { tasks: seedTasks, projects: seedProjects, providers: seedProviders, mcp: seedMcp, skills: seedSkills }
    const parsed = JSON.parse(raw) as Partial<Persisted>
    return {
      tasks: parsed.tasks?.length ? parsed.tasks : seedTasks,
      projects: parsed.projects?.length ? parsed.projects : seedProjects,
      providers: parsed.providers?.length ? parsed.providers : seedProviders,
      mcp: parsed.mcp?.length ? parsed.mcp : seedMcp,
      skills: parsed.skills?.length ? parsed.skills : seedSkills,
    }
  } catch {
    return { tasks: seedTasks, projects: seedProjects, providers: seedProviders, mcp: seedMcp, skills: seedSkills }
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const booted = sessionStorage.getItem('vecarbon-booted') === '1'
  const initial = useMemo(loadData, [])
  const [route, setRoute] = useState<Route>(booted ? { name: 'home' } : { name: 'splash' })
  const [tasks, setTasks] = useState(initial.tasks)
  const [projects, setProjects] = useState(initial.projects)
  const [providers, setProviders] = useState(initial.providers)
  const [mcp, setMcp] = useState(initial.mcp)
  const [skills, setSkills] = useState(initial.skills)
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [sidebar, setSidebar] = useState(true)
  const [searchOpen, setSearchOpen] = useState(false)
  const [previewTab, setPreviewTab] = useState<PreviewTab>('preview')
  const [toast, setToast] = useState<string | null>(null)
  const [composer, setComposer] = useState('')
  const [composerFocus, setComposerFocus] = useState(0)
  const [workspace, setWorkspace] = useState('个人工作区')
  const [workspacesOpen, setWorkspacesOpen] = useState(false)
  const [newTaskOpen, setNewTaskOpen] = useState(false)
  const [sideView, setSideView] = useState<'explorer' | 'tasks'>('explorer')
  const [editor, setEditor] = useState<{ root: string; path: string } | null>(null)

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  }, [settings])

  useEffect(() => {
    const payload: Persisted = { tasks, projects, providers, mcp, skills }
    localStorage.setItem(DATA_KEY, JSON.stringify(payload))
  }, [tasks, projects, providers, mcp, skills])

  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === 'dark'
        || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings.theme])

  useEffect(() => {
    if (window.vecarbon) document.documentElement.dataset.desktop = '1'
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 2200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const patch = (partial: Partial<Settings>) => setSettings((current) => ({ ...current, ...partial }))

  const notify = (message: string) => setToast(message)

  const go = (next: Route) => {
    setEditor(null)
    setRoute(next)
    setWorkspacesOpen(false)
    if (next.name !== 'splash') sessionStorage.setItem('vecarbon-booted', '1')
  }

  const createTask = (prompt: string) => {
    const text = prompt.trim()
    if (!text) {
      notify('先写下一句你想完成的事')
      return
    }
    if (settings.workMode === 'agent' && text.includes('作品集')) {
      setComposer('')
      go({ name: 'task', id: 'portfolio' })
      return
    }
    const id = `t-${Date.now()}`
    const title = text.length > 18 ? `${text.slice(0, 18)}…` : text
    const mode = settings.workMode
    const task: Task = {
      id,
      title,
      project: 'draft',
      group: 'today',
      mode,
      status: mode === 'ask' || mode === 'agent' ? 'done' : 'running',
      messages: [
        { role: 'user', text },
        modeReply(mode),
      ],
    }
    setTasks((current) => [task, ...current])
    setComposer('')
    go({ name: 'task', id })
  }

  const reply = (taskId: string, text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    setTasks((current) => current.map((task) => task.id === taskId
      ? {
          ...task,
          messages: [
            ...task.messages,
            { role: 'user', text: trimmed },
            modeReply(settings.workMode),
          ],
        }
      : task))
    setComposer('')
  }

  const setMode = (workMode: WorkMode) => patch({ workMode })

  const cycleMode = () => setSettings((current) => {
    const index = workModes.findIndex((mode) => mode.id === current.workMode)
    const next = workModes[(index + 1) % workModes.length]
    return { ...current, workMode: next.id }
  })

  const buildPlan = (taskId: string, index: number) => {
    setTasks((current) => current.map((task) => {
      if (task.id !== taskId) return task
      return {
        ...task,
        mode: 'agent',
        status: 'done',
        messages: [
          ...task.messages.map((message, messageIndex) => messageIndex === index ? { ...message, built: true } : message),
          { role: 'assistant' as const, text: '已按计划开始。我会在本地工作区里改文件，并把可以检查的结果留在这次任务中。' },
        ],
      }
    }))
    patch({ workMode: 'agent' })
  }

  const createProject = (name: string, desc: string) => {
    const slug = name.trim().toLowerCase().replace(/\s+/g, '-')
    if (!slug) return
    setProjects((current) => [{
      id: slug,
      name: slug,
      desc: desc.trim() || '新建的本地项目',
      tags: ['本地'],
      tasks: 0,
      time: '刚刚',
    }, ...current])
    notify('项目已创建在本机')
  }

  const startInProject = ({ name, desc, path: folder, tags }: { name: string; desc: string; path?: string; tags: string[] }) => {
    const label = name.trim()
    const base = label.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'project'
    setProjects((current) => {
      const existing = folder ? current.find((item) => item.path === folder) : undefined
      if (existing) {
        return current.map((item) => item.id === existing.id ? { ...item, name: label, desc, path: folder, time: '刚刚' } : item)
      }
      const id = current.some((item) => item.id === base) ? `${base}-${Date.now()}` : base
      return [{ id, name: label, desc, tags, tasks: 0, time: '刚刚', path: folder }, ...current]
    })
    if (folder) patch({ workspaceDir: folder })
    setWorkspace(label)
    setNewTaskOpen(false)
    setComposer('')
    go({ name: 'home' })
    setComposerFocus((n) => n + 1)
    notify(`任务将在 ${label} 中开始`)
  }

  const updateProvider = (id: string, partial: Partial<Provider>) => {
    setProviders((current) => current.map((item) => item.id === id ? { ...item, ...partial } : item))
  }

  const addProvider = () => {
    const id = `custom-${Date.now()}`
    setProviders((current) => [...current, {
      id,
      name: '自定义服务',
      status: '未连接',
      desc: '填写兼容 OpenAI 的接口地址后即可测试连接。',
      base: 'https://',
      secret: '',
      model: '自定义模型',
      connected: false,
    }])
    patch({ providerId: id })
  }

  const testProvider = (id: string) => {
    setProviders((current) => current.map((item) => item.id === id
      ? { ...item, connected: true, status: item.local ? '本地服务 · 已连接' : '已连接' }
      : item))
    notify(id === 'ollama' ? '已连上本地模型' : '连接成功')
  }

  const addMcp = (name: string, command: string) => {
    const id = `mcp-${Date.now()}`
    setMcp((current) => [...current, {
      id,
      name: name.trim() || '未命名服务',
      transport: '本地',
      via: 'stdio',
      tools: [],
      connected: false,
      command: command.trim(),
      dir: settings.workspaceDir,
      blurb: '新添加的连接，尚未暴露工具。',
    }])
    patch({ mcpId: id })
    notify('连接已添加')
  }

  const toggleSkill = (id: string) => {
    setSkills((current) => current.map((skill) => skill.id === id ? { ...skill, on: !skill.on } : skill))
  }

  const addSkill = (name: string, desc: string) => {
    const id = `skill-${Date.now()}`
    setSkills((current) => [...current, {
      id,
      name: name.trim() || '未命名技能',
      desc: desc.trim() || '从本机导入的技能。',
      tags: '本地导入',
      icon: 'book',
      on: true,
      local: true,
    }])
    notify('技能已导入')
  }

  const chooseDirectory = async () => {
    if (window.vecarbon?.pickDirectory) {
      const dir = await window.vecarbon.pickDirectory()
      if (dir) patch({ workspaceDir: dir })
      return
    }
    notify('在桌面应用里可以选择本机文件夹')
  }

  const clearLocal = () => {
    localStorage.removeItem(DATA_KEY)
    localStorage.removeItem(SETTINGS_KEY)
    setTasks(seedTasks)
    setProjects(seedProjects)
    setProviders(seedProviders)
    setMcp(seedMcp)
    setSkills(seedSkills)
    setSettings(defaultSettings)
    notify('本地数据已清空')
    go({ name: 'home' })
  }

  const value: Store = {
    route,
    go,
    tasks,
    projects,
    providers,
    mcp,
    skills,
    settings,
    patch,
    resetSettings: () => {
      setSettings(defaultSettings)
      notify('已恢复默认设置')
    },
    sidebar,
    toggleSidebar: () => setSidebar((open) => !open),
    searchOpen,
    setSearchOpen,
    previewTab,
    setPreviewTab,
    toast,
    notify,
    composer,
    setComposer,
    composerFocus,
    focusComposer: () => setComposerFocus((n) => n + 1),
    workspace,
    setWorkspace,
    workspacesOpen,
    setWorkspacesOpen,
    createTask,
    reply,
    setMode,
    cycleMode,
    buildPlan,
    createProject,
    updateProvider,
    addProvider,
    testProvider,
    addMcp,
    toggleSkill,
    addSkill,
    chooseDirectory,
    clearLocal,
    newTaskOpen,
    setNewTaskOpen,
    startInProject,
    sideView,
    setSideView,
    editor,
    openEditor: setEditor,
    closeEditor: () => setEditor(null),
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const store = useContext(Ctx)
  if (!store) throw new Error('store missing')
  return store
}

export function openSettings(tab: SettingsTab): Route {
  return { name: 'settings', tab }
}
