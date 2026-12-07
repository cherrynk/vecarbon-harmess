export type FileSlice =
  | { mode: 'full' }
  | { mode: 'slice'; start: number; end: number; total: number; excerpt: string; prompt: string }

const FULL_LIMIT = 6000

function linesOf(content: string) {
  const lines = content.split(/\r?\n/)
  if (content.endsWith('\n') || content.endsWith('\r\n')) lines.pop()
  return lines
}

function extensionOf(fileName: string) {
  const match = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)
  return match ? match[1] : ''
}

function mentioned(hint: string, name: string) {
  return new RegExp(`(^|[^A-Za-z0-9_])${name}([^A-Za-z0-9_]|$)`).test(hint)
}

function braceEnd(lines: string[], start: number) {
  let depth = 0
  let seen = false
  const limit = Math.min(lines.length, start + 400)
  for (let index = start; index < limit; index += 1) {
    for (const char of lines[index]) {
      if (char === '{') {
        depth += 1
        seen = true
      } else if (char === '}') depth = Math.max(0, depth - 1)
    }
    if (seen && depth === 0) return index
  }
  return Math.min(lines.length - 1, start + 80)
}

function pythonEnd(lines: string[], start: number) {
  const indent = lines[start].match(/^\s*/)?.[0].length ?? 0
  let end = start
  for (let index = start + 1; index < lines.length; index += 1) {
    if (!lines[index].trim()) {
      end = index
      continue
    }
    const next = lines[index].match(/^\s*/)?.[0].length ?? 0
    if (next <= indent) break
    end = index
  }
  return end
}

function signaturePatterns(ext: string) {
  const shared = [
    /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_]\w*)/,
    /^(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_]\w*)/,
    /^(?:export\s+)?interface\s+([A-Za-z_]\w*)/,
    /^(?:async\s+)?def\s+([A-Za-z_]\w*)/,
    /^class\s+([A-Za-z_]\w*)/,
    /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  ]
  if (ext === 'py') return [/^(?:async\s+)?def\s+([A-Za-z_]\w*)/, /^class\s+([A-Za-z_]\w*)/]
  if (['java', 'kt', 'cs', 'go', 'c', 'cc', 'cpp', 'h', 'hpp'].includes(ext)) {
    return [
      /^(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?(?:class|interface|enum|struct)\s+([A-Za-z_]\w*)/,
      /^(?:public|private|protected)\s+(?:static\s+)?(?:[\w.<>,\[\]]+\s+)+([A-Za-z_]\w*)\s*\(/,
      /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
    ]
  }
  return shared
}

type Block = { name: string; start: number; end: number }

function blocksIn(lines: string[], fileName: string) {
  const ext = extensionOf(fileName)
  const blocks: Block[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim()
    const pattern = signaturePatterns(ext).find((item) => item.test(trimmed))
    const name = pattern ? trimmed.match(pattern)?.[1] : ''
    if (!name || ['if', 'for', 'while', 'switch', 'catch'].includes(name)) continue
    const end = ext === 'py' ? pythonEnd(lines, index) : braceEnd(lines, index)
    blocks.push({ name, start: index + 1, end: end + 1 })
  }
  return blocks
}

function outlineOf(lines: string[], fileName: string) {
  const rows: string[] = []
  for (let index = 0; index < Math.min(lines.length, 30) && rows.length < 20; index += 1) {
    if (/^\s*(import|package|using|from)\b/.test(lines[index])) rows.push(`${index + 1}| ${lines[index].trim().slice(0, 120)}`)
  }
  for (const block of blocksIn(lines, fileName)) {
    if (rows.length >= 50) break
    rows.push(`${block.start}| ${lines[block.start - 1].trim().slice(0, 140)}`)
  }
  return rows.join('\n')
}

function locate(lines: string[], fileName: string, hint: string) {
  const blocks = blocksIn(lines, fileName)
  const named = blocks
    .filter((block) => mentioned(hint, block.name))
    .sort((a, b) => hint.toLowerCase().indexOf(a.name.toLowerCase()) - hint.toLowerCase().indexOf(b.name.toLowerCase()))
  if (named.length) {
    let start = named[0].start
    let end = named[0].end
    if (named[1] && named[1].start - end < 30 && named[1].start >= start) end = Math.max(end, named[1].end)
    return focus(lines, { start, end }, hint, named[0].name)
  }
  const words = [...new Set(hint.match(/[A-Za-z_][A-Za-z0-9_]{3,}/g) || [])]
  for (const word of words.sort((a, b) => b.length - a.length)) {
    const line = lines.findIndex((item) => item.includes(word))
    if (line < 0) continue
    const block = blocks.find((item) => line + 1 >= item.start && line + 1 <= item.end)
    if (block) return focus(lines, block, hint, block.name)
    return clamp(lines, Math.max(1, line + 1 - 30), Math.min(lines.length, line + 1 + 30))
  }
  return clamp(lines, 1, Math.min(lines.length, 120))
}

function focus(lines: string[], block: { start: number; end: number }, hint: string, skipName: string) {
  const body = lines.slice(block.start - 1, block.end).join('\n')
  if (body.length <= 8000) return { start: block.start, end: block.end }
  const words = [...new Set(hint.match(/[A-Za-z_][A-Za-z0-9_]{3,}/g) || [])].filter((word) => word !== skipName)
  for (const word of words.sort((a, b) => b.length - a.length)) {
    const line = lines.findIndex((item, index) => index + 1 >= block.start && index + 1 <= block.end && item.includes(word))
    if (line >= 0) return clamp(lines, Math.max(block.start, line + 1 - 40), Math.min(block.end, line + 1 + 40))
  }
  return clamp(lines, block.start, block.end)
}

function clamp(lines: string[], start: number, end: number) {
  let cursor = start
  let size = 0
  let last = start
  for (let line = start; line <= end; line += 1) {
    size += lines[line - 1].length + 1
    if (size > 8000 && last > start) break
    last = line
    cursor = line
  }
  return { start, end: cursor }
}

export function trimFile(content: string, fileName: string, hint: string): FileSlice {
  if (!content || content.length <= FULL_LIMIT) return { mode: 'full' }
  const lines = linesOf(content)
  const region = locate(lines, fileName, hint)
  const excerpt = lines.slice(region.start - 1, region.end).join('\n')
  const outline = outlineOf(lines, fileName)
  const prompt = [
    `文件共 ${lines.length} 行。下面只给出大纲和要改的片段，其余行没有发送。`,
    outline ? `大纲：\n${outline}` : '',
    `要修改的片段是第 ${region.start}-${region.end} 行：`,
    excerpt,
  ].filter(Boolean).join('\n\n')
  return { mode: 'slice', start: region.start, end: region.end, total: lines.length, excerpt, prompt }
}

export function applySlice(original: string, start: number, end: number, replacement: string) {
  const newline = original.includes('\r\n') ? '\r\n' : '\n'
  const lines = linesOf(original)
  const trailing = original.endsWith('\n') || original.endsWith('\r\n')
  const next = replacement.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')
  const merged = [...lines.slice(0, start - 1), ...next, ...lines.slice(end)]
  const text = merged.join(newline)
  return trailing ? `${text}${newline}` : text
}
