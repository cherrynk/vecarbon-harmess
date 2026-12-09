import { useStore } from '../store'
import { Logo } from './Logo'

const windows = typeof navigator !== 'undefined' && /Win/.test(navigator.platform)
const mod = windows ? 'Ctrl' : '⌘'

const commands = [
  { label: 'New Agent', keys: `${mod} + Shift + L`, run: 'agent' as const },
  { label: 'Hide Terminal', keys: `${mod} + J`, run: 'terminal' as const },
  { label: 'Search Files', keys: `${mod} + P`, run: 'search' as const },
  { label: 'Maximize Chat', keys: `${mod} + Alt + E`, run: 'chat' as const },
  { label: 'Add Repository', keys: `${mod} + Alt + A`, run: 'repo' as const },
]

export function EmptyEditor() {
  const store = useStore()
  const act = (run: (typeof commands)[number]['run']) => {
    if (run === 'agent') {
      if (!store.chatOpen) store.toggleChat()
      store.focusComposer()
    } else if (run === 'terminal') {
      store.toggleTerminal()
    } else if (run === 'search') {
      store.setSearchOpen(true)
    } else if (run === 'chat') {
      store.toggleChatMax()
    } else {
      void store.chooseDirectory()
    }
  }

  return (
    <section className="empty-editor">
      <span className="empty-logo"><Logo tone="gray" /></span>
      <div className="empty-commands">
        {commands.map((item) => (
          <button key={item.label} type="button" onClick={() => act(item.run)}>
            <span>{item.label}</span>
            <kbd>{item.keys}</kbd>
          </button>
        ))}
      </div>
    </section>
  )
}
