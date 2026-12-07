export type SettingsTab =
  | 'general'
  | 'models'
  | 'mcp'
  | 'skills'
  | 'privacy'
  | 'shortcuts'
  | 'extensions'
  | 'about'

export type Route =
  | { name: 'splash' }
  | { name: 'home' }
  | { name: 'task'; id: string }
  | { name: 'project'; id: string }
  | { name: 'projects' }
  | { name: 'start' }
  | { name: 'settings'; tab: SettingsTab }

export type PreviewTab = 'preview' | 'files' | 'terminal'

export type WorkMode = 'agent' | 'ask' | 'plan' | 'debug' | 'multitask'

export const workModes: { id: WorkMode; label: string; hint: string }[] = [
  { id: 'agent', label: 'Agent', hint: '直接改代码、跑命令，把这件事做完' },
  { id: 'ask', label: 'Ask', hint: '只阅读和解释，不改文件' },
  { id: 'plan', label: 'Plan', hint: '先给出计划，确认后再动手' },
  { id: 'debug', label: 'Debug', hint: '先用运行记录定位原因，再做小改动' },
  { id: 'multitask', label: 'Multitask', hint: '把彼此独立的部分同时推进' },
]

export type TaskMessage = {
  role: 'user' | 'assistant'
  text: string
  plan?: string[]
  steps?: string[]
  built?: boolean
}

export type Task = {
  id: string
  title: string
  project: string
  projectPath?: string
  createdAt: number
  status: 'done' | 'running'
  mode?: WorkMode
  messages: TaskMessage[]
}

export type Project = {
  id: string
  name: string
  desc: string
  tags: string[]
  tasks: number
  time: string
  running?: number
  path?: string
}

export type Provider = {
  id: string
  name: string
  status: string
  desc: string
  base: string
  secret: string
  model: string
  models?: string[]
  connected: boolean
  local?: boolean
}

export type McpServer = {
  id: string
  name: string
  transport: string
  via: string
  tools: string[]
  connected: boolean
  command: string
  dir: string
  blurb: string
}

export type SkillIcon = 'code' | 'file' | 'chart' | 'shield' | 'search' | 'beaker' | 'book'

export type Skill = {
  id: string
  name: string
  desc: string
  tags: string
  icon: SkillIcon
  on: boolean
  handle: string
  body: string
  source: 'app' | 'workspace' | 'local'
  local?: boolean
}

export type Settings = {
  theme: 'light' | 'dark' | 'system'
  language: string
  openAtLogin: boolean
  keepRunning: boolean
  workspaceDir: string
  providerId: string
  stream: boolean
  defaultModel: string
  mcpId: string
  mcpAutostart: boolean
  skillTab: 'on' | 'all' | 'local'
  skillQuery: string
  allowLocalSkills: boolean
  shellPerm: string
  filePerm: string
  browserPerm: string
  sandbox: boolean
  confirmRisk: boolean
  history: string
  shareDiag: boolean
  autoUpdate: boolean
  shortcutPlatform: 'macOS' | 'Windows'
  shortcutQuery: string
  workMode: WorkMode
}

export const defaultSettings: Settings = {
  theme: 'light',
  language: '简体中文',
  openAtLogin: false,
  keepRunning: true,
  workspaceDir: '~/Documents/vecarbon/projects',
  providerId: 'deepseek',
  stream: true,
  defaultModel: 'DeepSeek V3',
  mcpId: 'fs',
  mcpAutostart: true,
  skillTab: 'on',
  skillQuery: '',
  allowLocalSkills: true,
  shellPerm: '每次询问',
  filePerm: '仅工作区',
  browserPerm: '已关闭',
  sandbox: true,
  confirmRisk: true,
  history: '保留 30 天',
  shareDiag: false,
  autoUpdate: true,
  shortcutPlatform: 'macOS',
  shortcutQuery: '',
  workMode: 'agent',
}

export function modePlaceholder(mode: WorkMode, dock = false) {
  if (dock) {
    if (mode === 'ask') return '继续提问。这次只解释，不改文件'
    if (mode === 'plan') return '补充要做的事。我会先改计划，不直接改文件'
    if (mode === 'debug') return '补充复现方式。我先查原因，再决定改哪里'
    if (mode === 'multitask') return '写下几件彼此独立的事，我会同时推进'
    return '继续描述你的想法，或输入 @ 使用技能'
  }
  if (mode === 'ask') return '问一个关于当前项目的问题，我只解释不改文件'
  if (mode === 'plan') return '描述你要做的事，我先给出可以确认的计划'
  if (mode === 'debug') return '描述能复现的问题，我先查原因再改'
  if (mode === 'multitask') return '一次写下几件彼此独立的事'
  return '拖入文件作为参考，或输入 @ 选择技能'
}

export function modeReply(mode: WorkMode): TaskMessage {
  if (mode === 'ask') {
    return { role: 'assistant', text: '这次只阅读、不改文件。我先顺着相关实现把结论和还不能确定的地方写出来。' }
  }
  if (mode === 'plan') {
    return {
      role: 'assistant',
      text: '先确认做法。你点开始执行后，我再改本地文件。',
      plan: ['弄清现有入口和相关文件', '列出要改的部分，以及明确不动的部分', '按这个范围完成，并留下可以检查的结果'],
    }
  }
  if (mode === 'debug') {
    return { role: 'assistant', text: '我先不改逻辑。接下来会列出几种可能，加上运行记录，等你把问题复现一次，再用记录确定原因，然后只改必要的地方。' }
  }
  if (mode === 'multitask') {
    return { role: 'assistant', text: '这几件可以分开做，我会同时推进：核对现状、准备改动、汇总结果。彼此有依赖的步骤仍按顺序来。' }
  }
  return { role: 'assistant', text: '我先把这个请求拆成可以检查的步骤，再在本地工作区里完成。' }
}

export const seedProviders: Provider[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    status: '已连接 · 默认服务',
    desc: '兼容 OpenAI 接口协议，可用于对话与 Agent 任务。',
    base: 'https://api.deepseek.com',
    secret: '•••• •••• •••• 8f2a',
    model: 'DeepSeek V3',
    connected: true,
  },
  {
    id: 'ollama',
    name: 'Ollama',
    status: '本地服务 · 未连接',
    desc: '在本机运行开源模型，数据无需离开设备。',
    base: 'http://127.0.0.1:11434',
    secret: '',
    model: 'llama3.1',
    connected: false,
    local: true,
  },
]

export const seedMcp: McpServer[] = [
  {
    id: 'fs',
    name: '文件系统',
    transport: '本地',
    via: 'stdio',
    tools: ['read_file', 'write_file', 'list_directory', 'search_files', 'create_directory'],
    connected: true,
    command: 'pnpm dlx @modelcontextprotocol/server-filesystem',
    dir: '~/Documents/vecarbon/projects',
    blurb: '读写工作区文件，搜索内容并管理项目目录。',
  },
  {
    id: 'github',
    name: 'GitHub',
    transport: '远程',
    via: 'HTTP',
    tools: ['list_repos', 'get_file', 'search_code', 'list_issues', 'create_issue', 'list_prs', 'create_pr', 'comment'],
    connected: true,
    command: 'https://api.githubcopilot.com/mcp/',
    dir: '',
    blurb: '读取仓库、议题和拉取请求，在你确认后写回。',
  },
  {
    id: 'browser',
    name: '浏览器',
    transport: '本地',
    via: 'stdio',
    tools: [],
    connected: false,
    command: 'pnpm dlx @playwright/mcp',
    dir: '',
    blurb: '打开网页并读取页面内容。默认不自动连接。',
  },
]

export const shortcuts = [
  { group: '通用', items: [
    { name: '新建任务', keys: ['mod', 'N'] },
    { name: '搜索任务', keys: ['mod', 'K'] },
    { name: '打开设置', keys: ['mod', ','] },
    { name: '显示 / 隐藏侧栏', keys: ['mod', 'B'] },
  ] },
  { group: '对话与任务', items: [
    { name: '发送消息', keys: ['⏎'] },
    { name: '插入换行', keys: ['⇧', '⏎'] },
    { name: '停止生成', keys: ['Esc'] },
    { name: '新建对话', keys: ['mod', '⇧', 'N'] },
    { name: '切换模式', keys: ['⇧', 'Tab'] },
  ] },
  { group: '工作区', items: [
    { name: '切换预览', keys: ['mod', '1'] },
    { name: '切换文件', keys: ['mod', '2'] },
    { name: '切换终端', keys: ['mod', '3'] },
    { name: '快速打开文件', keys: ['mod', 'P'] },
  ] },
]

export const changelog = [
  '更清晰的任务计划与执行状态',
  '新增 MCP 服务连接与工具权限管理',
  '改进本地工作区的稳定性与启动体验',
]

export const resources = [
  { name: '使用文档', desc: '了解核心功能与常见问题' },
  { name: '反馈与建议', desc: '分享想法，帮助我们做得更好' },
  { name: '开源许可', desc: '查看第三方依赖与许可声明' },
]
