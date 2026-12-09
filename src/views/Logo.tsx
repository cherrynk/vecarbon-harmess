const facet = 'M0 4H17L32 41L52 29L37 64H27L0 4Z'
const spark = 'M35 34L49 0H64L55 22L35 34Z'

export function Logo({ tone = 'brand' }: { tone?: 'brand' | 'gray' }) {
  const tile = tone === 'gray' ? '#E1E3EB' : '#6054DC'
  const mark = tone === 'gray' ? '#F7F8FB' : '#FFFFFF'
  return (
    <svg className="logo" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15.4" fill={tile} />
      <g fill={mark} transform="translate(10.75 10.75) scale(0.664)">
        <path d={facet} />
        <path d={spark} />
      </g>
    </svg>
  )
}
