import type { Skill, SkillIcon } from './data'
import { localFiles } from './localFiles'

const icons = new Set<SkillIcon>(['code', 'file', 'chart', 'shield', 'search', 'beaker', 'book'])

function field(block: string) {
  const meta: Record<string, string> = {}
  for (const line of block.split(/\r?\n/)) {
    const index = line.indexOf(':')
    if (index <= 0) continue
    const raw = line.slice(index + 1).trim()
    meta[line.slice(0, index).trim()] = raw.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')
  }
  return meta
}

export function parseSkillMarkdown(raw: string, id: string, source: Skill['source']): Skill | null {
  const text = raw.replace(/^\uFEFF/, '').trim()
  if (!text) return null
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  const meta = front ? field(front[1]) : {}
  const body = (front ? front[2] : text).trim()
  if (!body) return null
  const name = meta.name || id
  const icon = icons.has(meta.icon as SkillIcon) ? meta.icon as SkillIcon : 'book'
  return {
    id: source === 'workspace' ? `ws-${id}` : id,
    name,
    desc: meta.description || body.split('\n')[0].slice(0, 80),
    tags: meta.tags || '',
    icon,
    on: meta.enabled !== 'false',
    local: source !== 'app',
    handle: (meta.handle || name).replace(/^@/, ''),
    body,
    source,
  }
}

function childPath(root: string, folder: string, name: string) {
  const slash = root.includes('\\') ? '\\' : '/'
  return [root.replace(/[\\/]+$/, ''), folder.replace(/\//g, slash), name].filter(Boolean).join(slash)
}

export async function workspaceSkills(root: string) {
  if (!root) return [] as Skill[]
  const found: Skill[] = []
  for (const folder of ['.vecarbon/skills', 'skills']) {
    const dir = childPath(root, folder, '')
    const listed = await localFiles.list(root, dir)
    if (!listed.ok || !listed.entries) continue
    for (const entry of listed.entries) {
      if (entry.kind !== 'dir') continue
      const file = childPath(entry.path, '', 'SKILL.md')
      const read = await localFiles.read(root, file)
      if (!read.ok || !read.content) continue
      const skill = parseSkillMarkdown(read.content, entry.name, 'workspace')
      if (skill) found.push(skill)
    }
  }
  return found
}

function escapeReg(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function expandSkills(text: string, skills: Skill[]) {
  const names: string[] = []
  const blocks: string[] = []
  const ready = skills
    .filter((skill) => skill.on && skill.body && skill.handle)
    .slice()
    .sort((a, b) => b.handle.length - a.handle.length)
  for (const skill of ready) {
    const pattern = new RegExp(`(^|[\\s])@${escapeReg(skill.handle)}(?=$|[\\s])`)
    if (!pattern.test(text)) continue
    names.push(skill.name)
    blocks.push(`技能「${skill.name}」要求你这样处理：\n${skill.body.trim()}`)
  }
  if (!blocks.length) return { text, names }
  return { text: `${text}\n\n${blocks.join('\n\n')}`, names }
}

export function skillMatches(skill: Skill, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return `${skill.name} ${skill.handle} ${skill.desc} ${skill.tags}`.toLowerCase().includes(needle)
}

export function mentionAt(value: string, cursor: number) {
  const before = value.slice(0, cursor)
  const match = before.match(/(^|[\s])@([^\s@]*)$/)
  if (!match) return null
  return { start: before.length - match[2].length - 1, query: match[2] }
}

export function installedSkillId(name: string) {
  const clean = name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return `installed-${clean || 'skill'}`
}

export function skillFromMarkdown(markdown: string, folder: string, dir: string) {
  const parsed = parseSkillMarkdown(markdown, folder, 'local')
  if (!parsed) return null
  const id = installedSkillId(parsed.handle || folder)
  return {
    ...parsed,
    id,
    tags: parsed.tags || 'GitHub',
    on: true,
    local: true,
    source: 'local' as const,
    body: `${parsed.body.trim()}\n\n本机技能目录：${dir}\n检索时用绝对路径运行这个目录里的 scripts/search.py，不要在项目目录里找这份脚本。`,
  }
}

export function savedLocalSkills(saved: Array<Partial<Skill>> | undefined) {
  return (saved || []).flatMap((skill) => {
    if (!skill.id || !skill.body || !(skill.local || skill.source === 'local')) return []
    const parsed = parseSkillMarkdown(`---\nname: ${skill.name || skill.id}\ndescription: ${skill.desc || ''}\nhandle: ${skill.handle || skill.name || skill.id}\ntags: ${skill.tags || '本地导入'}\nicon: ${skill.icon || 'book'}\n---\n${skill.body}`, skill.id, 'local')
    return parsed ? [{ ...parsed, id: skill.id, on: skill.on !== false }] : []
  })
}

export function mergeSkillList(found: Skill[], current: Skill[], flags: Map<string, boolean>) {
  const locals = current.filter((skill) => skill.source === 'local')
  const known = new Set(found.map((skill) => skill.id))
  const list = [...found, ...locals.filter((skill) => !known.has(skill.id))]
  return list.map((skill) => flags.has(skill.id) ? { ...skill, on: Boolean(flags.get(skill.id)) } : skill)
}
