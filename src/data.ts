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
  images?: string[]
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
  projectsRoot: string
  lastProjectDir: string
  providerId: string
  stream: boolean
  defaultModel: string
  mcpId: string
  mcpAutostart: boolean
  skillTab: 'on' | 'all' | 'local'
  skillQuery: string
  githubToken: string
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
  projectsRoot: '~/Documents/vecarbon/projects',
  lastProjectDir: '',
  providerId: 'deepseek',
  stream: true,
  defaultModel: 'DeepSeek V3',
  mcpId: 'fs',
  mcpAutostart: true,
  skillTab: 'on',
  skillQuery: '',
  githubToken: '',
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

export type ModelChoice = {
  label: string
  model: string
  providerId: string
  base: string
}

type VendorSeed = {
  id: string
  name: string
  desc: string
  base: string
  local?: boolean
  models: { label: string; model: string }[]
}

const vendorSeeds: VendorSeed[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    desc: '兼容 OpenAI 接口，可用于对话与 Agent 任务。',
    base: 'https://api.deepseek.com',
    models: [
      { label: 'DeepSeek V4.1 Flash', model: 'deepseek-flash' },
      { label: 'DeepSeek V4 Pro', model: 'deepseek-v4-pro' },
      { label: 'DeepSeek V4 Flash', model: 'deepseek-v4-flash' },
      { label: 'DeepSeek V3', model: 'deepseek-chat' },
      { label: 'DeepSeek R1', model: 'deepseek-reasoner' },
    ],
  },
  {
    id: 'qwen',
    name: '通义千问',
    desc: '阿里云百炼的通义千问，使用兼容 OpenAI 的接口。',
    base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: [
      { label: '通义千问 3.8 Max', model: 'qwen3.8-max' },
      { label: '通义千问 3.7 Max', model: 'qwen3.7-max' },
      { label: '通义千问 4 Max', model: 'qwen4-max' },
      { label: '通义千问 3.7 Plus', model: 'qwen3.7-plus' },
      { label: '通义千问 3.6 Plus', model: 'qwen3.6-plus' },
      { label: '通义千问 3.8 Flash', model: 'qwen3.8-flash' },
      { label: '通义千问 3.7 Flash', model: 'qwen3.7-flash' },
      { label: '通义千问 3.6 Flash', model: 'qwen3.6-flash' },
      { label: '通义千问 Plus', model: 'qwen-plus' },
      { label: '通义千问 Max', model: 'qwen-max' },
      { label: '通义千问 Turbo', model: 'qwen-turbo' },
    ],
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    desc: '智谱开放平台，使用兼容 OpenAI 的接口。',
    base: 'https://open.bigmodel.cn/api/paas/v4',
    models: [
      { label: '智谱 GLM-5.4', model: 'glm-5.4' },
      { label: '智谱 GLM-5.3', model: 'glm-5.3' },
      { label: '智谱 GLM-5.2', model: 'glm-5.2' },
      { label: '智谱 GLM-5', model: 'glm-5' },
      { label: '智谱 GLM-4.6', model: 'glm-4.6' },
      { label: '智谱 GLM-4.5', model: 'glm-4.5' },
      { label: '智谱 GLM-4.5-Air', model: 'glm-4.5-air' },
      { label: '智谱 GLM-4-Plus', model: 'glm-4-plus' },
      { label: '智谱 GLM-4-Air', model: 'glm-4-air' },
      { label: '智谱 GLM-4-Flash', model: 'glm-4-flash' },
      { label: '智谱 GLM-4-Long', model: 'glm-4-long' },
    ],
  },
  {
    id: 'kimi',
    name: 'Kimi',
    desc: '月之暗面 Kimi，使用兼容 OpenAI 的接口。',
    base: 'https://api.moonshot.cn/v1',
    models: [
      { label: 'Kimi K3.1 Pro', model: 'kimi-k3.1-pro' },
      { label: 'Kimi K3.1 Pro 高速', model: 'kimi-k3.1-pro-highspeed' },
      { label: 'Kimi K3', model: 'kimi-k3' },
      { label: 'Kimi K2.6', model: 'kimi-k2.6' },
      { label: 'Kimi 8K', model: 'moonshot-v1-8k' },
      { label: 'Kimi 32K', model: 'moonshot-v1-32k' },
      { label: 'Kimi 128K', model: 'moonshot-v1-128k' },
    ],
  },
  {
    id: 'doubao',
    name: '豆包',
    desc: '火山方舟上的豆包。模型名有时是控制台里的接入点 ID。',
    base: 'https://ark.cn-beijing.volces.com/api/v3',
    models: [
      { label: '豆包 Seed Evolving', model: 'doubao-seed-evolving' },
      { label: '豆包 Seed 2.1 Pro', model: 'doubao-seed-2-1-pro-260915' },
      { label: '豆包 Seed 2.1 Lite', model: 'doubao-seed-2-1-lite-260915' },
      { label: '豆包 Seed 2.1 Turbo', model: 'doubao-seed-2-1-turbo-260628' },
      { label: '豆包 Seed 2.0 Lite', model: 'doubao-seed-2-0-lite-260428' },
      { label: '豆包 Seed 2.0 Mini', model: 'doubao-seed-2-0-mini-260428' },
    ],
  },
  {
    id: 'qianfan',
    name: '文心一言',
    desc: '百度千帆上的文心，使用兼容 OpenAI 的接口。',
    base: 'https://qianfan.baidubce.com/v2',
    models: [
      { label: '文心 5.5 Flash', model: 'ernie-5.5-flash-preview' },
      { label: '文心 5.1', model: 'ernie-5.1' },
      { label: '文心 Light', model: 'ernie-light-dt-1.0' },
      { label: '文心 4.5', model: 'ernie-4.5-8k' },
    ],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    desc: '稀宇科技 MiniMax，使用兼容 OpenAI 的接口。',
    base: 'https://api.minimaxi.com/v1',
    models: [
      { label: 'MiniMax M3.1 Flash', model: 'MiniMax-M3.1-Flash' },
      { label: 'MiniMax M3', model: 'MiniMax-M3' },
      { label: 'MiniMax M2.5', model: 'MiniMax-M2.5' },
      { label: 'MiniMax M2', model: 'MiniMax-M2' },
    ],
  },
  {
    id: 'stepfun',
    name: '阶跃星辰',
    desc: '阶跃星辰 Step，使用兼容 OpenAI 的接口。',
    base: 'https://api.stepfun.com/v1',
    models: [
      { label: '阶跃 Step 3.5 Flash', model: 'step-3.5-flash' },
      { label: '阶跃 Step 2 16K', model: 'step-2-16k' },
      { label: '阶跃 Step 2 Mini', model: 'step-2-mini' },
      { label: '阶跃 Step 1 8K', model: 'step-1-8k' },
      { label: '阶跃 Step 1 32K', model: 'step-1-32k' },
      { label: '阶跃 Step 1 128K', model: 'step-1-128k' },
      { label: '阶跃 Step 1 256K', model: 'step-1-256k' },
    ],
  },
  {
    id: 'hunyuan',
    name: '腾讯混元',
    desc: '腾讯混元，使用兼容 OpenAI 的接口。',
    base: 'https://tokenhub.tencentmaas.com/v1',
    models: [
      { label: '混元 Hy4', model: 'hy4' },
      { label: '混元 Hy4 Flash', model: 'hy4-flash' },
      { label: '混元 Hy4 Preview', model: 'hy4-preview' },
      { label: '混元 Hy3', model: 'hy3' },
    ],
  },
  {
    id: 'yi',
    name: '零一万物',
    desc: '零一万物 Yi，使用兼容 OpenAI 的接口。',
    base: 'https://api.lingyiwanwu.com/v1',
    models: [
      { label: '零一 Yi Lightning', model: 'yi-lightning' },
      { label: '零一 Yi Large', model: 'yi-large' },
      { label: '零一 Yi Large Turbo', model: 'yi-large-turbo' },
      { label: '零一 Yi Medium', model: 'yi-medium' },
      { label: '零一 Yi Spark', model: 'yi-spark' },
    ],
  },
  {
    id: 'baichuan',
    name: '百川',
    desc: '百川智能，使用兼容 OpenAI 的接口。',
    base: 'https://api.baichuan-ai.com/v1',
    models: [
      { label: '百川 4 Turbo', model: 'Baichuan4-Turbo' },
      { label: '百川 4 Air', model: 'Baichuan4-Air' },
      { label: '百川 4', model: 'Baichuan4' },
      { label: '百川 3 Turbo', model: 'Baichuan3-Turbo' },
      { label: '百川 3 Turbo 128K', model: 'Baichuan3-Turbo-128k' },
    ],
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    desc: '硅基流动聚合接口，一个密钥可以调用多家模型。',
    base: 'https://api.siliconflow.cn/v1',
    models: [
      { label: '硅基流动 DeepSeek V3', model: 'deepseek-ai/DeepSeek-V3' },
      { label: '硅基流动 DeepSeek R1', model: 'deepseek-ai/DeepSeek-R1' },
      { label: '硅基流动 Qwen2.5 72B', model: 'Qwen/Qwen2.5-72B-Instruct' },
      { label: '硅基流动 Qwen2.5 7B', model: 'Qwen/Qwen2.5-7B-Instruct' },
      { label: '硅基流动 GLM-4 9B', model: 'THUDM/glm-4-9b-chat' },
      { label: '硅基流动 Step 3.5 Flash', model: 'stepfun-ai/Step-3.5-Flash' },
      { label: '硅基流动 MiniMax M2.5', model: 'MiniMaxAI/MiniMax-M2.5' },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    desc: '在本机运行开源模型，数据无需离开设备。',
    base: 'http://127.0.0.1:11434',
    local: true,
    models: [
      { label: 'llama3.1', model: 'llama3.1' },
      { label: 'llama3.2', model: 'llama3.2' },
      { label: 'qwen2.5', model: 'qwen2.5' },
      { label: 'qwen3', model: 'qwen3' },
      { label: 'deepseek-r1', model: 'deepseek-r1' },
      { label: 'gemma2', model: 'gemma2' },
      { label: 'mistral', model: 'mistral' },
    ],
  },
]

export const modelChoices: ModelChoice[] = vendorSeeds.flatMap((vendor) => vendor.models.map((item) => ({
  label: item.label,
  model: item.model,
  providerId: vendor.id,
  base: vendor.base,
})))

export function modelChoice(label: string) {
  return modelChoices.find((item) => item.label === label || item.model === label)
}

export const seedProviders: Provider[] = vendorSeeds.map((vendor) => ({
  id: vendor.id,
  name: vendor.name,
  status: vendor.local ? '本地服务 · 未连接' : vendor.id === 'deepseek' ? '已连接 · 默认服务' : '未连接',
  desc: vendor.desc,
  base: vendor.base,
  secret: vendor.id === 'deepseek' ? '•••• •••• •••• 8f2a' : '',
  model: vendor.models[0].label,
  models: vendor.models.map((item) => item.label),
  connected: vendor.id === 'deepseek',
  local: vendor.local,
}))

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
