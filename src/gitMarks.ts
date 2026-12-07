import type { GitEntry, GitKind } from './vite-env'

export function pathKey(file: string) {
  return file.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

export type GitIndex = {
  files: Map<string, GitEntry>
  dirs: Map<string, GitEntry>
}

const rank: Record<GitKind, number> = { added: 1, deleted: 2, modified: 3, conflict: 4 }

export function indexGit(entries: GitEntry[]): GitIndex {
  const files = new Map<string, GitEntry>()
  const dirs = new Map<string, GitEntry>()
  const prefer = (current: GitEntry | undefined, next: GitEntry) => (
    !current || rank[next.kind] > rank[current.kind] ? next : current
  )
  for (const entry of entries) {
    const key = pathKey(entry.path)
    if (entry.directory) dirs.set(key, prefer(dirs.get(key), entry))
    else files.set(key, prefer(files.get(key), entry))
    let parent = key.slice(0, key.lastIndexOf('/'))
    while (parent.includes('/')) {
      dirs.set(parent, prefer(dirs.get(parent), { ...entry, path: parent, directory: true, label: '' }))
      parent = parent.slice(0, parent.lastIndexOf('/'))
    }
  }
  return { files, dirs }
}

export function markFor(index: GitIndex, file: string, directory = false): GitEntry | undefined {
  const key = pathKey(file)
  const direct = directory ? index.dirs.get(key) : index.files.get(key)
  if (direct) return direct
  if (!directory && index.files.has(key)) return index.files.get(key)
  for (const [dir, mark] of index.dirs) {
    if (mark.label !== 'U' && mark.label !== 'A') continue
    if (key.startsWith(`${dir}/`)) return { ...mark, path: file, directory, label: mark.label || 'U' }
  }
  return directory ? index.dirs.get(key) : undefined
}

export function parentDir(file: string) {
  const slash = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'))
  return slash > 0 ? file.slice(0, slash) : ''
}
