export function getInitials(name: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

const AVATAR_COLORS = [
  '#7c4dff',
  '#5d87ff',
  '#13deb9',
  '#ffae1f',
  '#fa896b',
  '#ec4899',
  '#06b6d4',
  '#a855f7',
  '#22c55e',
  '#f97316',
] as const

export function avatarColor(seed: string): string {
  const s = seed && seed.length > 0 ? seed : '?'
  let hash = 0
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!
}