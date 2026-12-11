import type { WorkMode } from './data'

export type FileChange = {
  write: boolean
  content: string
  reply: string
}

function fileName(path: string) {
  return path.split(/[/\\]/).pop() || path
}

function explainFile(path: string, content: string) {
  const name = fileName(path)
  const lines = content.split('\n')
  const className = content.match(/\bclass\s+(\w+)/)?.[1]
  const fields = [...content.matchAll(/\b(?:private|public|protected)\s+(?:static\s+)?(?:final\s+)?[\w.<>,[\]]+\s+(\w+)\s*[;=]/g)]
    .map((match) => match[1])
    .filter((item, index, list) => list.indexOf(item) === index)
    .slice(0, 8)
  const parts = [`看的是 ${name}，共 ${lines.length} 行。`]
  if (className) parts.push(`类型是 ${className}。`)
  if (fields.length) parts.push(`字段有 ${fields.join('、')}。`)
  parts.push('要改的话，直接在左侧编辑后点保存，或者说把哪一段换成什么。')
  return parts.join('')
}

export function mentionedFile(text: string) {
  return text.match(/[\w$.-]+\.(?:java|kt|xml|yml|yaml|json|md|ts|tsx|js|jsx|py|vue|css|html|go|rs|sql)/i)?.[0] || ''
}

export function wantsSystemChange(text: string) {
  return /系统功能|改系统|这个系统|系统里|页面|对话|扩展|宿主|工作台|侧栏|设置页/.test(text)
}

export function wantsProjectReview(text: string) {
  return /review|代码审查|代码评审|审查|评审/i.test(text)
}

export function wantsProjectEdit(text: string) {
  return /注释|改成|换成|替换|改为|删除|追加|加上|加点|加一点|末尾|重构|优化|补上|改一下|修改|调整|整理|改一个|改个|加一个|加个|做一个|做个|(?:改|做|加|实现|新增|完善).{0,8}功能/.test(text)
}

const searchStop = new Set(['一个', '功能', '帮我', '一下', '这个', '那个', '当前', '项目', '代码', '样式', '改成', '换成', '改为', '修改', '调整', '可以', '什么', '怎么', '不要', '整个', '源码', '对应', '找到', '颜色', '外观'])

export function projectSearchTerms(text: string) {
  const terms: string[] = []
  const push = (value: string) => {
    const term = value.trim()
    if (term.length < 2 || searchStop.has(term) || terms.some((item) => item.toLowerCase() === term.toLowerCase())) return
    terms.push(term)
  }
  for (const quoted of text.matchAll(/["'「]([^"'」]{2,40})["'」]/g)) push(quoted[1])
  for (const name of text.matchAll(/\b[A-Z][A-Za-z0-9_]{1,40}\b/g)) push(name[0])
  for (const name of text.matchAll(/\b[a-z][A-Za-z0-9_]{2,40}\b/g)) {
    if (/^(the|and|for|with|this|that|from|class|function|const|return|export|import|style|react|true|false)$/i.test(name[0])) continue
    push(name[0])
  }
  const cleaned = text.replace(/帮我|请把|请|把|给|将|一下|一个|功能|改成|换成|改为|修改|调整|做成|做个|加个|加上|改一下|可以|吗/g, ' ')
  for (const chunk of cleaned.match(/[\u4e00-\u9fff]{2,8}/g) || []) push(chunk)
  return terms.slice(0, 8)
}

export function wantsStyleEdit(text: string) {
  return /样式|颜色|外观|字号|字体|布局|边距|圆角|按钮|背景|宽度|高度|色调|配色|蓝色|css/i.test(text)
}

export function matchedClasses(content: string, terms: string[]) {
  const names = new Set<string>()
  for (const pattern of [
    /\bclass\s+([A-Za-z_]\w*)/g,
    /\bfunction\s+([A-Za-z_]\w*)/g,
    /\b(?:const|let|var)\s+([A-Z][A-Za-z0-9_]*)\s*=/g,
    /\bexport\s+default\s+function\s+([A-Za-z_]\w*)/g,
  ]) {
    for (const match of content.matchAll(pattern)) names.add(match[1])
  }
  if (!terms.length) return []
  return [...names].filter((name) => terms.some((term) => {
    const left = name.toLowerCase()
    const right = term.toLowerCase()
    return left.includes(right) || right.includes(left)
  }))
}

export function scoreProjectFile(rel: string, content: string, terms: string[]) {
  if (!terms.length) return 0
  const path = rel.replace(/\\/g, '/').toLowerCase()
  let score = 0
  for (const term of terms) {
    const needle = term.toLowerCase()
    if (path.includes(needle)) score += 14
    if (matchedClasses(content, [term]).length) score += 36
    if (content.includes(term)) score += 10
    else if (content.toLowerCase().includes(needle)) score += 6
  }
  return score
}

const editableExt = /\.(?:vue|tsx|jsx|ts|js|css|html|py|java|kt|go|rs|svelte)$/i

export function editableProjectFiles<T extends { rel: string }>(files: T[], limit = 8) {
  const code = files.filter((file) => editableExt.test(file.rel) && !/\.min\.js$/i.test(file.rel))
  const score = (rel: string) => {
    const path = rel.replace(/\\/g, '/').toLowerCase()
    let n = 12 - path.split('/').length
    if (/(^|\/)src\//.test(path)) n += 8
    if (/(^|\/)app\.(vue|tsx|jsx|svelte)$/.test(path)) n += 20
    if (/(^|\/)main\.(tsx|ts|jsx|js)$/.test(path)) n += 12
    if (/(^|\/)(pages|components|views)\//.test(path)) n += 6
    if (/\.(css|html)$/.test(path)) n -= 2
    return n
  }
  return [...code].sort((a, b) => score(b.rel) - score(a.rel) || a.rel.localeCompare(b.rel, 'zh')).slice(0, limit)
}

export function wantsNewProject(text: string) {
  return /搭建|构建一个|构建新项目|从零|(?:创建|新建|搭建|构建)(?:一个|一套)?[^，。\n]{0,32}(?:项目|网站|应用|系统|平台|后台)/.test(text)
}

export function workspaceHasApp(rels: string[]) {
  return rels.some((rel) => {
    const path = rel.replace(/\\/g, '/')
    return /(^|\/)package\.json$/i.test(path) || editableExt.test(path)
  })
}

const namedStacks: [string, RegExp][] = [
  ['react', /react/i],
  ['vue', /vue/i],
  ['svelte', /svelte/i],
  ['angular', /angular/i],
  ['solid', /solid(?:-?js)?/i],
  ['tailwind', /tailwind/i],
]

export function requestedStacks(text: string) {
  return namedStacks.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)
}

export function missingStacks(files: { path: string; content: string }[], stacks: string[]) {
  if (!stacks.length) return []
  const pkg = files.find((file) => file.path === 'package.json' || file.path.endsWith('/package.json'))
  if (!pkg) return stacks
  try {
    const parsed = JSON.parse(pkg.content) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
    const names = Object.keys({ ...parsed.dependencies, ...parsed.devDependencies }).map((name) => name.toLowerCase())
    return stacks.filter((stack) => !names.some((name) => name === stack || name.includes(stack)))
  } catch {
    return stacks
  }
}

export function newProjectFolder(text: string) {
  if (/作品集|portfolio/i.test(text)) return 'portfolio'
  if (/博客|blog/i.test(text)) return 'blog'
  if (/文档/.test(text)) return 'docs'
  if (/网站|落地页|landing/i.test(text)) return 'website'
  const token = text.match(/[a-z][a-z0-9-]{1,24}/i)?.[0]?.toLowerCase()
  const generic = new Set(['react', 'vue', 'vite', 'app', 'web', 'next', 'svelte', 'tailwind', 'css', 'html'])
  if (token && !generic.has(token)) return token
  return 'app'
}

const consoleError = /CommandNotFoundException|FullyQualifiedErrorId|无法将.+识别为|不是内部或外部命令|is not recognized|npm ERR!|ENOENT|Traceback \(most recent|SyntaxError|Cannot find module|Module not found|error TS\d+/i

export function looksLikeConsoleDump(text: string) {
  const body = text.trim()
  if (!body || (body.length < 80 && !body.includes('\n'))) return false
  return consoleError.test(body)
}

export function wantsConsoleRepair(text: string) {
  if (!consoleError.test(text)) return false
  return /修复|解决|修好|这个错|报错|帮我/.test(text) || text.length > 120
}

export function npmMissing(text: string) {
  return /npm(\.cmd)?|node(\.exe)?/i.test(text) && /CommandNotFoundException|无法将|不是内部或外部命令|is not recognized|ENOENT/i.test(text)
}

export function wantsNewSkill(text: string) {
  return /(?:增加|添加|新建|导入).{0,16}(?:skill|技能)/i.test(text)
}

export function skillInstallUrl(text: string) {
  if (!/(?:安装|添加|导入|增加|新建).{0,24}(?:skill|技能)|(?:skill|技能).{0,16}(?:安装|导入)/i.test(text)) return ''
  const match = text.match(/https?:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/i)
  return match ? match[0].replace(/\.git$/, '') : ''
}

export function draftSkill(text: string) {
  const react = /react/i.test(text)
  const frontend = /前端|frontend/i.test(text)
  if (frontend || react) {
    return {
      name: react ? 'React 前端' : '前端约定',
      desc: react ? '开发项目时默认使用 React。' : '按前端方式处理界面和项目。',
      tags: react ? 'React · 前端 · 项目' : '前端',
      icon: 'code' as const,
      body: react
        ? [
            '按 React 前端处理这次请求：',
            '- 用户要新建或开发项目、页面、组件时，默认使用 React。',
            '- 没有点名别的框架时，不要换成 Vue、Svelte 或其他框架。',
            '- 新建项目必须有 package.json，dependencies 里包含 react，并给出 React 的入口文件，例如 src/App.tsx 与 src/main.tsx。',
            '- 用户明确写了别的框架时，以用户点名为准。',
          ].join('\n')
        : [
            '按前端开发处理这次请求：',
            '- 只改用户点名的界面、文案或样式。',
            '- 沿用当前项目已有的写法。',
          ].join('\n'),
    }
  }
  const named = text.match(/(?:一个|一份)([^，。\n]{1,16}?)(?:skill|技能)/i)?.[1]?.replace(/^[的\s]+|[的\s]+$/g, '').trim()
  const name = named || '新技能'
  return {
    name,
    desc: text.replace(/\s+/g, ' ').slice(0, 80),
    tags: '本地导入',
    icon: 'book' as const,
    body: `按「${name}」处理这次请求：\n- ${text.trim()}`,
  }
}

export function preferredFramework(text: string, skills: { on: boolean; body: string }[]) {
  const named = requestedStacks(text).filter((name) => name !== 'tailwind')
  if (named.length) return ''
  return skills.some((skill) => skill.on && /默认使用\s*react/i.test(skill.body)) ? 'react' : ''
}

export function wantsProjectStart(text: string) {
  if (/[?？]|是做什么|做什么的|干什么|什么意思|如何|怎么/.test(text)) return false
  return /启动(一下|这个|当前)?(项目|服务|应用|程序|服务器)|启动(一下)?开发(服务|服务器)|把(这个|当前)?(项目|服务|应用)(跑|启动)起来|运行(一下|这个|当前)?(项目|服务|应用)|(^|[\s，。])跑起来|跑(一下)?(服务|项目)|npm (?:run [\w:-]+|start)\b/i.test(text)
}

export function projectStartCommand(scripts: Record<string, string> | undefined, text: string, windows: boolean) {
  const npm = windows ? 'npm.cmd' : 'npm'
  const named = text.match(/npm run ([\w:-]+)/i)?.[1]
  if (named && scripts?.[named]) return `${npm} run ${named}`
  const key = ['dev', 'start', 'serve'].find((item) => Boolean(scripts?.[item]))
  return key ? `${npm} run ${key}` : ''
}

export function devServerCommand(shown: string, script: string, port: number, windows: boolean) {
  if (!shown || !port) return shown
  const body = script.toLowerCase()
  const env = windows ? `$env:PORT='${port}'; $env:BROWSER='none'; ` : `PORT='${port}' BROWSER=none `
  if (/\bvite\b|webpack-dev-server|webpack serve/.test(body)) {
    return `${env}${shown} -- --host 127.0.0.1 --port ${port} --strictPort`
  }
  if (/\bnext\b/.test(body)) return `${env}${shown} -- --hostname 127.0.0.1 --port ${port}`
  return `${env}${shown}`
}

export function rankReviewFiles<T extends { rel: string }>(files: T[], instruction: string, limit = 8) {
  const tokens = (instruction.toLowerCase().match(/[a-z][\w.-]{2,}/g) || []).filter((token) => token !== 'review')
  const scoreOf = (rel: string) => {
    const path = rel.replace(/\\/g, '/').toLowerCase()
    let score = 0
    if (/(^|\/)(pom\.xml|build\.gradle|build\.gradle\.kts|package\.json|go\.mod|cargo\.toml)$/.test(path)) score += 24
    if (/application\.(java|kt|py|ts|go)$/.test(path)) score += 18
    if (/application.*\.(yml|yaml)$/.test(path)) score += 16
    if (/service(impl)?\.(java|kt|py|ts)$/.test(path)) score += 14
    if (/controller\.(java|kt|py|ts)$/.test(path)) score += 12
    if (/\/src\/main\//.test(path)) score += 6
    if (/\/src\/test\//.test(path) || /(^|\/)未命名/.test(path) || /\.sql$/.test(path)) score -= 12
    for (const token of tokens) if (path.includes(token)) score += 8
    return score
  }
  return [...files].sort((a, b) => scoreOf(b.rel) - scoreOf(a.rel) || a.rel.localeCompare(b.rel, 'zh')).slice(0, limit)
}

export function rankProjectFiles<T extends { rel: string }>(files: T[], instruction: string, limit = 40) {
  const tokens = instruction.toLowerCase().match(/[a-z][\w.-]{2,}/g) || []
  const system = /系统|功能|对话|模型|扩展|页面|宿主/.test(instruction)
  const scored = files.map((file) => {
    const rel = file.rel.toLowerCase()
    let score = 0
    for (const token of tokens) if (rel.includes(token)) score += 4
    if (system && /store\.tsx$|app\.tsx$|modeledit|extensions\.tsx$|settings\.tsx$|chatdock|filechange/.test(rel)) score += 3
    return { file, score }
  })
  scored.sort((a, b) => b.score - a.score || a.file.rel.localeCompare(b.file.rel, 'zh'))
  const matched = scored.filter((item) => item.score > 0).slice(0, limit)
  return (matched.length ? matched : scored.slice(0, limit)).map((item) => item.file)
}

function hasCommentAbove(lines: string[], index: number) {
  let look = index
  while (look > 0 && lines[look - 1].trim().startsWith('@')) look -= 1
  const previous = (lines[look - 1] || '').trim()
  return previous.startsWith('//') || previous.startsWith('/*') || previous.startsWith('*') || previous.endsWith('*/')
}

function insertComment(next: string[], indent: string, label: string) {
  let back = next.length
  while (back > 0 && next[back - 1].trim().startsWith('@')) back -= 1
  next.splice(back, 0, `${indent}/** ${label} */`)
}

const wordZh: Record<string, string> = {
  agent: '智能体',
  draft: '草稿',
  conflict: '冲突',
  exception: '异常',
  id: '标识',
  current: '当前',
  revision: '修订号',
  name: '名称',
  user: '用户',
  code: '编码',
  message: '消息',
  status: '状态',
  type: '类型',
  time: '时间',
  date: '日期',
  count: '数量',
  list: '列表',
  data: '数据',
  result: '结果',
  error: '错误',
  request: '请求',
  response: '响应',
  service: '服务',
  config: '配置',
  value: '值',
  key: '键',
  item: '条目',
  index: '序号',
  path: '路径',
  file: '文件',
  content: '内容',
  title: '标题',
  description: '说明',
  desc: '说明',
}

function phrase(name: string) {
  const tokens = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
  const parts = tokens.map((token) => wordZh[token.toLowerCase()] || '')
  return tokens.length && parts.every(Boolean) ? parts.join('') : ''
}

type Decl = { kind: 'class' | 'field' | 'method'; name: string; indent: string }

function declarationOf(line: string): Decl | null {
  const classLine = line.match(/^(\s*)(?:public\s+|private\s+|protected\s+)?(?:final\s+|abstract\s+|static\s+)*class\s+(\w+)/)
  if (classLine) return { kind: 'class', name: classLine[2], indent: classLine[1] }
  const fieldLine = line.match(/^(\s*)(?:private|public|protected)\s+(?:static\s+)?(?:final\s+)?[\w.<>,[\]]+\s+(\w+)\s*(?:=|;)/)
  if (fieldLine && !line.includes('(')) return { kind: 'field', name: fieldLine[2], indent: fieldLine[1] }
  const methodLine = line.match(/^(\s*)(?:public|protected|private)\s+(?:static\s+)?(?:final\s+)?(?:[\w.<>,[\]]+\s+)?(\w+)\s*\(/)
  if (methodLine && !/\bclass\s/.test(line)) return { kind: 'method', name: methodLine[2], indent: methodLine[1] }
  return null
}

function declarationAfter(lines: string[], index: number) {
  let look = index + 1
  while (look < lines.length && !lines[look].trim()) look += 1
  while (look < lines.length && lines[look].trim().startsWith('@')) look += 1
  return declarationOf(lines[look] || '')
}

function commentLabel(name: string, kind: Decl['kind'], className: string, chinese: boolean) {
  if (!chinese) return name
  const text = phrase(name)
  if (kind === 'method' && className && name === className) return text ? `创建${text}` : '构造方法'
  if (text) return text
  if (kind === 'class') return '类说明'
  if (kind === 'field') return '字段说明'
  return '方法说明'
}

function addComments(content: string, path: string, chinese: boolean): FileChange {
  const name = fileName(path)
  const lines = content.split('\n')
  const next: string[] = []
  let changed = false
  let rewritten = false
  let className = ''
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const own = declarationOf(line)
    if (own?.kind === 'class') className = own.name
    const doc = line.match(/^(\s*)\/\*\*\s*(.*?)\s*\*\/\s*$/)
    if (doc && chinese) {
      const decl = declarationAfter(lines, index)
      if (decl) {
        if (decl.kind === 'class') className = decl.name
        const label = commentLabel(decl.name, decl.kind, className, true)
        const updatedLine = `${doc[1]}/** ${label} */`
        if (updatedLine !== line) {
          changed = true
          rewritten = true
        }
        next.push(updatedLine)
        continue
      }
    }
    if (own && !hasCommentAbove(lines, index)) {
      insertComment(next, own.indent, commentLabel(own.name, own.kind, own.kind === 'class' ? own.name : className, chinese))
      changed = true
    }
    next.push(line)
  }
  if (!changed) {
    return { write: false, content, reply: chinese ? `${name} 里的注释已经是中文，没有再改。` : `${name} 里已经有注释，没有重复添加。` }
  }
  const updated = next.join('\n')
  const reply = rewritten
    ? `已把 ${name} 里的注释改成中文，并保存。`
    : chinese
      ? `已在 ${name} 里加上中文注释，并保存。`
      : `已在 ${name} 里加上注释，并保存。`
  return { write: true, content: content.endsWith('\n') && !updated.endsWith('\n') ? `${updated}\n` : updated, reply }
}

export function planFileChange(text: string, content: string, path: string, mode: WorkMode): FileChange {
  const name = fileName(path)
  const wantsComment = /注释/.test(text)
  const wantsEdit = wantsComment || /改成|换成|替换|改为|删除|追加|加上|末尾/.test(text)
  const wantsRead = /讲|解释|说明|是什么|看看|介绍|读一下|有什么/.test(text)
  if (mode === 'ask' || (wantsRead && !wantsEdit)) {
    return { write: false, content, reply: explainFile(path, content) }
  }
  if (wantsComment) return addComments(content, path, /中文|汉语/.test(text))
  const replaced = text.match(/(?:把|将)\s*[「『"']?(.+?)[」』"']?\s*(?:改成|换成|替换成|改为)\s*[「『"']?(.+?)[」』"']?\s*$/)
  if (replaced) {
    const from = replaced[1].trim()
    const to = replaced[2].trim()
    if (!from || !content.includes(from)) {
      return { write: false, content, reply: `${name} 里没有「${from}」，文件没有改。` }
    }
    return {
      write: true,
      content: content.split(from).join(to),
      reply: `已在 ${name} 里把「${from}」改成「${to}」，并保存。`,
    }
  }
  if (/删除/.test(text)) {
    const needle = (text.match(/删除(?:包含|掉)?\s*[「『"']?(.+?)[」』"']?\s*$/)?.[1] || '').trim()
    const next = content.split('\n').filter((line) => needle && !line.includes(needle)).join('\n')
    if (!needle || next === content) {
      return { write: false, content, reply: `${name} 里没有要删除的内容，文件没有改。` }
    }
    return { write: true, content: next.endsWith('\n') || content.endsWith('\n') ? `${next}\n` : next, reply: `已从 ${name} 删掉包含「${needle}」的行，并保存。` }
  }
  if (/追加|末尾|加上/.test(text)) {
    const extra = (text.match(/(?:在文件末尾|在末尾|追加|加上)\s*[:：]?\s*([\s\S]+)$/)?.[1] || '').trim()
    if (!extra) return { write: false, content, reply: `说一下要加进 ${name} 的内容。` }
    const base = content.endsWith('\n') ? content : `${content}\n`
    return { write: true, content: `${base}${extra}\n`, reply: `已写到 ${name} 末尾，并保存。` }
  }
  return {
    write: false,
    content,
    reply: `${name} 已经打开，可以直接在左侧修改，改完点保存。要我改的话，说把哪一段换成什么。`,
  }
}
