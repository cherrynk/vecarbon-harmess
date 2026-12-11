import { forwardRef, useEffect, useRef, useState } from 'react'
import { imageFiles, MAX_SHOTS, shrinkShot } from '../chatImage'
import { mentionAt, skillMatches } from '../skillFiles'
import { useStore } from '../store'
import { extractCites, joinDraft, mightFoldPaste, resolveTerminalCite, stripCites } from '../terminalCite'
import { Icon } from '../icons'

type Props = {
  value: string
  placeholder: string
  shots?: string[]
  onShots?: (shots: string[]) => void
  onChange: (value: string) => void
  onSubmit: () => void
}

export const SkillField = forwardRef<HTMLTextAreaElement, Props>(function SkillField({ value, placeholder, shots = [], onShots, onChange, onSubmit }, ref) {
  const store = useStore()
  const box = useRef<HTMLTextAreaElement>(null)
  const valueRef = useRef(value)
  const placed = useRef<number | null>(null)
  const composing = useRef(false)
  const [cursor, setCursor] = useState(0)
  const [active, setActive] = useState(0)
  const [closed, setClosed] = useState('')
  const cites = extractCites(value)
  const prose = stripCites(value)
  valueRef.current = value
  const mention = mentionAt(prose, cursor)
  const items = mention
    ? store.skills.filter((skill) => skill.on && skill.handle && skillMatches(skill, mention.query)).slice(0, 8)
    : []
  const key = mention ? `${mention.start}:${mention.query}` : ''
  const open = Boolean(mention) && items.length > 0 && closed !== key

  useEffect(() => { setActive(0) }, [key])

  useEffect(() => {
    const node = box.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${Math.min(node.scrollHeight, 180)}px`
  }, [prose])

  const setBox = (node: HTMLTextAreaElement | null) => {
    box.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }

  const pick = (index: number) => {
    const skill = items[index]
    if (!mention || !skill) return
    const next = `${prose.slice(0, mention.start)}@${skill.handle} ${prose.slice(cursor)}`
    const pos = mention.start + skill.handle.length + 2
    placed.current = pos
    onChange(joinDraft(cites, next))
    setCursor(pos)
    requestAnimationFrame(() => {
      box.current?.focus()
      box.current?.setSelectionRange(pos, pos)
      placed.current = null
    })
  }

  const rememberCursor = (next: number) => {
    if (placed.current != null) return
    setCursor(next)
  }

  const dropCite = (token: string) => {
    onChange(joinDraft(cites.filter((item) => item !== token), prose))
  }

  const keepShots = (next: string[]) => {
    const room = next.filter((item) => item.startsWith('data:image/')).slice(0, MAX_SHOTS)
    if (next.length > MAX_SHOTS) store.notify('一次最多贴 4 张图')
    onShots?.(room)
  }

  const addFiles = (files: File[]) => {
    if (!onShots || !files.length) return
    const room = MAX_SHOTS - shots.length
    if (room <= 0) {
      store.notify('一次最多贴 4 张图')
      return
    }
    if (files.length > room) store.notify('一次最多贴 4 张图')
    void Promise.all(files.slice(0, room).map((file) => shrinkShot(file).catch(() => ''))).then((urls) => {
      const ready = urls.filter(Boolean)
      if (!ready.length) {
        store.notify('这张图没有贴上')
        return
      }
      keepShots([...shots, ...ready])
    })
  }

  const addClipboardImage = () => {
    if (!onShots || !window.vecarbon?.clipboardReadImage) return
    if (shots.length >= MAX_SHOTS) {
      store.notify('一次最多贴 4 张图')
      return
    }
    void window.vecarbon.clipboardReadImage().then((url) => {
      if (url.startsWith('data:image/')) keepShots([...shots, url])
    })
  }

  return (
    <>
      {open && (
        <div className="mention-pop" role="listbox" aria-label="技能">
          {items.map((skill, index) => (
            <button
              key={skill.id}
              type="button"
              role="option"
              aria-selected={index === active}
              className={index === active ? 'on' : ''}
              onMouseDown={(event) => { event.preventDefault(); pick(index) }}
              onMouseEnter={() => setActive(index)}
            >
              <b>@{skill.handle}</b>
              <small>{skill.desc}</small>
            </button>
          ))}
        </div>
      )}
      {cites.length > 0 && (
        <div className="cite-row">
          {cites.map((token) => (
            <span key={token} className="cite-chip" title={token}>
              <Icon name="terminal" size={13} />
              <span>{token}</span>
              <button type="button" aria-label="移除这段终端引用" onClick={() => dropCite(token)}><Icon name="x" size={12} /></button>
            </span>
          ))}
        </div>
      )}
      {shots.length > 0 && (
        <div className="shot-row">
          {shots.map((src, index) => (
            <span key={index} className="shot-card">
              <img src={src} alt="" />
              <button type="button" aria-label="移除这张图" onClick={() => onShots?.(shots.filter((_, item) => item !== index))}><Icon name="x" size={10} /></button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={setBox}
        value={prose}
        placeholder={placeholder}
        onChange={(event) => { onChange(joinDraft(extractCites(valueRef.current), event.target.value)); rememberCursor(event.target.selectionStart) }}
        onDragOver={(event) => {
          if ([...event.dataTransfer.types].includes('Files')) event.preventDefault()
        }}
        onDrop={(event) => {
          const files = imageFiles(event.dataTransfer)
          if (!files.length) return
          event.preventDefault()
          addFiles(files)
        }}
        onPaste={(event) => {
          const files = imageFiles(event.clipboardData)
          if (files.length) {
            event.preventDefault()
            addFiles(files)
            return
          }
          const text = event.clipboardData.getData('text/plain')
          if (!text) {
            event.preventDefault()
            addClipboardImage()
            return
          }
          if (!mightFoldPaste(text)) return
          event.preventDefault()
          const node = box.current
          const proseNow = stripCites(valueRef.current)
          const start = node?.selectionStart ?? proseNow.length
          const end = node?.selectionEnd ?? proseNow.length
          void resolveTerminalCite(text).then((token) => {
            const current = valueRef.current
            const kept = extractCites(current)
            const written = stripCites(current)
            if (!token) {
              onChange(joinDraft(kept, written.slice(0, start) + text + written.slice(end)))
              return
            }
            onChange(joinDraft(kept.includes(token) ? kept : [...kept, token], written))
          })
        }}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={() => {
          composing.current = true
          window.setTimeout(() => { composing.current = false }, 0)
        }}
        onKeyUp={(event) => rememberCursor(event.currentTarget.selectionStart)}
        onClick={(event) => rememberCursor(event.currentTarget.selectionStart)}
        onKeyDown={(event) => {
          if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return
          if (open) {
            if (event.key === 'ArrowDown') { event.preventDefault(); setActive((index) => (index + 1) % items.length); return }
            if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => (index - 1 + items.length) % items.length); return }
            if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); pick(active); return }
            if (event.key === 'Escape') { event.preventDefault(); setClosed(key); return }
          }
          if (event.key === 'Tab' && event.shiftKey) {
            event.preventDefault()
            store.cycleMode()
          } else if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            onSubmit()
          }
        }}
      />
    </>
  )
})
