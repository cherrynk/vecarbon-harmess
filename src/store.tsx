import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  defaultSettings,
  modelChoice,
  modelChoices,
  seedMcp,
  seedProviders,
  workModes,
  type McpServer,
  type PreviewTab,
  type Project,
  type Provider,
  type Route,
  type Settings,
  type SettingsTab,
  type Skill,
  type SkillIcon,
  type Task,
  type WorkMode,
} from './data'
import { commandGate, isDevLaunch, isPortProbe, resolveInWorkspace, runAgent } from './agentLoop'
import { imageNote, isImageNote } from './chatImage'
import { devServerCommand, draftSkill, editableProjectFiles, matchedClasses, missingStacks, newProjectFolder, npmMissing, preferredFramework, projectSearchTerms, projectStartCommand, rankProjectFiles, rankReviewFiles, requestedStacks, scoreProjectFile, skillInstallUrl, wantsNewSkill, wantsStyleEdit, workspaceHasApp } from './fileChange'
import { citeLabel, expandTerminalCites, stripCites } from './terminalCite'
import { findInProject, listProjectFiles, localFiles } from './localFiles'
import { bundledSkills } from './skillCatalog'
import { expandSkills, mergeSkillList, savedLocalSkills, skillFromMarkdown, workspaceSkills } from './skillFiles'
import { chooseProjectFile, createFilesWithModel, editProjectWithModel, editWithModel, repairWithModel, reviewWithModel, summarizeMemory } from './modelEdit'
import { sessionAppend, sessionBind, sessionLatest, sessionMemory } from './sessionLog'
import { shortcutPlatformFromHost } from './platform'
import { Modal } from './ui'

const SETTINGS_KEY = 'vecarbon-harmess-settings'
const DATA_KEY = 'vecarbon-harmess-data'

async function probeConnection(payload: { base: string; secret: string; local?: boolean }) {
  if (window.vecarbon?.probeProvider) return window.vecarbon.probeProvider(payload)
  if (import.meta.env.DEV) {
    const response = await fetch('/__vecarbon/probe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return await response.json() as { ok: boolean; ms?: number; models?: string[]; error?: string }
  }
  return { ok: false, error: '当前窗口还不能测试连接。' }
}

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
  terminalOpen: boolean
  chatOpen: boolean
  chatMax: boolean
  toggleTerminal: () => void
  toggleChat: () => void
  toggleChatMax: () => void
  showTerminal: () => void
  workspace: string
  setWorkspace: (value: string) => void
  workspacesOpen: boolean
  setWorkspacesOpen: (open: boolean) => void
  createTask: (prompt: string, images?: string[]) => boolean
  reply: (taskId: string, text: string, images?: string[]) => boolean
  resend: (taskId: string, index: number) => Promise<boolean>
  setMode: (mode: WorkMode) => void
  cycleMode: () => void
  buildPlan: (taskId: string, index: number) => void
  createProject: (name: string, desc: string) => void
  updateProvider: (id: string, partial: Partial<Provider>) => void
  chooseModel: (label: string) => void
  addProvider: () => void
  testProvider: (id: string) => Promise<{ ok: boolean; ms?: number; models?: string[]; error?: string }>
  addMcp: (name: string, command: string) => void
  toggleSkill: (id: string) => void
  addSkill: (name: string, desc: string, body: string, extra?: { tags?: string; icon?: SkillIcon }) => boolean
  removeSkill: (id: string) => void
  chooseDirectory: () => Promise<void>
  clearLocal: () => void
  newTaskOpen: boolean
  setNewTaskOpen: (open: boolean) => void
  startInProject: (project: { name: string; desc: string; path?: string; tags: string[] }) => void
  openProject: (id: string) => void
  openProjectWindow: (id: string) => void
  openStartWindow: () => void
  sideView: 'explorer' | 'tasks' | 'extensions'
  setSideView: (view: 'explorer' | 'tasks' | 'extensions') => void
  editor: { root: string; path: string; untitled?: boolean; content?: string } | null
  editorTick: number
  openEditor: (file: { root: string; path: string; untitled?: boolean; content?: string }) => void
  closeEditor: () => void
  terminalLaunch: { id: number; cwd: string; command: string; fresh?: boolean } | null
  finishTerminalLaunch: (id: number) => void
  openTerminalAt: (cwd: string) => void
  livePreview: { url: string; title: string } | null
  projectChat: Task | null
  projectTasks: Task[]
  workspaceReady: boolean
  commandAsk: { command: string; reason: string } | null
  answerCommand: (ok: boolean) => void
  stopChat: () => void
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

const DEMO_TASK_IDS = new Set(['portfolio', 'prd', 'growth', 'auth', 'api', 'testbed'])
const DEMO_PROJECT_IDS = new Set(['portfolio-web', 'product-docs', 'growth-analysis', 'auth-service', 'design-system', 'automation-lab'])

function normalizeTask(raw: Partial<Task> & { id?: string }): Task | null {
  if (!raw.id || !raw.title || DEMO_TASK_IDS.has(raw.id)) return null
  const fromId = /^t-(\d{10,})$/.exec(raw.id)
  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : (fromId ? Number(fromId[1]) : Date.now())
  return {
    id: raw.id,
    title: raw.title,
    project: raw.project || '个人工作区',
    projectPath: typeof raw.projectPath === 'string' ? raw.projectPath : undefined,
    createdAt,
    status: raw.status === 'running' ? 'running' : 'done',
    mode: raw.mode,
    messages: Array.isArray(raw.messages) ? raw.messages : [],
  }
}

function sameProject(left: string, right: string) {
  const norm = (value: string) => value.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
  return Boolean(left) && Boolean(right) && norm(left) === norm(right)
}

function projectSlug(name: string) {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return base || 'project'
}

function mergeProjects(current: Project[], incoming: { name: string; desc: string; path: string; tags: string[] }[]) {
  let next = current
  for (const item of incoming) {
    const match = next.find((project) => project.path && sameProject(project.path, item.path))
    if (match) {
      next = next.map((project) => project.id === match.id ? { ...project, name: item.name, desc: item.desc || project.desc, path: item.path, time: '刚刚' } : project)
      continue
    }
    const base = projectSlug(item.name)
    const id = next.some((project) => project.id === base) ? `${base}-${Date.now()}` : base
    next = [{ id, name: item.name, desc: item.desc, tags: item.tags, tasks: 0, time: '刚刚', path: item.path }, ...next]
  }
  return next
}

function looksLikeAppFile(name: string) {
  return /^(package\.json|index\.html)$/i.test(name) || /\.(jsx|tsx|vue|py|go)$/i.test(name)
}

function newestTask(list: Task[], dir: string) {
  return list
    .filter((task) => task.projectPath && sameProject(task.projectPath, dir))
    .sort((a, b) => b.createdAt - a.createdAt)[0] || null
}

function mergeProviders(saved: Provider[] | undefined) {
  const list = saved?.length ? saved : seedProviders
  const ids = new Set(list.map((item) => item.id))
  return [...list, ...seedProviders.filter((item) => !ids.has(item.id))]
}

function loadData(): Persisted {
  const empty = { tasks: [] as Task[], projects: [] as Project[], providers: seedProviders, mcp: seedMcp, skills: [] as Skill[] }
  try {
    const raw = localStorage.getItem(DATA_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw) as Partial<Persisted>
    return {
      tasks: (parsed.tasks ?? []).map((task) => normalizeTask(task)).filter((task): task is Task => task !== null),
      projects: (parsed.projects ?? []).filter((project) => !(DEMO_PROJECT_IDS.has(project.id) && !project.path)),
      providers: mergeProviders(parsed.providers),
      mcp: parsed.mcp?.length ? parsed.mcp : seedMcp,
      skills: parsed.skills || [],
    }
  } catch {
    return empty
  }
}

let devPortCursor = 5273

async function reserveDevPort() {
  const start = devPortCursor
  const port = window.vecarbon?.freePort ? await window.vecarbon.freePort(start) : start
  const chosen = port || start
  devPortCursor = Math.min(65535, chosen + 1)
  return chosen
}

function waitForDevUrl(port: number, timeoutMs = 25000) {
  return new Promise<{ url: string; output: string }>((resolve) => {
    const api = window.vecarbon
    const finish = (url: string, output: string) => resolve({ url, output })
    if (!api?.onTerminalData) {
      finish('', '')
      return
    }
    let buf = ''
    let settled = false
    let timer = 0
    let id = 0
    const done = (url: string) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      api.offTerminalData(id)
      const plain = buf.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
      finish(url, plain.slice(-1200))
    }
    timer = window.setTimeout(() => done(''), timeoutMs)
    id = api.onTerminalData((event) => {
      buf = `${buf}${event.data}`.slice(-8000)
      const plain = buf.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
      const urls = [...plain.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)/g)]
      const hit = [...urls].reverse().find((item) => Number(item[1]) === port)
      if (!hit) return
      done(hit[0].replace('://localhost', '://127.0.0.1').replace(/\/$/, ''))
    })
  })
}

function powershellJoin(command: string) {
  let out = ''
  let quote = ''
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i]
    if (quote) {
      out += ch
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      out += ch
      continue
    }
    if (ch === '&' && command[i + 1] === '&') {
      out += '; '
      i += 1
      continue
    }
    if (ch === '&') {
      const prev = out.trimEnd().slice(-1)
      const next = command[i + 1] === ' ' ? command[i + 2] : command[i + 1]
      const redirection = prev === '>'
      const callOp = !prev || prev === ';' || next === '"' || next === "'"
      if (!redirection && !callOp) {
        out += '; '
        if (command[i + 1] === ' ') i += 1
        continue
      }
    }
    out += ch
  }
  return out
}

function inDirectory(dir: string, command: string, windows: boolean) {
  if (!dir) return command
  if (windows) return `Set-Location -LiteralPath '${dir.replace(/'/g, "''")}'; ${command}`
  return `cd '${dir.replace(/'/g, `'\\''`)}' && ${command}`
}

function terminalTail(output: string) {
  return output.replace(/\s+/g, ' ').trim().slice(-400)
}

function waitForMarker(timeoutMs = 90000) {
  return new Promise<string>((resolve) => {
    const api = window.vecarbon
    if (!api?.onTerminalData) {
      resolve('')
      return
    }
    let buf = ''
    let settled = false
    let timer = 0
    let id = 0
    const finish = (text: string) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      api.offTerminalData(id)
      resolve(text)
    }
    timer = window.setTimeout(() => finish(buf.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').slice(-4000)), timeoutMs)
    id = api.onTerminalData((event) => {
      buf = `${buf}${event.data}`.slice(-12000)
      const plain = buf.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
      const at = plain.lastIndexOf('VECARBON_EXIT:')
      if (at < 0) return
      const mark = plain.slice(at).match(/VECARBON_EXIT:(-?\d+)/)
      if (!mark) return
      finish(`${plain.slice(Math.max(0, at - 5000), at).trim()}\n退出码 ${mark[1]}`.trim())
    })
  })
}

async function commandWithNode(command: string) {
  if (!command || !/npm|node|npx|vite|pnpm|yarn/i.test(command) || !window.vecarbon?.nodeBin) return command
  const bin = await window.vecarbon.nodeBin()
  if (!bin) return command
  const safe = bin.replace(/'/g, "''")
  return window.vecarbon.platform === 'win32'
    ? `$env:Path = '${safe};' + $env:Path; ${command}`
    : `export PATH='${safe}:'$PATH; ${command}`
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const params = new URLSearchParams(window.location.search)
  const launchStart = params.get('start') === '1'
  const launchProject = launchStart ? '' : (params.get('project') || '')
  const booted = sessionStorage.getItem('vecarbon-booted') === '1' || Boolean(launchProject) || launchStart
  const initial = useMemo(loadData, [])
  const [route, setRoute] = useState<Route>(
    launchStart ? { name: 'start' } : launchProject ? { name: 'project', id: launchProject } : booted ? { name: 'home' } : { name: 'splash' },
  )
  const [tasks, setTasks] = useState(initial.tasks)
  const [projects, setProjects] = useState(initial.projects)
  const [providers, setProviders] = useState(initial.providers)
  const [mcp, setMcp] = useState(initial.mcp)
  const skillFlags = useRef(new Map(initial.skills.filter((skill) => skill.id && skill.source !== 'local' && !skill.local).map((skill) => [skill.id, skill.on !== false])))
  const [skills, setSkills] = useState(() => mergeSkillList(bundledSkills(), savedLocalSkills(initial.skills), skillFlags.current))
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
  const [sideView, setSideView] = useState<'explorer' | 'tasks' | 'extensions'>('explorer')
  const [editor, setEditor] = useState<{ root: string; path: string; untitled?: boolean; content?: string } | null>(null)
  const [terminalOpen, setTerminalOpen] = useState(true)
  const [chatOpen, setChatOpen] = useState(true)
  const [chatMax, setChatMax] = useState(false)
  const [editorTick, setEditorTick] = useState(0)
  const [terminalLaunch, setTerminalLaunch] = useState<{ id: number; cwd: string; command: string; fresh?: boolean } | null>(null)
  const [livePreview, setLivePreview] = useState<{ url: string; title: string } | null>(null)
  const [commandAsk, setCommandAsk] = useState<{ command: string; reason: string } | null>(null)
  const commandWait = useRef<((ok: boolean) => void) | null>(null)
  const chatStop = useRef(false)
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const launched = useRef(false)

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  }, [settings])

  useEffect(() => {
    const payload: Persisted = {
      tasks: tasks.map((task) => ({
        ...task,
        messages: task.messages.map((message) => {
          if (!message.images?.length) return message
          const images = message.images.filter((item) => item && !item.startsWith('data:'))
          return images.length ? { ...message, images } : { ...message, images: undefined }
        }),
      })),
      projects,
      providers,
      mcp,
      skills: skills.map((skill) => skill.source === 'local' ? skill : { ...skill, body: '' }),
    }
    localStorage.setItem(DATA_KEY, JSON.stringify(payload))
  }, [tasks, projects, providers, mcp, skills])

  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === 'dark'
        || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      if (window.vecarbon?.platform === 'win32') {
        void window.vecarbon.setTitleBarOverlay?.(dark
          ? { color: '#14161c', symbolColor: '#f3f4f8' }
          : { color: '#f7f8fb', symbolColor: '#1b2130' })
      }
    }
    apply()
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings.theme])

  useEffect(() => {
    if (!launchStart) return
    sessionStorage.setItem('vecarbon-booted', '1')
    document.title = '新窗口 · vecarbon'
    setWorkspaceReady(true)
  }, [launchStart])

  useEffect(() => {
    if (!launchProject || launched.current) return
    const project = projects.find((item) => item.id === launchProject)
    if (!project) {
      setWorkspaceReady(true)
      return
    }
    launched.current = true
    sessionStorage.setItem('vecarbon-booted', '1')
    const folder = project.path
    if (folder) {
      setSettings((current) => ({
        ...current,
        workspaceDir: folder,
        lastProjectDir: folder,
      }))
    }
    setWorkspace(project.name)
    setPreviewTab('files')
    setWorkspaceReady(true)
    document.title = `${project.name} · vecarbon`
  }, [launchProject, projects])

  useEffect(() => {
    if (window.vecarbon) {
      document.documentElement.dataset.desktop = '1'
      document.documentElement.dataset.platform = window.vecarbon.platform
    }
    if (localStorage.getItem('vecarbon-shortcut-os') === '1') return
    const next = shortcutPlatformFromHost()
    setSettings((current) => current.shortcutPlatform === next ? current : { ...current, shortcutPlatform: next })
    localStorage.setItem('vecarbon-shortcut-os', '1')
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 2200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const tasksRef = useRef(tasks)
  tasksRef.current = tasks
  const projectsRef = useRef(projects)
  projectsRef.current = projects
  const dataRef = useRef({ tasks, projects, providers, mcp, skills })
  dataRef.current = { tasks, projects, providers, mcp, skills }
  const flushProjects = (next: Project[]) => {
    const current = dataRef.current
    localStorage.setItem(DATA_KEY, JSON.stringify({
      tasks: current.tasks,
      projects: next,
      providers: current.providers,
      mcp: current.mcp,
      skills: current.skills.map((skill) => skill.source === 'local' ? skill : { ...skill, body: '' }),
    }))
  }
  const saveProjects = (incoming: { name: string; desc: string; path: string; tags: string[] }[]) => {
    const next = mergeProjects(projectsRef.current, incoming)
    projectsRef.current = next
    setProjects(next)
    flushProjects(next)
    return next
  }
  const restored = useRef(false)
  const settled = useRef(false)
  useEffect(() => {
    if (launchStart || launchProject || settled.current) return
    settled.current = true
    const run = async () => {
      const listed = settings.workspaceDir ? await localFiles.list(settings.workspaceDir) : { ok: false as const }
      const entries = listed.ok && listed.entries ? listed.entries : []
      const dirs = entries.filter((entry) => entry.kind === 'dir')
      const ownApp = entries.some((entry) => entry.kind === 'file' && looksLikeAppFile(entry.name))
      const container = Boolean(listed.ok && listed.root && dirs.length >= 2 && !ownApp)
      if (!container || !listed.ok || !listed.root) {
        if (listed.ok && listed.root) {
          const name = listed.root.split(/[/\\]/).filter(Boolean).pop() || '项目'
          saveProjects([{ name, desc: '本地项目', path: listed.root, tags: ['本地'] }])
          setSettings((current) => ({ ...current, workspaceDir: listed.root || current.workspaceDir, lastProjectDir: listed.root || current.lastProjectDir }))
          setWorkspace(name)
          document.title = `${name} · vecarbon`
        }
        setWorkspaceReady(true)
        return
      }
      const ranked = [...dirs].sort((a, b) => (b.mtime || 0) - (a.mtime || 0))
      const chosen = ranked.find((entry) => settings.lastProjectDir && sameProject(entry.path, settings.lastProjectDir)) || ranked[0]
      saveProjects(ranked.map((entry) => ({ name: entry.name, desc: '本地项目', path: entry.path, tags: ['本地'] })))
      setSettings((current) => ({
        ...current,
        projectsRoot: listed.root || current.projectsRoot,
        workspaceDir: chosen.path,
        lastProjectDir: chosen.path,
      }))
      setWorkspace(chosen.name)
      document.title = `${chosen.name} · vecarbon`
      setWorkspaceReady(true)
    }
    void run()
  }, [launchStart, launchProject])
  useEffect(() => {
    if (launchStart || restored.current || !workspaceReady) return
    if (route.name === 'splash' || route.name === 'start' || route.name === 'settings') return
    const dir = settings.workspaceDir
    if (!dir) return
    restored.current = true
    const open = (id: string) => {
      setRoute((current) => current.name === 'home' || current.name === 'projects' ? { name: 'task', id } : current)
    }
    const local = newestTask(tasksRef.current, dir)
    if (local) {
      void sessionBind(dir, local.id, local.title)
      open(local.id)
      return
    }
    void sessionLatest(dir).then((saved) => {
      if (!saved.ok || !saved.id || !saved.messages?.length) return
      const fromId = /^t-(\d{10,})$/.exec(saved.id)
      const task: Task = {
        id: saved.id,
        title: saved.title || '上次的对话',
        project: dir.split(/[/\\]/).filter(Boolean).pop() || '项目',
        projectPath: dir,
        createdAt: fromId ? Number(fromId[1]) : Date.now(),
        status: 'done',
        messages: saved.messages.map((message) => ({ role: message.role, text: message.text })),
      }
      setTasks((current) => current.some((item) => item.id === task.id) ? current : [task, ...current])
      open(task.id)
    })
  }, [launchStart, route.name, settings.workspaceDir, workspaceReady])

  useEffect(() => {
    let cancel = false
    const load = async () => {
      const preferred = settings.workspaceDir
      const listed = preferred ? await localFiles.list(preferred) : { ok: false as const }
      const root = listed.ok && listed.root ? listed.root : await localFiles.appRoot()
      const extra = await workspaceSkills(root || '')
      const installed = window.vecarbon?.installedSkills ? await window.vecarbon.installedSkills() : []
      const fromDisk = installed.flatMap((item) => {
        const skill = skillFromMarkdown(item.markdown, item.folder, item.dir)
        return skill ? [skill] : []
      })
      if (cancel) return
      setSkills((current) => mergeSkillList([...bundledSkills(), ...extra, ...fromDisk], current, skillFlags.current))
    }
    void load()
    return () => { cancel = true }
  }, [settings.workspaceDir])

  const patch = (partial: Partial<Settings>) => setSettings((current) => ({ ...current, ...partial }))

  const notify = (message: string) => setToast(message)

  const go = (next: Route) => {
    if (next.name !== 'task' && next.name !== 'project') setEditor(null)
    setRoute(next)
    setWorkspacesOpen(false)
    if (next.name !== 'splash') sessionStorage.setItem('vecarbon-booted', '1')
  }

  const readyShots = (images?: string[]) => (images || []).filter((item) => item.startsWith('data:image/')).slice(0, 4)

  const createTask = (prompt: string, images?: string[]) => {
    const shots = readyShots(images)
    const text = prompt.trim()
    if (!text && !shots.length) {
      notify('先写下一句你想完成的事')
      return false
    }
    const id = `t-${Date.now()}`
    const shown = text || imageNote(shots.length)
    const titled = citeLabel(shown)
    const source = stripCites(shown).trim() || shown
    const title = titled || (source.length > 18 ? `${source.slice(0, 18)}…` : source)
    const mode = settings.workMode
    const task: Task = {
      id,
      title,
      project: workspace,
      projectPath: settings.workspaceDir || undefined,
      createdAt: Date.now(),
      mode,
      status: 'running',
      messages: [
        { role: 'user', text: shown, images: shots.length ? shots : undefined },
        { role: 'assistant', text: '正在交给模型处理。', steps: openingSteps() },
      ],
    }
    setTasks((current) => [task, ...current])
    if (settings.workspaceDir) void sessionBind(settings.workspaceDir, id, title)
    setComposer('')
    setPreviewTab('files')
    go({ name: 'task', id })
    void applyRequest(id, shown, mode, shots)
    rememberShots(id, shots)
    return true
  }

  const resolveFile = async (hinted: string) => {
    const roots = [editor?.root, settings.workspaceDir].filter((item): item is string => Boolean(item))
    if (!roots.length) {
      const fallback = await localFiles.appRoot()
      if (fallback) roots.push(fallback)
    }
    if (hinted) {
      for (const root of roots) {
        const found = await findInProject(root, hinted)
        if (found) return found
      }
      return null
    }
    return editor
  }

  const chooseSystemFile = async (instruction: string, steps: string[]) => {
    const roots = [settings.workspaceDir, editor?.root].filter((item): item is string => Boolean(item))
    const appRoot = await localFiles.appRoot()
    if (appRoot) roots.unshift(appRoot)
    const seen = new Set<string>()
    const indexed: { root: string; path: string; rel: string }[] = []
    for (const root of roots) {
      if (seen.has(root)) continue
      seen.add(root)
      const files = await listProjectFiles(root)
      const label = root.split(/[/\\]/).filter(Boolean).pop() || root
      indexed.push(...files.map((file) => ({ ...file, rel: roots.length > 1 ? `${label}/${file.rel}` : file.rel })))
    }
    const ranked = rankProjectFiles(indexed, instruction)
    const chosen = await chooseProjectFile({
      label: settings.defaultModel,
      providerId: settings.providerId,
      providers,
      instruction,
      files: ranked.map((file) => file.rel),
    })
    const match = ranked.find((file) => file.rel === chosen)
    if (!match) return null
    steps.push(`选定 ${match.rel}。`)
    return { root: match.root, path: match.path }
  }

  const openingSteps = () => [
    `发给 ${settings.defaultModel} 处理。`,
  ]

  const collectProjectReview = async (instruction: string, steps: string[]) => {
    const roots = settings.workspaceDir
      ? [settings.workspaceDir]
      : editor?.root
        ? [editor.root]
        : []
    if (!roots.length) {
      const fallback = await localFiles.appRoot()
      if (fallback) roots.push(fallback)
    }
    const indexed: { root: string; path: string; rel: string }[] = []
    for (const root of roots) indexed.push(...await listProjectFiles(root))
    const source = indexed.filter((file) => !/\.sql$/i.test(file.rel) && !/未命名/.test(file.rel))
    if (!source.length || !roots[0]) return ''
    const folder = roots[0].split(/[/\\]/).filter(Boolean).pop() || roots[0]
    const ranked = rankReviewFiles(source, instruction, 40)
    const outline = ranked.map((file) => file.rel)
    const parts = [
      `项目：${folder}`,
      `可审查源文件 ${source.length} 个，列出其中 ${outline.length} 个：`,
      ...outline.map((rel) => `- ${rel}`),
      '展开阅读的文件：',
    ]
    let total = parts.join('\n').length
    const opened: string[] = []
    for (const file of ranked.slice(0, 8)) {
      const loaded = await localFiles.read(file.root, file.path)
      if (!loaded.ok || !loaded.content || loaded.binary) continue
      const body = loaded.content.length > 8000 ? `${loaded.content.slice(0, 8000)}\n…（后面省略）` : loaded.content
      if (total + body.length > 36000) break
      total += body.length
      opened.push(file.rel.split(/[/\\]/).pop() || file.rel)
      parts.push(`文件：${file.rel}\n${body}`)
    }
    if (!opened.length) return ''
    steps.push(`从 ${folder} 读了 ${opened.join('、')}。`)
    return parts.join('\n')
  }

  const priorTurns = (taskId: string) => (tasks.find((item) => item.id === taskId)?.messages ?? [])
    .filter((message) => message.text !== '正在交给模型处理。' && message.text !== '正在处理。')
    .map((message) => ({ role: message.role, text: message.text }))

  const chatHistory = (taskId: string) => (tasks.find((item) => item.id === taskId)?.messages ?? [])
    .filter((message) => message.text !== '正在交给模型处理。' && message.text !== '正在处理。')
    .map((message) => ({ role: message.role, text: message.text, images: message.images }))

  const rememberTurn = async (taskId: string, instruction: string, reply: string, file?: string, wrote?: boolean) => {
    await sessionAppend(taskId, { t: 'user', text: instruction })
    await sessionAppend(taskId, { t: 'assistant', text: reply, file, wrote })
    const dir = settings.workspaceDir
    const title = tasksRef.current.find((task) => task.id === taskId)?.title || ''
    if (dir) void sessionBind(dir, taskId, title)
  }

  const settleCommand = async (command: string, steps: string[]) => {
    const gate = commandGate(command, settings.shellPerm, settings.confirmRisk)
    if (gate.action === 'deny') {
      steps.push(gate.reason)
      return { ok: false, message: gate.reason }
    }
    if (gate.action === 'run') return { ok: true, message: '' }
    steps.push(gate.reason === '终端执行' ? `等你确认是否执行：${command}` : `等你确认（${gate.reason}）：${command}`)
    const ok = await new Promise<boolean>((resolve) => {
      setCommandAsk({ command, reason: gate.reason })
      commandWait.current = resolve
    })
    setCommandAsk(null)
    commandWait.current = null
    if (!ok) {
      const message = '你拒绝了这条命令，没有执行。'
      steps.push(message)
      return { ok: false, message }
    }
    steps.push('已允许执行。')
    return { ok: true, message: '' }
  }

  const applyRequest = async (taskId: string, text: string, mode: WorkMode, images: string[] = []) => {
    const steps = openingSteps()
    const rawPush = steps.push.bind(steps)
    chatStop.current = false
    setTaskStatus(taskId, 'running')
    steps.push = (...items: string[]) => {
      const count = rawPush(...items)
      const latest = items.filter(Boolean).at(-1) || '正在处理。'
      const live = /^(写入|读取|执行|检索|查看)/.test(latest) ? `正在${latest}` : latest
      replaceAssistant(taskId, live, steps.slice())
      return count
    }
    let instruction = text
    let reply = '处理时出错了，文件没有改。'
    let fileName = ''
    let wrote = false
    try {
      const unfolded = await expandTerminalCites(instruction)
      if (unfolded !== instruction) {
        instruction = unfolded
        steps.push('已展开终端引用，按记录里的那段输出处理。')
      }
      const expanded = expandSkills(instruction, skills)
      if (expanded.names.length) {
        instruction = expanded.text
        steps.push(`已带上技能：${expanded.names.join('、')}。`)
      }
      let remembered = await sessionMemory(taskId, priorTurns(taskId), instruction)
      if (remembered.compress?.source) {
        const summary = await summarizeMemory({
          label: settings.defaultModel,
          providerId: settings.providerId,
          providers,
          source: remembered.compress.source,
        })
        if (summary) {
          const saved = await sessionAppend(taskId, { t: 'summary', text: summary, upto: remembered.compress.upto })
          if (saved.ok) {
            steps.push('较早的对话已压成一段摘要。')
            remembered = await sessionMemory(taskId, priorTurns(taskId), instruction)
          }
        }
      }
      const memory = remembered.ok ? (remembered.memory || '') : ''
      if (remembered.hits) steps.push(`按这句话从日志里找回了 ${remembered.hits} 段较早的记录。`)
      else if (memory) steps.push('已带上这次任务最近的对话。')
      if (images.length) steps.push(images.length > 1 ? `已带上贴的 ${images.length} 张图。` : '已带上贴的图。')
      const remoteSkill = skillInstallUrl(instruction)
      if (remoteSkill) {
        reply = await installRemoteSkill(remoteSkill, mode, steps)
        replaceAssistant(taskId, reply, steps)
        return
      }
      if (wantsNewSkill(instruction)) {
        reply = createRequestedSkill(instruction, mode, steps)
        replaceAssistant(taskId, reply, steps)
        return
      }
      const root = settings.workspaceDir || editor?.root || ''
      const openFile = editor && !editor.untitled ? editor.path : ''
      const standing = skills
        .filter((skill) => skill.on && skill.body && /默认使用/.test(skill.body))
        .map((skill) => skill.body.trim())
        .join('\n\n')
      const outcome = await runAgent({
        label: settings.defaultModel,
        providerId: settings.providerId,
        providers,
        mode,
        workspace: root,
        openFile,
        instruction,
        memory,
        images,
        history: chatHistory(taskId),
        skills: standing,
        onStep: (step) => { steps.push(step) },
        shouldStop: () => chatStop.current,
        host: {
          listFiles: async (path) => {
            if (!root) return '还没有工作区。'
            const dir = resolveInWorkspace(root, path || '.')
            if (!dir) return '这个路径不在当前项目里。'
            const listed = await localFiles.list(root, dir)
            if (!listed.ok || !listed.entries) return listed.error || '没有读到目录。'
            const lines = listed.entries.slice(0, 80).map((entry) => `${entry.kind === 'dir' ? '目录' : '文件'} ${entry.name}`)
            return lines.join('\n') || '这个目录是空的。'
          },
          search: async (query) => {
            const needle = query.trim().toLowerCase()
            if (!root) return '还没有工作区。'
            if (!needle) return '没有检索词。'
            const files = editableProjectFiles(await listProjectFiles(root, 80), 40)
            const hits: string[] = []
            for (const file of files) {
              if (hits.length >= 20) break
              const loaded = await localFiles.read(file.root, file.path)
              if (!loaded.ok || !loaded.content || loaded.binary) continue
              loaded.content.split(/\r?\n/).forEach((line, index) => {
                if (hits.length >= 20 || !line.toLowerCase().includes(needle)) return
                hits.push(`${file.rel}:${index + 1}: ${line.trim().slice(0, 160)}`)
              })
            }
            return hits.join('\n') || '没有找到。'
          },
          readFile: async (path) => {
            if (!root) return '还没有工作区。'
            const file = resolveInWorkspace(root, path)
            if (!file) return '这个路径不在当前项目里。'
            const loaded = await localFiles.read(root, file)
            if (!loaded.ok || loaded.content == null) return loaded.error || '没有读到文件。'
            if (loaded.content.length <= 24000) return loaded.content
            return `${loaded.content.slice(0, 24000)}\n…（后面省略，共 ${loaded.content.length} 字符）`
          },
          writeFile: async (path, content) => {
            if (!root) return '还没有工作区。'
            const file = resolveInWorkspace(root, path)
            if (!file) return '这个路径不在当前项目里。'
            if (!content.trim()) return '没有文件内容，没有写入。'
            const saved = await localFiles.write(root, file, content)
            if (!saved.ok) return saved.error || '没有写入。'
            wrote = true
            fileName = path.split(/[/\\]/).pop() || path
            setEditor({ root, path: file })
            setEditorTick((n) => n + 1)
            setPreviewTab('files')
            return `已写入 ${path}`
          },
          runCommand: async (command) => {
            if (!root) return '还没有工作区。'
            if (!window.vecarbon?.terminalWrite) return '当前窗口没有终端，命令没有执行。'
            if (isDevLaunch(command)) return startOpenedProject(command, steps, openFile)
            if (isPortProbe(command)) return '这是在检查端口，没有启动服务。请直接执行启动命令：前端用 npm.cmd run dev，后端用项目自己的那一条。不要再查端口。'
            const allowed = await settleCommand(command, steps)
            if (!allowed.ok) return allowed.message
            const windows = window.vecarbon.platform === 'win32'
            const logical = windows ? powershellJoin(command) : command
            const marked = windows
              ? `${logical}; Write-Output "VECARBON_EXIT:$LASTEXITCODE"`
              : `${command}; echo VECARBON_EXIT:$?`
            const prepared = await commandWithNode(inDirectory(root, marked, windows))
            const waitMs = 90000
            const ready = waitForMarker(waitMs)
            setTerminalOpen(true)
            setTerminalLaunch({ id: Date.now(), cwd: root, command: prepared })
            const started = Date.now()
            const shown = command.replace(/\s+/g, ' ').trim()
            const short = shown.length > 72 ? `${shown.slice(0, 72)}…` : shown
            let ticking = true
            const paint = () => {
              if (!ticking) return
              const elapsed = Math.max(0, Math.round((Date.now() - started) / 1000))
              const left = Math.max(0, Math.round(waitMs / 1000) - elapsed)
              replaceAssistant(taskId, `正在执行 ${short}（已 ${elapsed} 秒，最多再等 ${left} 秒）`, steps.slice())
            }
            paint()
            const tick = window.setInterval(paint, 1000)
            try {
              return await ready || '命令已发到终端，还没有看到结束。'
            } finally {
              ticking = false
              window.clearInterval(tick)
            }
          },
        },
      })
      reply = outcome.reply
      replaceAssistant(taskId, reply, steps)
    } catch {
      steps.push('处理中断了，文件没有改。')
      replaceAssistant(taskId, reply, steps)
    } finally {
      setTaskStatus(taskId, 'done')
      await rememberTurn(taskId, instruction, reply, fileName, wrote)
    }
  }

  const stopChat = () => {
    chatStop.current = true
    void window.vecarbon?.cancelChat?.()
    const wait = commandWait.current
    if (!wait) return
    commandWait.current = null
    setCommandAsk(null)
    wait(false)
  }

  const setTaskStatus = (taskId: string, status: 'running' | 'done') => {
    setTasks((current) => current.map((task) => task.id === taskId ? { ...task, status } : task))
  }

  const joinProjectPath = (root: string, rel: string) => {
    const sep = root.includes('\\') ? '\\' : '/'
    return `${root.replace(/[/\\]+$/, '')}${sep}${rel.replace(/\//g, sep)}`
  }

  const createNewProject = async (instruction: string, mode: WorkMode, steps: string[]) => {
    steps.push('这句话是要新建项目，不使用安装包里的文件。')
    if (mode !== 'agent') {
      steps.push('当前模式不写入文件。')
      return '当前模式只说明。换成 Agent 后再发一次，就会在工作区里新建文件夹并写入页面。'
    }
    const base = newProjectFolder(instruction)
    const root = settings.workspaceDir
    const listed = root ? await listProjectFiles(root, 80) : []
    const useRoot = Boolean(root) && !workspaceHasApp(listed.map((file) => file.rel))
    let created: { path?: string; name?: string; error?: string } | null = null
    if (useRoot && root) {
      created = { path: root, name: root.split(/[/\\]/).filter(Boolean).pop() || base }
      steps.push(`当前目录还没有工程，直接在 ${root} 里创建。`)
    }
    for (let attempt = 0; !created && attempt < 6; attempt += 1) {
      const name = attempt === 0 ? base : `${base}-${attempt + 1}`
      const result = await localFiles.createDirectory(settings.workspaceDir, name)
      if (result.ok && result.path) {
        created = result
        break
      }
      if (!/已经存在/.test(result.error || '')) {
        steps.push(result.error || '没能创建文件夹。')
        return result.error || '没能创建文件夹。'
      }
    }
    if (!created?.path) {
      steps.push('没有找到可用的文件夹名。')
      return '没有找到可用的文件夹名，所以没有新建。'
    }
    const folder = created.name || base
    const preferred = preferredFramework(instruction, skills)
    const ask = preferred ? `${instruction}\n没有点名其他框架时，默认使用 ${preferred}。` : instruction
    const stacks = requestedStacks(ask)
    steps.push(useRoot ? `在 ${created.path} 里写这个系统。` : `已创建 ${created.path}。`)
    if (stacks.length) steps.push(`按提示词里的技术栈创建：${stacks.join('、')}。`)
    const outcome = await createFilesWithModel({
      label: settings.defaultModel,
      providerId: settings.providerId,
      providers,
      instruction: ask,
      folder,
    })
    if (!outcome.ok || !outcome.files.length) {
      patch({ workspaceDir: created.path })
      setWorkspace(folder)
      steps.push(outcome.reply)
      return `文件夹已建在 ${created.path}。${outcome.reply}`
    }
    const absent = missingStacks(outcome.files, stacks)
    if (absent.length) {
      patch({ workspaceDir: created.path })
      setWorkspace(folder)
      steps.push(`返回的 package.json 里没有 ${absent.join('、')}，文件没有写入。`)
      return `文件夹已建在 ${created.path}。这次返回的工程没有带上你点名的 ${absent.join('、')}，所以没有写入。`
    }
    const written: string[] = []
    for (const file of outcome.files) {
      const saved = await localFiles.write(created.path, joinProjectPath(created.path, file.path), file.content)
      if (saved.ok) written.push(file.path)
      else steps.push(`${file.path} 没有写入：${saved.error || '保存失败'}`)
    }
    if (!written.length) return `文件夹已建在 ${created.path}，文件没有写进去。`
    patch({ workspaceDir: created.path })
    setWorkspace(folder)
    const main = written.find((item) => /(?:^|\/)App\.(vue|tsx|jsx|svelte)$/i.test(item))
      || written.find((item) => /(?:^|\/)main\.(tsx|ts|jsx|js)$/i.test(item))
      || written[0]
    setEditor({ root: created.path, path: joinProjectPath(created.path, main) })
    setEditorTick((n) => n + 1)
    const pkg = outcome.files.find((file) => file.path === 'package.json' || file.path.endsWith('/package.json'))
    let hasDev = false
    try {
      hasDev = Boolean(pkg && (JSON.parse(pkg.content) as { scripts?: { dev?: string } }).scripts?.dev)
    } catch {
      hasDev = false
    }
    if (hasDev && window.vecarbon?.terminalWrite && pkg) {
      let scripts: Record<string, string> = {}
      try {
        scripts = (JSON.parse(pkg.content) as { scripts?: Record<string, string> }).scripts || {}
      } catch {
        scripts = { dev: 'vite' }
      }
      const windows = window.vecarbon.platform === 'win32'
      const shown = projectStartCommand(scripts, '', windows) || (windows ? 'npm.cmd run dev' : 'npm run dev')
      const port = await reserveDevPort()
      const dev = devServerCommand(shown, scripts[shown.match(/run ([\w:-]+)/i)?.[1] || ''] || scripts.dev || '', port, windows)
      const launchBody = windows
        ? `npm.cmd install; if ($LASTEXITCODE -eq 0) { ${dev} }`
        : `npm install && ${dev}`
      const allowed = await settleCommand(launchBody, steps)
      if (!allowed.ok) return `文件夹已建好，启动没有执行。${allowed.message}`
      const command = await commandWithNode(inDirectory(created.path, launchBody, windows))
      const ready = waitForDevUrl(port, 120000)
      setTerminalOpen(true)
      setTerminalLaunch({ id: Date.now(), cwd: created.path, command, fresh: true })
      steps.push('终端里安装依赖并执行 npm run dev。')
      const url = (await ready).url
      if (url) {
        setLivePreview({ url, title: folder })
        setPreviewTab('preview')
        if (window.vecarbon.openLocal) void window.vecarbon.openLocal(url)
        steps.push(`页面已起来，预览打开 ${url}。`)
      }
    } else {
      setPreviewTab('files')
    }
    steps.push(`写入 ${written.join('、')}。`)
    const stackNote = stacks.length ? `技术栈是 ${stacks.join('、')}。` : ''
    return `已在 ${created.path} 按提示词新建项目。${stackNote}打开的文件是 ${main}。`
  }

  const visibleProject = async () => {
    const candidates = [settings.workspaceDir, editor?.root].filter((item): item is string => Boolean(item))
    for (const dir of candidates) {
      const listed = await localFiles.list(dir)
      if (listed.ok && listed.root && listed.entries) return listed
    }
    const fallback = await localFiles.appRoot()
    if (!fallback) return null
    const listed = await localFiles.list(fallback)
    return listed.ok && listed.root && listed.entries ? listed : null
  }

  const repairConsole = async (instruction: string, mode: WorkMode, memory: string, steps: string[]) => {
    steps.push('这句话贴的是终端报错，按报错去修，不只看当前打开的页面。')
    if (mode !== 'agent') {
      steps.push('当前模式不执行命令，也不写入文件。')
      return { reply: '当前模式只说明。换成 Agent 后再发一次，就会在终端里处理这个报错。', fileName: '', wrote: false }
    }
    const cwd = editor?.root || settings.workspaceDir
    const fileName = editor?.path.split(/[/\\]/).pop() || ''
    let content = ''
    if (editor && !editor.untitled) {
      const loaded = await localFiles.read(editor.root, editor.path)
      if (loaded.ok && loaded.content != null) content = loaded.content
    }
    const outcome = await repairWithModel({
      label: settings.defaultModel,
      providerId: settings.providerId,
      providers,
      instruction,
      memory,
      fileName,
      content,
      cwd,
    })
    steps.push(...outcome.steps.filter((step) => !steps.includes(step)))
    let wrote = false
    if (outcome.write && editor && content) {
      const saved = await localFiles.write(editor.root, editor.path, outcome.content)
      if (saved.ok) {
        wrote = true
        steps.push(`已改 ${fileName}。`)
        setEditorTick((n) => n + 1)
      } else steps.push(saved.error || '文件没有保存。')
    }
    let command = outcome.command
    if (!command && npmMissing(instruction)) {
      command = window.vecarbon?.platform === 'win32'
        ? 'npm.cmd install; if ($LASTEXITCODE -eq 0) { npm.cmd run dev }'
        : 'npm install && npm run dev'
      steps.push('报错是找不到 npm，改为在项目目录重新安装并启动。')
    }
    if (!command) return { reply: outcome.reply, fileName, wrote }
    if (!window.vecarbon?.terminalWrite) {
      steps.push('当前窗口没有终端。')
      return { reply: `${outcome.reply} 要在桌面应用的终端里执行。`, fileName, wrote }
    }
    const allowed = await settleCommand(command, steps)
    if (!allowed.ok) return { reply: `${outcome.reply} ${allowed.message}`, fileName, wrote }
    const prepared = await commandWithNode(command)
    if (prepared !== command) steps.push('这次命令会带上本机的 Node 目录。')
    else if (/npm|node/i.test(command)) steps.push('没有在常见位置找到 Node，命令仍按原样执行。')
    command = prepared
    setTerminalOpen(true)
    setTerminalLaunch({ id: Date.now(), cwd, command })
    steps.push('已把修复命令发到终端。')
    return { reply: outcome.reply, fileName, wrote }
  }

  const startOpenedProject = async (instruction: string, steps: string[], hintPath = '') => {
    steps.push('启动项目看的是资源管理器里的目录，不需要先打开文件。')
    const root = settings.workspaceDir || editor?.root || await localFiles.appRoot()
    if (!root) {
      steps.push('没有读到项目目录。')
      return '没有读到当前项目目录，所以没有启动。'
    }
    const files = await listProjectFiles(root, 400)
    const packages = files.filter((file) => /(^|\/)package\.json$/i.test(file.rel.replace(/\\/g, '/')))
    const windows = window.vecarbon?.platform === 'win32'
    const runnable: { dir: string; folder: string; shown: string; script: string; needsInstall: boolean }[] = []
    for (const pkg of packages) {
      const loaded = await localFiles.read(pkg.root, pkg.path)
      if (!loaded.ok || !loaded.content) continue
      let scripts: Record<string, string> = {}
      let dep = ''
      try {
        const parsed = JSON.parse(loaded.content) as { scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
        scripts = parsed.scripts || {}
        dep = Object.keys({ ...parsed.dependencies, ...parsed.devDependencies })[0] || ''
      } catch {
        continue
      }
      const shown = projectStartCommand(scripts, instruction, windows)
      if (!shown) continue
      const key = shown.match(/run ([\w:-]+)/i)?.[1] || ''
      const dir = pkg.path.replace(/[/\\]package\.json$/i, '')
      let needsInstall = false
      if (dep) {
        const sep = dir.includes('\\') ? '\\' : '/'
        const probe = `${dir}${sep}node_modules${sep}${dep.split('/').join(sep)}${sep}package.json`
        const marker = await localFiles.read(pkg.root, probe)
        needsInstall = !marker.ok
      }
      runnable.push({ dir, folder: dir.split(/[/\\]/).filter(Boolean).pop() || dir, shown, script: scripts[key] || '', needsInstall })
    }
    if (!runnable.length) {
      const folder = root.split(/[/\\]/).filter(Boolean).pop() || root
      steps.push(`${folder} 里面没有可启动的 package.json。`)
      return `看的是 ${folder}，里面没有可启动的 package.json，所以没有执行启动命令。`
    }
    const hint = hintPath.replace(/\\/g, '/').toLowerCase()
    const ranked = runnable.map((item) => {
      const dir = item.dir.replace(/\\/g, '/').toLowerCase()
      const containsHint = Boolean(hint) && (hint === dir || hint.startsWith(`${dir}/`))
      const srcCount = files.filter((file) => {
        const path = file.path.replace(/\\/g, '/').toLowerCase()
        return path.startsWith(`${dir}/`) && /\/src\//i.test(path)
      }).length
      return { ...item, containsHint, srcCount }
    }).sort((a, b) => Number(b.containsHint) - Number(a.containsHint) || b.srcCount - a.srcCount || b.dir.length - a.dir.length)
    const chosen = ranked[0]
    if (!window.vecarbon?.terminalWrite) {
      steps.push(`启动命令是 ${chosen.shown}，当前窗口没有终端。`)
      return `启动命令是 ${chosen.shown}，要在桌面应用的终端里执行。`
    }
    const port = await reserveDevPort()
    const launched = devServerCommand(chosen.shown, chosen.script, port, windows)
    const body = chosen.needsInstall
      ? (windows ? `npm.cmd install; if ($LASTEXITCODE -eq 0) { ${launched} }` : `npm install && ${launched}`)
      : launched
    const allowed = await settleCommand(body, steps)
    if (!allowed.ok) return `没有启动 ${chosen.folder}。${allowed.message}`
    const command = await commandWithNode(inDirectory(chosen.dir, body, windows))
    if (chosen.needsInstall) steps.push('依赖还没装，先执行 npm install，再启动服务。')
    steps.push(`新开一个终端，在 ${chosen.folder} 执行 ${chosen.shown}，端口 ${port}。`)
    const ready = waitForDevUrl(port, chosen.needsInstall ? 180000 : 40000)
    setTerminalOpen(true)
    setTerminalLaunch({ id: Date.now(), cwd: chosen.dir, command, fresh: true })
    const found = await ready
    if (!found.url) {
      const tail = terminalTail(found.output)
      steps.push(tail ? `终端最后输出：${tail}` : '终端里还没有出现这个端口的页面地址，预览没有切换。')
      return tail
        ? `已在 ${chosen.dir} 执行 ${chosen.shown}。页面地址还没出现。终端最后输出：${tail}`
        : `已在 ${chosen.dir} 执行 ${chosen.shown}。页面地址还没出现，所以没有打开预览。`
    }
    const url = found.url
    setLivePreview({ url, title: chosen.folder })
    setPreviewTab('preview')
    if (window.vecarbon?.openLocal) void window.vecarbon.openLocal(url)
    steps.push(`页面已起来，预览和浏览器都打开 ${url}。`)
    return `已启动 ${chosen.folder}，已打开 ${url}`
  }

  const editWholeProject = async (instruction: string, mode: WorkMode, memory: string, steps: string[]) => {
    const none = { reply: '', fileName: '', wrote: false, path: '' }
    steps.push('没有打开的文件，按整个当前项目来改。')
    if (mode !== 'agent') {
      steps.push('当前模式不写入文件。')
      return { ...none, reply: '当前模式只说明。换成 Agent 后再发一次，就会改当前项目里的源文件。' }
    }
    const root = settings.workspaceDir || editor?.root || await localFiles.appRoot()
    if (!root) return { ...none, reply: '还没有工作区，所以没有改。' }
    const listed = editableProjectFiles(await listProjectFiles(root), 40)
    if (!listed.length) return { ...none, reply: '当前项目里没有读到可改的源码。' }
    const terms = projectSearchTerms(instruction)
    if (terms.length) steps.push(`在项目源码里检索：${terms.join('、')}。`)
    const ranked: { rel: string; content: string; root: string; path: string; score: number; classes: string[] }[] = []
    for (const file of listed) {
      const loaded = await localFiles.read(file.root, file.path)
      if (!loaded.ok || loaded.content == null || loaded.binary || loaded.content.length > 20000) continue
      const rel = file.rel.replace(/\\/g, '/')
      ranked.push({
        rel,
        content: loaded.content,
        root: file.root,
        path: file.path,
        score: scoreProjectFile(rel, loaded.content, terms),
        classes: matchedClasses(loaded.content, terms),
      })
    }
    if (!ranked.length) return { ...none, reply: '源文件太大或没有读出来，所以没有改。' }
    const hits = ranked.filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.rel.localeCompare(b.rel, 'zh'))
    const pool = hits.length ? hits : ranked
    const chosen = pool.slice(0, 6)
    if (wantsStyleEdit(instruction)) {
      for (const item of ranked) {
        if (chosen.length >= 8 || !/\.(css|scss)$/i.test(item.rel) || chosen.some((file) => file.path === item.path)) continue
        if (item.score > 0 || /(?:^|\/)index\.(css|scss)$/i.test(item.rel)) chosen.push(item)
      }
    }
    const picked: { rel: string; content: string; root: string; path: string }[] = []
    let total = 0
    for (const file of chosen) {
      if (total + file.content.length > 60000) break
      total += file.content.length
      picked.push(file)
    }
    if (!picked.length) return { ...none, reply: '源文件太大或没有读出来，所以没有改。' }
    const classes = [...new Set(picked.flatMap((file) => matchedClasses(file.content, terms)))]
    if (hits.length && classes.length) steps.push(`定位到 ${classes.join('、')}，在 ${picked.map((file) => file.rel).join('、')}。`)
    else if (hits.length) steps.push(`检索命中 ${picked.map((file) => file.rel).join('、')}。`)
    else steps.push('源码里没有对上的类名，改为看主要页面文件。')
    steps.push(`发给模型的是 ${picked.map((file) => file.rel).join('、')}。`)
    const outcome = await editProjectWithModel({
      label: settings.defaultModel,
      providerId: settings.providerId,
      providers,
      instruction,
      memory,
      files: picked.map((file) => ({ rel: file.rel, content: file.content })),
    })
    if (!outcome.ok || !outcome.files.length) {
      steps.push(outcome.reply)
      return { ...none, reply: outcome.reply }
    }
    const known = new Map(picked.map((file) => [file.rel.toLowerCase(), file]))
    const findTarget = (rel: string) => {
      const key = rel.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()
      const direct = known.get(key)
      if (direct) return direct
      const hits = [...known.values()].filter((item) => item.rel.toLowerCase().endsWith(`/${key}`))
      return hits.length === 1 ? hits[0] : null
    }
    const written: string[] = []
    for (const file of outcome.files) {
      const target = findTarget(file.path)
      if (!target || target.content === file.content) continue
      const saved = await localFiles.write(target.root, target.path, file.content)
      if (saved.ok) written.push(target.rel)
      else steps.push(`${target.rel} 没有写入：${saved.error || '保存失败'}`)
    }
    if (!written.length) return { ...none, reply: '模型没有改这些源文件。' }
    const classFile = picked.find((file) => file.rel && matchedClasses(file.content, terms).length)?.rel
    const main = written.find((item) => item === classFile) || written.find((item) => /(?:^|\/)App\.(vue|tsx|jsx|svelte)$/i.test(item)) || written[0]
    const openedFile = known.get(main.toLowerCase())
    if (openedFile) {
      setEditor({ root: openedFile.root, path: openedFile.path })
      setEditorTick((n) => n + 1)
      setPreviewTab('files')
    }
    steps.push(`已改 ${written.join('、')}。`)
    return { reply: `已按整个项目改了 ${written.join('、')}。`, fileName: main.split('/').pop() || main, wrote: true, path: openedFile?.path || '' }
  }

  const finishWithModel = async (taskId: string, text: string, mode: WorkMode, memory: string, fileName: string, content: string, steps: string[]) => {
    const outcome = await editWithModel({
      label: settings.defaultModel,
      providerId: settings.providerId,
      providers,
      mode,
      instruction: text,
      memory,
      fileName,
      content,
    })
    steps.push(...outcome.steps.filter((step) => !steps.includes(step)))
    if (!outcome.write) replaceAssistant(taskId, outcome.reply, steps)
    return outcome
  }

  const replaceAssistant = (taskId: string, text: string, steps?: string[]) => {
    const savedSteps = steps?.slice()
    setTasks((current) => current.map((task) => {
      if (task.id !== taskId) return task
      const messages = task.messages.slice()
      for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (messages[index].role === 'assistant') {
          messages[index] = { ...messages[index], text, ...(savedSteps ? { steps: savedSteps } : {}) }
          break
        }
      }
      return { ...task, messages }
    }))
  }

  const reply = (taskId: string, text: string, images?: string[]) => {
    const shots = readyShots(images)
    const trimmed = text.trim()
    if (!trimmed && !shots.length) return false
    const shown = trimmed || imageNote(shots.length)
    const mode = settings.workMode
    setTasks((current) => current.map((task) => task.id === taskId
      ? {
          ...task,
          messages: [
            ...task.messages,
            { role: 'user' as const, text: shown, images: shots.length ? shots : undefined },
            { role: 'assistant' as const, text: '正在交给模型处理。', steps: openingSteps() },
          ],
        }
      : task))
    setComposer('')
    setPreviewTab('files')
    void applyRequest(taskId, shown, mode, shots)
    rememberShots(taskId, shots)
    return true
  }

  const rememberShots = (taskId: string, shots: string[]) => {
    if (!shots.length || !window.vecarbon?.saveShots) return
    void window.vecarbon.saveShots(taskId, shots).then((names) => {
      if (!names?.length) return
      setTasks((current) => current.map((task) => {
        if (task.id !== taskId) return task
        const messages = task.messages.slice()
        for (let index = messages.length - 1; index >= 0; index -= 1) {
          const message = messages[index]
          if (message.role !== 'user' || !message.images?.some((item) => item.startsWith('data:'))) continue
          messages[index] = { ...message, images: names }
          break
        }
        return { ...task, messages }
      }))
    })
  }

  const resend = async (taskId: string, index: number) => {
    const task = tasks.find((item) => item.id === taskId)
    const message = task?.messages[index]
    if (!task || task.status === 'running' || !message || message.role !== 'user') return false
    const images: string[] = []
    for (const item of message.images || []) {
      if (item.startsWith('data:image/')) images.push(item)
      else if (window.vecarbon?.readShot) {
        const url = await window.vecarbon.readShot(taskId, item)
        if (url.startsWith('data:image/')) images.push(url)
      }
    }
    const text = images.length && isImageNote(message.text) ? '' : message.text
    return reply(taskId, text, images)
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
    const label = name.trim()
    if (!label) return
    void (async () => {
      const parent = settings.projectsRoot || defaultSettings.projectsRoot
      const result = await localFiles.createDirectory(parent, label)
      if (!result.ok || !result.path) {
        notify(result.error || '没能创建文件夹')
        return
      }
      const saved = saveProjects([{
        name: result.name || label,
        desc: desc.trim() || '新建的本地项目',
        path: result.path,
        tags: ['本地'],
      }])
      const project = saved.find((item) => item.path && sameProject(item.path, result.path || ''))
      if (!project) return
      if (route.name === 'start' || !window.vecarbon?.openProjectWindow) {
        patch({ workspaceDir: result.path, lastProjectDir: result.path })
        setWorkspace(project.name)
        setWorkspaceReady(true)
        setEditor(null)
        setPreviewTab('files')
        go({ name: 'project', id: project.id })
        return
      }
      patch({ lastProjectDir: result.path })
      void window.vecarbon.openProjectWindow(project.id)
    })()
  }

  const startInProject = ({ name, desc, path: folder, tags }: { name: string; desc: string; path?: string; tags: string[] }) => {
    const label = name.trim()
    if (!folder) return
    const saved = saveProjects([{ name: label, desc, path: folder, tags }])
    const project = saved.find((item) => item.path && sameProject(item.path, folder))
    const id = project?.id || projectSlug(label)
    patch({ workspaceDir: folder, lastProjectDir: folder })
    setWorkspace(label)
    setWorkspaceReady(true)
    setNewTaskOpen(false)
    setComposer('')
    setEditor(null)
    setPreviewTab('files')
    go({ name: 'project', id })
    notify(`任务将在 ${label} 中开始`)
  }

  const openProject = (id: string) => {
    const project = projects.find((item) => item.id === id)
    if (!project) return
    const here = Boolean(project.path) && sameProject(project.path || '', settings.workspaceDir)
    if (!here && project.path && route.name !== 'start' && window.vecarbon?.openProjectWindow) {
      patch({ lastProjectDir: project.path })
      void window.vecarbon.openProjectWindow(id)
      return
    }
    if (project.path) patch({ workspaceDir: project.path, lastProjectDir: project.path })
    setWorkspace(project.name)
    setWorkspaceReady(true)
    setEditor(null)
    setPreviewTab('files')
    document.title = `${project.name} · vecarbon`
    go({ name: 'project', id })
  }

  const openProjectWindow = (id: string) => {
    if (!projects.some((item) => item.id === id)) return
    if (window.vecarbon?.openProjectWindow) {
      void window.vecarbon.openProjectWindow(id)
      return
    }
    notify('在桌面应用里可以新开一个窗口')
  }

  const openStartWindow = () => {
    if (window.vecarbon?.openStartWindow) {
      void window.vecarbon.openStartWindow()
      return
    }
    go({ name: 'start' })
  }

  const updateProvider = (id: string, partial: Partial<Provider>) => {
    setProviders((current) => current.map((item) => item.id === id ? { ...item, ...partial } : item))
  }

  const chooseModel = (label: string) => {
    const choice = modelChoice(label)
    if (!choice) {
      patch({ defaultModel: label })
      const id = settings.providerId
      setProviders((current) => current.map((item) => item.id === id ? { ...item, model: label } : item))
      return
    }
    patch({ providerId: choice.providerId, defaultModel: choice.label })
    setProviders((current) => current.map((item) => item.id === choice.providerId
      ? { ...item, model: choice.label, base: item.base.trim() ? item.base : choice.base }
      : item))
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

  const testProvider = async (id: string) => {
    const provider = providers.find((item) => item.id === id)
    if (!provider) return { ok: false, error: '没有找到这个服务。' }
    let result: { ok: boolean; ms?: number; models?: string[]; error?: string }
    try {
      result = await probeConnection({ base: provider.base, secret: provider.secret, local: provider.local })
    } catch {
      result = { ok: false, error: '没有把这次请求发出去。' }
    }
    if (result.ok && result.models?.length) {
      const models = result.models
      const preset = modelChoices.filter((item) => item.providerId === id)
      const picked = preset.find((item) => item.label === settings.defaultModel || item.model === settings.defaultModel)
      const keep = picked && models.includes(picked.model)
        ? picked.label
        : models.includes(settings.defaultModel)
          ? settings.defaultModel
          : models.includes(provider.model) ? provider.model : (preset[0]?.label || models[0])
      const shown = preset.length ? preset.map((item) => item.label) : models
      setProviders((current) => current.map((item) => item.id === id
        ? { ...item, connected: true, status: item.local ? '本地服务 · 已连接' : '已连接', models: shown, model: keep }
        : item))
      if (settings.providerId === id && settings.defaultModel !== keep) patch({ defaultModel: keep })
      notify(provider.local ? '已连上本地模型' : '连接成功')
      return { ok: true, ms: result.ms, models }
    }
    setProviders((current) => current.map((item) => item.id === id
      ? { ...item, connected: false, status: item.local ? '本地服务 · 未连接' : '未连接' }
      : item))
    const error = result.error || '没有连上。'
    notify(error)
    return { ok: false, ms: result.ms, error }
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
    setSkills((current) => current.map((skill) => {
      if (skill.id !== id) return skill
      const on = !skill.on
      skillFlags.current.set(id, on)
      return { ...skill, on }
    }))
  }

  const installRemoteSkill = async (url: string, mode: WorkMode, steps: string[]) => {
    steps.push('这句话是要从 GitHub 安装技能，不改当前打开的项目。')
    if (mode !== 'agent') {
      steps.push('当前模式不写入技能。')
      return '当前模式只说明。换成 Agent 后再发一次，就会把这个技能装进技能页。'
    }
    if (!window.vecarbon?.installSkill) {
      return '当前窗口不能下载技能。用桌面版 vecarbon 再装一次。'
    }
    const token = settings.githubToken.trim()
    steps.push(token ? '正在用已保存的 GitHub 令牌下载。' : '正在从 GitHub 取技能文件。')
    const result = await window.vecarbon.installSkill(url, token)
    if (!result.ok || !result.markdown || !result.dir) {
      const reason = result.error || '这个仓库没有装上。'
      steps.push(reason)
      return reason
    }
    const parsed = skillFromMarkdown(result.markdown, result.name || 'skill', result.dir)
    if (!parsed) return 'SKILL.md 里没有可用的说明，没有装上。'
    skillFlags.current.set(parsed.id, true)
    setSkills((list) => {
      const rest = list.filter((skill) => skill.id !== parsed.id && skill.handle !== parsed.handle)
      return [...rest, parsed]
    })
    notify('技能已导入，对话里输入 @ 就能用')
    patch({ skillTab: 'on' })
    go({ name: 'settings', tab: 'skills' })
    steps.push(`已安装「${parsed.name}」，并打开技能页。`)
    return `已把「${parsed.name}」装进技能页。对话里输入 @${parsed.handle} 就会按这个技能处理。`
  }

  const createRequestedSkill = (instruction: string, mode: WorkMode, steps: string[]) => {
    steps.push('这句话是要新增技能，加到设置里的技能页，不改当前打开的项目文件。')
    if (mode !== 'agent') {
      steps.push('当前模式不写入技能。')
      return '当前模式只说明。换成 Agent 后再发一次，就会把技能加到设置的技能页。'
    }
    const drafted = draftSkill(instruction)
    if (skills.some((skill) => skill.name === drafted.name)) {
      patch({ skillTab: 'on' })
      go({ name: 'settings', tab: 'skills' })
      steps.push(`技能页里已经有「${drafted.name}」。`)
      return `技能页里已经有「${drafted.name}」，没有再加一份。对话里输入 @${drafted.name} 就能用。`
    }
    const ok = addSkill(drafted.name, drafted.desc, drafted.body, { tags: drafted.tags, icon: drafted.icon })
    if (!ok) return '没有写成技能。'
    patch({ skillTab: 'on' })
    go({ name: 'settings', tab: 'skills' })
    steps.push(`已新增「${drafted.name}」，并打开技能页。`)
    const reactDefault = /默认使用\s*React/i.test(drafted.body)
    return reactDefault
      ? `已在技能页新增「${drafted.name}」。对话里输入 @${drafted.name} 就会按这个做法处理。没有点名其他框架时，开发项目默认使用 React。`
      : `已在技能页新增「${drafted.name}」。对话里输入 @${drafted.name} 就会按这个做法处理。`
  }

  const addSkill = (name: string, desc: string, body: string, extra?: { tags?: string; icon?: SkillIcon }) => {
    const title = name.trim()
    const text = body.trim()
    if (!title || !text) {
      notify('先写上技能名称和具体做法')
      return false
    }
    const id = `skill-${Date.now()}`
    skillFlags.current.set(id, true)
    setSkills((current) => [...current, {
      id,
      name: title,
      desc: desc.trim() || text.split('\n')[0].slice(0, 80),
      tags: extra?.tags || '本地导入',
      icon: extra?.icon || 'book',
      on: true,
      local: true,
      handle: title.replace(/^@/, ''),
      body: text,
      source: 'local',
    }])
    notify('技能已导入，对话里输入 @ 就能用')
    return true
  }

  const removeSkill = (id: string) => {
    skillFlags.current.delete(id)
    setSkills((current) => current.filter((skill) => skill.id !== id || skill.source !== 'local'))
    notify('已移除这个技能')
  }

  const chooseDirectory = async () => {
    if (window.vecarbon?.pickDirectory) {
      const dir = await window.vecarbon.pickDirectory()
      if (!dir) return
      const listed = await localFiles.list(dir)
      const entries = listed.ok && listed.entries ? listed.entries : []
      const dirs = entries.filter((entry) => entry.kind === 'dir')
      const ownApp = entries.some((entry) => entry.kind === 'file' && looksLikeAppFile(entry.name))
      if (listed.ok && listed.root && dirs.length >= 2 && !ownApp) {
        const ranked = [...dirs].sort((a, b) => (b.mtime || 0) - (a.mtime || 0))
        const chosen = ranked[0]
        saveProjects(ranked.map((entry) => ({ name: entry.name, desc: '本地项目', path: entry.path, tags: ['本地'] })))
        patch({ projectsRoot: listed.root, workspaceDir: chosen.path, lastProjectDir: chosen.path })
        setWorkspace(chosen.name)
        setWorkspaceReady(true)
        return
      }
      const name = dir.split(/[/\\]/).filter(Boolean).pop() || '项目'
      saveProjects([{ name, desc: '本地项目', path: dir, tags: ['本地'] }])
      patch({ workspaceDir: dir, lastProjectDir: dir })
      setWorkspace(name)
      setWorkspaceReady(true)
      return
    }
    notify('在桌面应用里可以选择本机文件夹')
  }

  const clearLocal = () => {
    localStorage.removeItem(DATA_KEY)
    localStorage.removeItem(SETTINGS_KEY)
    setTasks([])
    setProjects([])
    setProviders(seedProviders)
    setMcp(seedMcp)
    skillFlags.current = new Map()
    setSkills(bundledSkills())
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
    resend,
    setMode,
    cycleMode,
    buildPlan,
    createProject,
    updateProvider,
    chooseModel,
    addProvider,
    testProvider,
    addMcp,
    toggleSkill,
    addSkill,
    removeSkill,
    chooseDirectory,
    clearLocal,
    newTaskOpen,
    setNewTaskOpen,
    startInProject,
    openProject,
    openProjectWindow,
    openStartWindow,
    sideView,
    setSideView,
    editor,
    editorTick,
    openEditor: (file) => {
      setEditor(file)
      setPreviewTab('files')
    },
    closeEditor: () => setEditor(null),
    terminalLaunch,
    livePreview,
    projectChat: newestTask(tasks, settings.workspaceDir),
    projectTasks: tasks.filter((task) => task.projectPath && sameProject(task.projectPath, settings.workspaceDir)),
    workspaceReady,
    terminalOpen,
    chatOpen,
    chatMax,
    showTerminal: () => {
      setTerminalOpen(true)
      if (previewTab === 'terminal') setPreviewTab('files')
    },
    toggleTerminal: () => {
      const showing = terminalOpen || previewTab === 'terminal'
      if (showing) {
        setTerminalOpen(false)
        if (previewTab === 'terminal') setPreviewTab('files')
        return
      }
      const cwd = editor?.root || settings.workspaceDir
      setTerminalLaunch({ id: Date.now(), cwd, command: '' })
      setTerminalOpen(true)
    },
    toggleChat: () => setChatOpen((open) => {
      if (open) setChatMax(false)
      return !open
    }),
    toggleChatMax: () => {
      setChatOpen(true)
      setChatMax((open) => !open)
    },
    finishTerminalLaunch: (id: number) => setTerminalLaunch((current) => current?.id === id ? null : current),
    openTerminalAt: (cwd: string) => {
      setTerminalOpen(true)
      setTerminalLaunch({ id: Date.now(), cwd, command: '' })
    },
    commandAsk,
    stopChat,
    answerCommand: (ok: boolean) => {
      const wait = commandWait.current
      commandWait.current = null
      setCommandAsk(null)
      wait?.(ok)
    },
  }

  return (
    <Ctx.Provider value={value}>
      {children}
      {commandAsk && (
        <Modal title="确认执行" onClose={() => value.answerCommand(false)}>
          <p className="lede" style={{ marginTop: 0 }}>
            {commandAsk.reason === '终端执行'
              ? '终端执行设为每次询问。要执行这条命令吗？'
              : `这会${commandAsk.reason}。要继续吗？`}
          </p>
          <pre className="confirm-command">{commandAsk.command}</pre>
          <div className="actions">
            <button className="btn" type="button" onClick={() => value.answerCommand(false)}>拒绝</button>
            <button className="btn primary" type="button" onClick={() => value.answerCommand(true)}>允许</button>
          </div>
        </Modal>
      )}
    </Ctx.Provider>
  )
}

export function useStore() {
  const store = useContext(Ctx)
  if (!store) throw new Error('store missing')
  return store
}

export function openSettings(tab: SettingsTab): Route {
  return { name: 'settings', tab }
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.location.reload()
  })
}
