import { useEffect, useRef, useState } from 'react'
import { Icon } from '../icons'
import { useStore } from '../store'

export function ModelPicker() {
  const store = useStore()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const provider = store.providers.find((item) => item.id === store.settings.providerId) ?? store.providers[0]
  const models = [store.settings.defaultModel, provider?.model, ...(provider?.models || [])]
    .filter((value, index, list): value is string => Boolean(value) && list.indexOf(value) === index)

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
        {store.settings.defaultModel} <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="menu mode-menu model-menu" role="listbox" aria-label="模型">
          {models.map((model) => (
            <button
              key={model}
              type="button"
              role="option"
              aria-selected={model === store.settings.defaultModel}
              className={model === store.settings.defaultModel ? 'on' : ''}
              onClick={() => { store.patch({ defaultModel: model }); setOpen(false) }}
            >
              {model}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
