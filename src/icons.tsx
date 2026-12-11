import type { ReactNode } from 'react'

export type IconName =
  | 'plus' | 'search' | 'layout' | 'folder' | 'message' | 'check' | 'settings'
  | 'bolt' | 'shield' | 'up' | 'chevron' | 'right' | 'more' | 'file' | 'terminal'
  | 'preview' | 'globe' | 'box' | 'refresh' | 'trash' | 'copy' | 'external'
  | 'lock' | 'code' | 'chart' | 'plug' | 'book' | 'beaker' | 'eye' | 'x'
  | 'panel' | 'star' | 'stop'

const common = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

const paths: Record<IconName, ReactNode> = {
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  layout: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  folder: <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10z" />,
  message: <path d="M6 6.5h12a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2H10l-4 3v-3H6a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2z" />,
  check: <path d="M5 12.5l4.2 4.2L19 7.5" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.2M12 18.3v2.2M4.8 6.2l1.6 1.6M17.6 16.2l1.6 1.6M3.5 12h2.2M18.3 12h2.2M4.8 17.8l1.6-1.6M17.6 7.8l1.6-1.6" /></>,
  bolt: <path d="M13 2.5L5 13.5h6.2L10 21.5l8.5-11H12.2L13 2.5z" />,
  shield: <path d="M12 3.2l7.2 3.2v5.4c0 4.4-3 6.8-7.2 8-4.2-1.2-7.2-3.6-7.2-8V6.4L12 3.2z" />,
  up: <path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" />,
  chevron: <path d="M6 9.5L12 15l6-5.5" />,
  right: <path d="M9 6l6 6-6 6" />,
  more: <><circle cx="6" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="18" cy="12" r="1" fill="currentColor" stroke="none" /></>,
  file: <><path d="M14 3.5H7.5A2 2 0 0 0 5.5 5.5v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9l-4.5-6z" /><path d="M14 3.5V9h5" /></>,
  terminal: <path d="M5 16.5L10.5 12 5 7.5M12.5 17.5h6.5" />,
  preview: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M3.5 9h17" /></>,
  globe: <><circle cx="12" cy="12" r="8" /><path d="M4 12h16M12 4c2.2 2.4 3.3 5.1 3.3 8S14.2 17.6 12 20c-2.2-2.4-3.3-5.1-3.3-8S9.8 6.4 12 4z" /></>,
  box: <path d="M12 3.5l7.5 4v9L12 20.5 4.5 16.5v-9L12 3.5zM12 12l7.5-4.5M12 12v8.5M12 12L4.5 7.5" />,
  refresh: <path d="M20 12a8 8 0 1 1-2.2-5.5M20 5v4.5h-4.5" />,
  trash: <path d="M5 7.5h14M9.5 7.5V5.5h5v2M8 7.5l.8 11h6.4l.8-11" />,
  copy: <><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M6 16H5.5A2 2 0 0 1 3.5 14V5.5A2 2 0 0 1 5.5 3.5H14A2 2 0 0 1 16 5.5V6" /></>,
  external: <path d="M14 5h5v5M19 5l-8 8M10 6H6.5A2 2 0 0 0 4.5 8v9.5a2 2 0 0 0 2 2H16a2 2 0 0 0 2-2V14" />,
  lock: <><rect x="5.5" y="10.5" width="13" height="9" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  code: <path d="M9 8L5 12l4 4M15 8l4 4-4 4" />,
  chart: <path d="M5 19V10M12 19V5M19 19v-7" />,
  plug: <path d="M8 8V4M16 8V4M7 8h10v3a5 5 0 0 1-10 0V8zM12 16v4" />,
  book: <path d="M5 5.5A2 2 0 0 1 7 3.5h12v15H7a2 2 0 0 0-2 2v-15zM5 18.5A2 2 0 0 1 7 16.5h12" />,
  beaker: <path d="M9 3.5h6M10 3.5v5L5.5 18a3 3 0 0 0 2.6 4.5h7.8a3 3 0 0 0 2.6-4.5L14 8.5v-5" />,
  eye: <><path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.5" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  panel: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M9 5v14" /></>,
  star: <path d="M12 3.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 17.6l.9-5L4.8 9.1l5-.7L12 3.8z" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" />,
}

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...common}>
      {paths[name]}
    </svg>
  )
}
