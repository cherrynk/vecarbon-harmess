import { useEffect, useRef, useState } from 'react'
import { modelChoices, type Provider } from '../data'
import { Icon } from '../icons'
import { useStore } from '../store'

function keyReady(provider: Provider) {
  if (!provider.connected) return false
  if (provider.local) return true
  const secret = provider.secret.trim()
  return Boolean(secret) && !secret.includes('•') && !secret.includes('*')
}

export function ModelPicker() {
  const store = useStore()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const groups = store.providers.filter(keyReady).map((provider) => {
    const preset = modelChoices.filter((item) => item.providerId === provider.id).map((item) => item.label)
    const models = preset.length ? preset : (provider.models?.length ? provider.models : [provider.model]).filter(Boolean)
    return { id: provider.id, name: provider.name, models }
  }).filter((group) => group.models.length)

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
        <div className="menu mode-menu model-menu" role="listbox" aria-label="已认证的模型">
          {groups.length === 0 && <p className="model-empty">还没有认证过的模型。到设置里填写密钥并测试连接。</p>}
          {groups.map((group) => (
            <div key={group.id}>
              <p className="model-group">{group.name}</p>
              {group.models.map((model) => (
                <button
                  key={`${group.id}:${model}`}
                  type="button"
                  role="option"
                  aria-selected={model === store.settings.defaultModel}
                  className={model === store.settings.defaultModel ? 'on' : ''}
                  onClick={() => { store.chooseModel(model); setOpen(false) }}
                >
                  {model}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
