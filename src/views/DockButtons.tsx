import { Icon } from '../icons'
import { useStore } from '../store'

export function DockButtons() {
  const store = useStore()
  const terminalOn = store.terminalOpen || store.previewTab === 'terminal'
  return (
    <div className="dock-buttons">
      <button className={terminalOn ? 'icon-btn on' : 'icon-btn'} type="button" aria-label="控制台" title="控制台" aria-pressed={terminalOn} onClick={store.toggleTerminal}>
        <Icon name="terminal" size={16} />
      </button>
      <button className={store.chatOpen ? 'icon-btn on' : 'icon-btn'} type="button" aria-label="对话" title="对话" aria-pressed={store.chatOpen} onClick={store.toggleChat}>
        <Icon name="message" size={16} />
      </button>
    </div>
  )
}
