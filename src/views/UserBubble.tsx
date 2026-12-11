import { useEffect, useState } from 'react'
import { isImageNote } from '../chatImage'
import { Icon } from '../icons'
import { CiteText } from './CiteText'

export function UserBubble({
  text,
  images,
  taskId,
  canResend,
  onResend,
}: {
  text: string
  images?: string[]
  taskId?: string
  canResend?: boolean
  onResend?: () => void
}) {
  const [shown, setShown] = useState<string[]>([])
  const source = (images || []).filter(Boolean).join('\n')
  useEffect(() => {
    let cancel = false
    const items = source ? source.split('\n') : []
    void (async () => {
      const next: string[] = []
      for (const item of items) {
        if (item.startsWith('data:image/')) next.push(item)
        else if (taskId && window.vecarbon?.readShot) {
          const url = await window.vecarbon.readShot(taskId, item)
          if (url.startsWith('data:image/')) next.push(url)
        }
      }
      if (!cancel) setShown(next)
    })()
    return () => { cancel = true }
  }, [source, taskId])
  const caption = shown.length && isImageNote(text) ? '' : text
  return (
    <div className="bubble-wrap">
      <div className="bubble">
        {shown.length > 0 && (
          <div className="shot-row">
            {shown.map((src, index) => (
              <span key={index} className="shot-card"><img src={src} alt="" /></span>
            ))}
          </div>
        )}
        {caption ? <CiteText text={caption} /> : null}
      </div>
      {onResend && (
        <button className="resend" type="button" disabled={!canResend} onClick={onResend}>
          <Icon name="refresh" size={12} /> 重新发送
        </button>
      )}
    </div>
  )
}
