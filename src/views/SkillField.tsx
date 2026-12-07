import { forwardRef, useEffect, useRef, useState } from 'react'
import { mentionAt, skillMatches } from '../skillFiles'
import { useStore } from '../store'

type Props = {
  value: string
  placeholder: string
  onChange: (value: string) => void
  onSubmit: () => void
}

export const SkillField = forwardRef<HTMLTextAreaElement, Props>(function SkillField({ value, placeholder, onChange, onSubmit }, ref) {
  const store = useStore()
  const box = useRef<HTMLTextAreaElement>(null)
  const placed = useRef<number | null>(null)
  const composing = useRef(false)
  const [cursor, setCursor] = useState(0)
  const [active, setActive] = useState(0)
  const [closed, setClosed] = useState('')
  const mention = mentionAt(value, cursor)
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
  }, [value])

  const setBox = (node: HTMLTextAreaElement | null) => {
    box.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }

  const pick = (index: number) => {
    const skill = items[index]
    if (!mention || !skill) return
    const next = `${value.slice(0, mention.start)}@${skill.handle} ${value.slice(cursor)}`
    const pos = mention.start + skill.handle.length + 2
    placed.current = pos
    onChange(next)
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
      <textarea
        ref={setBox}
        value={value}
        placeholder={placeholder}
        onChange={(event) => { onChange(event.target.value); rememberCursor(event.target.selectionStart) }}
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
