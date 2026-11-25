import { useEffect, useRef, useState } from 'react'
import { workModes, type WorkMode } from '../data'
import { Icon, type IconName } from '../icons'
import { useStore } from '../store'

const icons: Record<WorkMode, IconName> = {
  agent: 'bolt',
  ask: 'message',
  plan: 'file',
  debug: 'beaker',
  multitask: 'layout',
}

export function ModePicker() {
  const store = useStore()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const current = workModes.find((mode) => mode.id === store.settings.workMode) ?? workModes[0]

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="mode-picker" ref={root}>
      <button className={open ? 'pill on' : 'pill'} type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Icon name={icons[current.id]} size={14} /> {current.label} <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="menu mode-menu" role="listbox" aria-label="模式">
          {workModes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              role="option"
              aria-selected={mode.id === current.id}
              className={mode.id === current.id ? 'on' : ''}
              onClick={() => { store.setMode(mode.id); setOpen(false) }}
            >
              <Icon name={icons[mode.id]} size={15} />
              <span><b>{mode.label}</b><small>{mode.hint}</small></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
