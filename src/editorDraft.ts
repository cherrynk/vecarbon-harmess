import { useSyncExternalStore } from 'react'

type Draft = { path: string; content: string }

let draft: Draft | null = null
const listeners = new Set<() => void>()

export function publishDraft(next: Draft | null) {
  if (draft?.path === next?.path && draft?.content === next?.content) return
  draft = next
  listeners.forEach((listener) => listener())
}

export function useDraft() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => draft,
  )
}
