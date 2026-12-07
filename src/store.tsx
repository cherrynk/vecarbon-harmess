import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  defaultSettings,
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
import { draftSkill, mentionedFile, missingStacks, newProjectFolder, npmMissing, preferredFramework, projectStartCommand, rankProjectFiles, rankReviewFiles, requestedStacks, wantsConsoleRepair, wantsNewProject, wantsNewSkill, wantsProjectReview, wantsProjectStart, wantsSystemChange } from './fileChange'
import { findInProject, listProjectFiles, localFiles } from './localFiles'
import { bundledSkills } from './skillCatalog'
import { expandSkills, mergeSkillList, savedLocalSkills, workspaceSkills } from './skillFiles'
import { chooseProjectFile, createFilesWithModel, editWithModel, repairWithModel, reviewWithModel, summarizeMemory } from './modelEdit'
import { sessionAppend, sessionMemory } from './sessionLog'
import { shortcutPlatformFromHost } from './platform'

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
  terminalLaunch: { id: number; cwd: string; command: string } | null
  finishTerminalLaunch: (id: number) => void
  openTerminalAt: (cwd: string) => void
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
    createdAt,
    status: raw.status === 'running' ? 'running' : 'done',
    mode: raw.mode,
    messages: Array.isArray(raw.messages) ? raw.messages : [],
  }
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
      providers: parsed.providers?.length ? parsed.providers : seedProviders,
      mcp: parsed.mcp?.length ? parsed.mcp : seedMcp,
      skills: parsed.skills || [],
    }
  } catch {
    return empty
  }
}

async function commandWithNode(command: string) {
  if (!command || !/npm|node/i.test(command) || !window.vecarbon?.nodeBin) return command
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
  const [editorTick, setEditorTick] = useState(0)
  const [terminalLaunch, setTerminalLaunch] = useState<{ id: number; cwd: string; command: string } | null>(null)
  const launched = useRef(false)

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  }, [settings])

  useEffect(() => {
    const payload: Persisted = {
      tasks,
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
  }, [launchStart])

  useEffect(() => {
    if (!launchProject || launched.current) return
    const project = projects.find((item) => item.id === launchProject)
    if (!project) return
    launched.current = true
    sessionStorage.setItem('vecarbon-booted', '1')
    const folder = project.path
    if (folder) {
      setSettings((current) => current.workspaceDir === folder ? current : { ...current, workspaceDir: folder })
    }
    setWorkspace(project.name)
    setPreviewTab('files')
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

  useEffect(() => {
    let cancel = false
    const load = async () => {
      const preferred = settings.workspaceDir
      const listed = preferred ? await localFiles.list(preferred) : { ok: false as const }
      const root = listed.ok && listed.root ? listed.root : await localFiles.appRoot()
      const extra = await workspaceSkills(root || '')
      if (cancel) return
      setSkills((current) => mergeSkillList([...bundledSkills(), ...extra], current, skillFlags.current))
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

  const createTask = (prompt: string) => {
    const text = prompt.trim()
    if (!text) {
      notify('先写下一句你想完成的事')
      return
    }
    const id = `t-${Date.now()}`
    const title = text.length > 18 ? `${text.slice(0, 18)}…` : text
    const mode = settings.workMode
    const task: Task = {
      id,
      title,
      project: workspace,
      createdAt: Date.now(),
      mode,
      status: mode === 'ask' || mode === 'agent' ? 'done' : 'running',
      messages: [
        { role: 'user', text },
        { role: 'assistant', text: '正在把文件发给模型。', steps: openingSteps() },
      ],
    }
    setTasks((current) => [task, ...current])
    setComposer('')
    setPreviewTab('files')
    go({ name: 'task', id })
    void applyRequest(id, text, mode, [])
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
    .filter((message) => message.text !== '正在把文件发给模型。')
    .map((message) => ({ role: message.role, text: message.text }))

  const rememberTurn = async (taskId: string, instruction: string, reply: string, file?: string, wrote?: boolean) => {
    await sessionAppend(taskId, { t: 'user', text: instruction })
    await sessionAppend(taskId, { t: 'assistant', text: reply, file, wrote })
  }

  const applyRequest = async (taskId: string, text: string, mode: WorkMode, history: string[]) => {
    const steps = openingSteps()
    let instruction = text
    let reply = '处理文件时出错了，文件没有改。'
    let fileName = ''
    let wrote = false
    try {
      const namedNow = mentionedFile(text)
      const namedBefore = history.map((item) => mentionedFile(item)).find(Boolean) || ''
      const asksChange = /注释|改成|换成|替换|改为|删除|追加|加上|末尾/.test(text)
      const commentFollowUp = Boolean(namedNow)
        && !asksChange
        && history.some((item) => /注释/.test(item))
      instruction = commentFollowUp ? `${text}\n给这个文件加注释` : text
      const expanded = expandSkills(instruction, skills)
      if (expanded.names.length) {
        instruction = expanded.text
        steps.push(`已带上技能：${expanded.names.join('、')}。`)
      }
      if (commentFollowUp) steps.push('上一句要加注释，这句给出了文件名，两句合在一起处理。')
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
      if (wantsNewSkill(instruction)) {
        reply = createRequestedSkill(instruction, mode, steps)
        replaceAssistant(taskId, reply, steps)
        return
      }
      if (wantsConsoleRepair(instruction)) {
        const fixed = await repairConsole(instruction, mode, memory, steps)
        reply = fixed.reply
        fileName = fixed.fileName
        wrote = fixed.wrote
        replaceAssistant(taskId, reply, steps)
        return
      }
      if (wantsNewProject(instruction)) {
        reply = await createNewProject(instruction, mode, steps)
        replaceAssistant(taskId, reply, steps)
        return
      }
      if (wantsProjectStart(instruction)) {
        reply = await startOpenedProject(instruction, steps)
        replaceAssistant(taskId, reply, steps)
        return
      }
      const hinted = namedNow || (asksChange ? namedBefore : '')
      const projectReview = !hinted && wantsProjectReview(text)
      const systemChange = !hinted && !projectReview && wantsSystemChange(text)
      if (projectReview) {
        steps.push('这句话要审查当前项目，不依赖已经打开的文件。')
        const bundle = await collectProjectReview(instruction, steps)
        if (!bundle) {
          reply = '当前项目里没有读到可审查的源码。'
          steps.push(reply)
          replaceAssistant(taskId, reply, steps)
          return
        }
        const outcome = await reviewWithModel({
          label: settings.defaultModel,
          providerId: settings.providerId,
          providers,
          instruction,
          memory,
          bundle,
        })
        steps.push(...outcome.steps.filter((step) => !steps.includes(step)))
        reply = outcome.reply || '没有得到审查结果。'
        replaceAssistant(taskId, reply, steps)
        return
      }
      if (hinted) steps.push(`按文件名在当前项目里找 ${hinted}。`)
      else if (systemChange) steps.push('这句话没有指定文件，按系统功能在项目源码里选要改的文件。')
      else steps.push('这句话里没有文件名，接着看有没有已经打开的文件。')
      const file = hinted
        ? await resolveFile(hinted)
        : systemChange
          ? await chooseSystemFile(instruction, steps)
          : (editor && !editor.untitled ? editor : null)
      if (!file) {
        steps.push(hinted ? `没有找到 ${hinted}。` : systemChange ? '没有选定要改的源文件，只让模型说明。' : '没有打开的文件。')
        const outcome = await finishWithModel(taskId, instruction, mode, memory, hinted, '', steps)
        reply = outcome?.reply || reply
        return
      }
      const name = file.path.split(/[/\\]/).pop() || file.path
      fileName = name
      steps.push(hinted ? `找到 ${name}，发给模型。` : systemChange ? `把 ${name} 发给模型。` : `使用已经打开的 ${name}，发给模型。`)
      setEditor(file)
      setPreviewTab('files')
      const loaded = await localFiles.read(file.root, file.path)
      if (!loaded.ok || loaded.content == null) {
        steps.push('文件没有读出来，所以不写入。')
        reply = loaded.error || '没有读到打开的文件，所以没有改。'
        replaceAssistant(taskId, reply, steps)
        return
      }
      const outcome = await finishWithModel(taskId, instruction, mode, memory, name, loaded.content, steps)
      reply = outcome?.reply || reply
      if (!outcome?.write) return
      const saved = await localFiles.write(file.root, file.path, outcome.content)
      if (!saved.ok) {
        steps.push('保存没有成功。')
        reply = saved.error || '没有保存到文件。'
        replaceAssistant(taskId, reply, steps)
        return
      }
      wrote = true
      steps.push('已经保存。')
      setEditorTick((n) => n + 1)
      replaceAssistant(taskId, outcome.reply, steps)
    } catch {
      steps.push('处理中断了，文件没有改。')
      replaceAssistant(taskId, reply, steps)
    } finally {
      await rememberTurn(taskId, instruction, reply, fileName, wrote)
    }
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
    let created: { path?: string; name?: string; error?: string } | null = null
    for (let attempt = 0; attempt < 6; attempt += 1) {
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
    steps.push(`已创建 ${created.path}。`)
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
    if (hasDev && window.vecarbon?.terminalWrite) {
      const command = await commandWithNode(window.vecarbon.platform === 'win32'
        ? 'npm.cmd install; if ($LASTEXITCODE -eq 0) { npm.cmd run dev }'
        : 'npm install && npm run dev')
      setTerminalLaunch({ id: Date.now(), cwd: created.path, command })
      setPreviewTab('terminal')
      steps.push('终端里安装依赖并执行 npm run dev。')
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
    const prepared = await commandWithNode(command)
    if (prepared !== command) steps.push('这次命令会带上本机的 Node 目录。')
    else if (/npm|node/i.test(command)) steps.push('没有在常见位置找到 Node，命令仍按原样执行。')
    command = prepared
    if (!window.vecarbon?.terminalWrite) {
      steps.push('当前窗口没有终端。')
      return { reply: `${outcome.reply} 要在桌面应用的终端里执行。`, fileName, wrote }
    }
    setTerminalLaunch({ id: Date.now(), cwd, command })
    setPreviewTab('terminal')
    steps.push('已把修复命令发到终端。')
    return { reply: outcome.reply, fileName, wrote }
  }

  const startOpenedProject = async (instruction: string, steps: string[]) => {
    steps.push('启动项目看的是资源管理器里的目录，不需要先打开文件。')
    const listed = await visibleProject()
    if (!listed?.root || !listed.entries) {
      steps.push('没有读到项目目录。')
      return '没有读到当前项目目录，所以没有启动。'
    }
    const folder = listed.root.split(/[/\\]/).filter(Boolean).pop() || listed.root
    const pkg = listed.entries.find((entry) => entry.kind === 'file' && entry.name === 'package.json')
    if (!pkg) {
      steps.push(`${folder} 根目录没有 package.json。`)
      return `看的是 ${folder}，根目录没有 package.json，所以没有执行启动命令。`
    }
    const loaded = await localFiles.read(listed.root, pkg.path)
    if (!loaded.ok || !loaded.content) {
      steps.push('package.json 没有读出来。')
      return '找到了 package.json，但没有读出来，所以没有启动。'
    }
    let scripts: Record<string, string> = {}
    try {
      scripts = (JSON.parse(loaded.content) as { scripts?: Record<string, string> }).scripts || {}
    } catch {
      steps.push('package.json 不是合法的 JSON。')
      return 'package.json 解析失败，所以没有启动。'
    }
    const shown = projectStartCommand(scripts, instruction, window.vecarbon?.platform === 'win32')
    const command = await commandWithNode(shown || '')
    if (!command) {
      steps.push('package.json 里没有 dev、start 或 serve。')
      return `${folder} 的 package.json 里没有 dev、start 或 serve，所以没有执行。`
    }
    if (!window.vecarbon?.terminalWrite) {
      steps.push(`启动命令是 ${shown}，当前窗口没有终端。`)
      return `启动命令是 ${shown}，要在桌面应用的终端里执行。`
    }
    steps.push(`在 ${folder} 执行 ${shown}。`)
    setTerminalLaunch({ id: Date.now(), cwd: listed.root, command })
    setPreviewTab('terminal')
    return `已在终端启动 ${folder}：${shown}`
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

  const reply = (taskId: string, text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const mode = settings.workMode
    setTasks((current) => current.map((task) => task.id === taskId
      ? {
          ...task,
          messages: [
            ...task.messages,
            { role: 'user', text: trimmed },
            { role: 'assistant', text: '正在把文件发给模型。', steps: openingSteps() },
          ],
        }
      : task))
    setComposer('')
    setPreviewTab('files')
    const history = tasks.find((item) => item.id === taskId)?.messages.filter((message) => message.role === 'user').map((message) => message.text) ?? []
    void applyRequest(taskId, trimmed, mode, history)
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
    const existing = folder ? projects.find((item) => item.path === folder) : undefined
    const id = existing?.id ?? (projects.some((item) => item.id === base) ? `${base}-${Date.now()}` : base)
    setProjects((current) => {
      const match = folder ? current.find((item) => item.path === folder) : undefined
      if (match) {
        return current.map((item) => item.id === match.id ? { ...item, name: label, desc, path: folder, time: '刚刚' } : item)
      }
      return [{ id, name: label, desc, tags, tasks: 0, time: '刚刚', path: folder }, ...current.filter((item) => item.id !== id)]
    })
    if (folder) patch({ workspaceDir: folder })
    setWorkspace(label)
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
    if (project.path) patch({ workspaceDir: project.path })
    setWorkspace(project.name)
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
      const keep = models.includes(settings.defaultModel) ? settings.defaultModel : models.includes(provider.model) ? provider.model : models[0]
      setProviders((current) => current.map((item) => item.id === id
        ? { ...item, connected: true, status: item.local ? '本地服务 · 已连接' : '已连接', models, model: keep }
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
      if (dir) patch({ workspaceDir: dir })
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
    openEditor: setEditor,
    closeEditor: () => setEditor(null),
    terminalLaunch,
    finishTerminalLaunch: (id: number) => setTerminalLaunch((current) => current?.id === id ? null : current),
    openTerminalAt: (cwd: string) => {
      setTerminalLaunch({ id: Date.now(), cwd, command: '' })
      setPreviewTab('terminal')
    },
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

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.location.reload()
  })
}
