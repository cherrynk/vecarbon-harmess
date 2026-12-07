import { Icon } from '../icons'

const citePattern = /@([A-Za-z]:[\\/][^\n:]*|\/[^\n:]+):(\d+)-(\d+)/g

export function CiteText({ text }: { text: string }) {
  const parts: { cite: boolean; value: string }[] = []
  let last = 0
  for (const match of text.matchAll(citePattern)) {
    const index = match.index ?? 0
    if (index > last) parts.push({ cite: false, value: text.slice(last, index) })
    parts.push({ cite: true, value: match[0] })
    last = index + match[0].length
  }
  if (last < text.length) parts.push({ cite: false, value: text.slice(last) })
  if (!parts.some((part) => part.cite)) return <>{text}</>
  return (
    <>
      {parts.map((part, index) => part.cite
        ? (
          <span key={index} className="cite-chip" title={part.value}>
            <Icon name="terminal" size={13} />
            <span>{part.value}</span>
          </span>
        )
        : <span key={index} className="cite-plain">{part.value}</span>)}
    </>
  )
}
