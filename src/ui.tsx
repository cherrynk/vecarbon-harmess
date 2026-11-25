import type { ReactNode } from 'react'
import { Icon } from './icons'

export function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" className={on ? 'switch on' : 'switch'} role="switch" aria-checked={on} aria-label={label} onClick={onClick}>
      <span />
    </button>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="x" />
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}

export function Keys({ keys, mod }: { keys: string[]; mod: string }) {
  return (
    <span className="keys">
      {keys.map((key) => (
        <kbd key={key}>{key === 'mod' ? mod : key}</kbd>
      ))}
    </span>
  )
}
