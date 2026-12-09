import type { PointerEvent as ReactPointerEvent } from 'react'

export function PaneResize({ onResize }: { onResize: (width: number) => void }) {
  const dragWidth = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dock = event.currentTarget.parentElement
    const split = dock?.parentElement
    if (!dock || !split) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = dock.getBoundingClientRect().width
    const total = split.getBoundingClientRect().width
    const move = (ev: PointerEvent) => {
      const next = startWidth + (startX - ev.clientX)
      onResize(Math.min(Math.max(next, 280), Math.max(320, total - 280)))
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* 指针离开拖动条后仍继续跟手 */ }
  }

  return (
    <div className="pane-resize" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="调整对话和代码的宽度" onPointerDown={dragWidth} />
  )
}
