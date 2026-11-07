export type Sucursal = 'caballito' | 'merlo' | 'moreno'

export function phoneLast4(phone: string | null | undefined): string {
  if (!phone) return '----'
  const digits = phone.replace(/\D/g, '')
  return digits.slice(-4).padStart(4, '·')
}

export function normalizeSucursal(value: unknown): Sucursal | null {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  if (v === 'caballito' || v === 'merlo' || v === 'moreno') return v
  return null
}

export function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return null
  return Math.max(0, Math.floor((Date.now() - then) / 86_400_000))
}

export function hoursSince(iso: string | null | undefined): number {
  if (!iso) return 0
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return 0
  return Math.max(0, (Date.now() - then) / 3_600_000)
}
