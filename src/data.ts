export type SettingsTab =
  | 'general'
  | 'models'
  | 'mcp'
  | 'skills'
  | 'privacy'
  | 'shortcuts'
  | 'about'

export type Route =
  | { name: 'splash' }
  | { name: 'home' }
  | { name: 'task'; id: string }
  | { name: 'projects' }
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
  built?: boolean
}

export type Task = {
  id: string
  title: string
  project: string
  group: 'today' | 'yesterday'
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

export type Skill = {
  id: string
  name: string
  desc: string
  tags: string
  icon: 'code' | 'file' | 'chart' | 'shield' | 'search' | 'beaker' | 'book'
  on: boolean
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
    return '继续描述你的想法，或输入 / 使用技能'
  }
  if (mode === 'ask') return '问一个关于当前项目的问题，我只解释不改文件'
  if (mode === 'plan') return '描述你要做的事，我先给出可以确认的计划'
  if (mode === 'debug') return '描述能复现的问题，我先查原因再改'
  if (mode === 'multitask') return '一次写下几件彼此独立的事'
  return '拖入文件作为参考，或输入 / 选择技能'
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

export const seedTasks: Task[] = [
  {
    id: 'portfolio',
    title: '构建个人作品集网站',
    project: 'portfolio-web',
    group: 'today',
    status: 'done',
    messages: [],
  },
  {
    id: 'prd',
    title: '整理产品需求文档',
    project: 'product-docs',
    group: 'today',
    status: 'running',
    messages: [
      { role: 'user', text: '把零散的需求记录整理成一份可以评审的产品文档。' },
      { role: 'assistant', text: '我先按目标、范围和未决问题分组，再补上验收标准。' },
    ],
  },
  {
    id: 'growth',
    title: '分析本月用户增长数据',
    project: 'growth-analysis',
    group: 'today',
    status: 'running',
    messages: [
      { role: 'user', text: '看看本月用户增长，指出变化最大的环节。' },
      { role: 'assistant', text: '我先核对新增、激活和留存，再把变化写成下一步行动。' },
    ],
  },
  {
    id: 'auth',
    title: '重构登录与鉴权模块',
    project: 'auth-service',
    group: 'today',
    status: 'done',
    messages: [
      { role: 'user', text: '把登录和权限检查收成一层，别再散落在各个路由里。' },
      { role: 'assistant', text: '我会先标出所有入口，再把校验收拢到一个中间层。' },
    ],
  },
  {
    id: 'api',
    title: '设计 API 接口规范',
    project: 'auth-service',
    group: 'yesterday',
    status: 'done',
    messages: [
      { role: 'user', text: '给鉴权服务补一版接口规范，方便前端对齐。' },
      { role: 'assistant', text: '我按资源、错误码和示例请求整理了一版草案。' },
    ],
  },
  {
    id: 'testbed',
    title: '搭建自动化测试环境',
    project: 'automation-lab',
    group: 'yesterday',
    status: 'done',
    messages: [
      { role: 'user', text: '搭一个可以在本地重复跑的测试环境。' },
      { role: 'assistant', text: '环境脚本已经放在项目里，失败时会留下日志。' },
    ],
  },
]

export const seedProjects: Project[] = [
  { id: 'portfolio-web', name: 'portfolio-web', desc: '个人作品集网站与组件实验', tags: ['React', 'Tailwind'], tasks: 3, time: '2 分钟前' },
  { id: 'product-docs', name: 'product-docs', desc: '产品需求、接口规范与设计文稿', tags: ['Markdown', '文档'], tasks: 5, time: '12 分钟前', running: 1 },
  { id: 'growth-analysis', name: 'growth-analysis', desc: '用户增长分析与可视化报表', tags: ['Python', '数据分析'], tasks: 2, time: '28 分钟前', running: 1 },
  { id: 'auth-service', name: 'auth-service', desc: '登录、鉴权与权限管理服务', tags: ['TypeScript', 'Node.js'], tasks: 4, time: '昨天' },
  { id: 'design-system', name: 'design-system', desc: '基础组件与设计语言探索', tags: ['React', 'UI 组件'], tasks: 2, time: '昨天' },
  { id: 'automation-lab', name: 'automation-lab', desc: '自动化脚本与测试工作流', tags: ['Python', '自动化'], tasks: 1, time: '3 天前' },
]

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

export const seedSkills: Skill[] = [
  { id: 'frontend', name: '前端开发', desc: '构建响应式界面，搭建项目的组件与样式规范。', tags: 'React · TypeScript · Tailwind', icon: 'code', on: true },
  { id: 'docs', name: '文档写作', desc: '从零散资料中归纳结构，生成清晰的产品文档。', tags: '需求 · PRD · 技术文稿', icon: 'file', on: true },
  { id: 'data', name: '数据分析', desc: '清理数据、识别趋势，将结果转化为可视化洞察。', tags: 'Python · CSV · 图表', icon: 'chart', on: true },
  { id: 'review', name: '代码审查', desc: '检查潜在问题，给出可执行的质量与安全建议。', tags: '质量检查 · 测试 · 安全', icon: 'shield', on: true },
  { id: 'research', name: '研究检索', desc: '围绕一个问题收集来源，并标出还不能确定的部分。', tags: '检索 · 摘要 · 引用', icon: 'search', on: false },
  { id: 'tests', name: '测试生成', desc: '为现有模块补上可以重复运行的测试。', tags: '单元测试 · 夹具', icon: 'beaker', on: false, local: true },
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
