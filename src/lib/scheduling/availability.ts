export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type DayPattern =
  | { type: 'weekly'; weekdays: Weekday[] }
  | { type: 'monthly_ordinal'; days: { weekday: Weekday; ordinal: number }[] }
  | { type: 'alternating'; anchorMonday: string; groups: Weekday[][] }
  | {
      type: 'monthly_cycle'
      ordinal?: number
      anchorWeekday?: Weekday
      shiftAnchorOnHoliday?: boolean
      dayOffsets?: number[]
      entries?: { weekOffset: number; weekday: Weekday }[]
    }

export interface AvailabilityRule {
  id: string
  sucursal: string
  professionalId?: string | null
  treatmentSlugs: string[]
  treatmentExclude?: string[]
  pattern: DayPattern
  openMin: number
  closeMin: number
  active: boolean
  label?: string
}

export interface AvailabilityExclusion {
  id: string
  sucursal: string
  treatmentSlugs: string[]
  triggerSlugs?: string[]
  whenActiveIn: string[]
  active: boolean
  label?: string
}

export interface AvailabilityWindow {
  open: boolean
  openMin?: number
  closeMin?: number
}

function dayOf(dateStr: string): { day: number; weekday: Weekday } {
  const dt = new Date(`${dateStr}T12:00:00.000Z`)
  return { day: dt.getUTCDate(), weekday: dt.getUTCDay() as Weekday }
}

function ordinalInMonth(day: number): number {
  return Math.floor((day - 1) / 7) + 1
}

function isLastWeekdayOfMonth(dateStr: string): boolean {
  const dt = new Date(`${dateStr}T12:00:00.000Z`)
  const month = dt.getUTCMonth()
  dt.setUTCDate(dt.getUTCDate() + 7)
  return dt.getUTCMonth() !== month
}

function mondayOf(dateStr: string): Date {
  const dt = new Date(`${dateStr}T12:00:00.000Z`)
  const wd = dt.getUTCDay()
  const diff = wd === 0 ? -6 : 1 - wd
  dt.setUTCDate(dt.getUTCDate() + diff)
  return dt
}

function nthWeekdayOfMonth(year: number, month0: number, weekday: Weekday, ordinal: number): Date {
  const first = new Date(Date.UTC(year, month0, 1, 12))
  const offset = (weekday - first.getUTCDay() + 7) % 7
  return new Date(Date.UTC(year, month0, 1 + offset + (ordinal - 1) * 7, 12))
}

export function matchesPattern(
  dateStr: string,
  pattern: DayPattern,
  isHoliday?: (dateStr: string) => boolean,
): boolean {
  const { day, weekday } = dayOf(dateStr)
  switch (pattern.type) {
    case 'weekly':
      return pattern.weekdays.includes(weekday)
    case 'monthly_ordinal':
      return pattern.days.some((o) => {
        if (o.weekday !== weekday) return false
        return o.ordinal === -1 ? isLastWeekdayOfMonth(dateStr) : ordinalInMonth(day) === o.ordinal
      })
    case 'alternating': {
      const groups = pattern.groups
      if (groups.length === 0) return false
      const anchor = mondayOf(pattern.anchorMonday)
      const wkMonday = mondayOf(dateStr)
      const weeks = Math.round((wkMonday.getTime() - anchor.getTime()) / (7 * 86_400_000))
      const idx = ((weeks % groups.length) + groups.length) % groups.length
      return (groups[idx] ?? []).includes(weekday)
    }
    case 'monthly_cycle': {
      const ord = pattern.ordinal ?? 2
      const aw = pattern.anchorWeekday ?? 1
      const offsets = pattern.dayOffsets
      const useOffsets = !!offsets && offsets.length > 0
      if (!useOffsets && (!pattern.entries || pattern.entries.length === 0)) return false
      const dt = new Date(`${dateStr}T12:00:00.000Z`)
      const y = dt.getUTCFullYear()
      const m = dt.getUTCMonth()
      const candidates: [number, number][] = [
        [y, m],
        m === 0 ? [y - 1, 11] : [y, m - 1],
      ]
      const sameYMD = (t: Date) =>
        t.getUTCFullYear() === dt.getUTCFullYear() &&
        t.getUTCMonth() === dt.getUTCMonth() &&
        t.getUTCDate() === dt.getUTCDate()
      for (const [cy, cm] of candidates) {
        const anchor = nthWeekdayOfMonth(cy, cm, aw, ord)
        const shiftOnHoliday = pattern.shiftAnchorOnHoliday !== false
        const anchorIsHoliday =
          shiftOnHoliday && !!isHoliday && ord > 1 && isHoliday(anchor.toISOString().slice(0, 10))
        if (useOffsets) {
          for (const off of offsets) {
            const target = new Date(anchor.getTime())
            target.setUTCDate(anchor.getUTCDate() + (anchorIsHoliday && off === 0 ? -7 : off))
            if (sameYMD(target)) return true
          }
        } else {
          for (const e of pattern.entries!) {
            const shift = anchorIsHoliday && e.weekOffset === 0 && e.weekday === aw
            const base = shift ? nthWeekdayOfMonth(cy, cm, aw, ord - 1) : anchor
            const dayFromMonday = (e.weekday + 6) % 7
            const target = new Date(base.getTime())
            target.setUTCDate(base.getUTCDate() + (shift ? 0 : e.weekOffset * 7 + dayFromMonday))
            if (sameYMD(target)) return true
          }
        }
      }
      return false
    }
    default:
      return false
  }
}

function ruleApplies(
  rule: AvailabilityRule,
  sucursal: string,
  slug: string,
  professionalId?: string,
  requireOwnRule?: boolean,
): boolean {
  if (!rule.active || rule.sucursal !== sucursal) return false
  if (rule.treatmentSlugs.length > 0 && !rule.treatmentSlugs.includes(slug)) return false
  if (rule.treatmentExclude && rule.treatmentExclude.includes(slug)) return false
  if (professionalId) {
    if (rule.professionalId != null && rule.professionalId !== professionalId) return false
    if (requireOwnRule && rule.professionalId == null) return false
  }
  return true
}

export function openWindowsFor(
  dateStr: string,
  sucursal: string,
  slug: string,
  rules: readonly AvailabilityRule[],
  professionalId?: string,
  isHoliday?: (dateStr: string) => boolean,
  requireOwnRule?: boolean,
): { openMin: number; closeMin: number }[] {
  return rules
    .filter(
      (r) =>
        ruleApplies(r, sucursal, slug, professionalId, requireOwnRule) &&
        matchesPattern(dateStr, r.pattern, isHoliday),
    )
    .map((r) => ({ openMin: r.openMin, closeMin: r.closeMin }))
}

export function isTreatmentActive(
  dateStr: string,
  sucursal: string,
  slug: string,
  rules: readonly AvailabilityRule[],
  professionalId?: string,
  isHoliday?: (dateStr: string) => boolean,
  requireOwnRule?: boolean,
): boolean {
  return openWindowsFor(dateStr, sucursal, slug, rules, professionalId, isHoliday, requireOwnRule).length > 0
}

function rulePriority(pattern: DayPattern): number {
  switch (pattern.type) {
    case 'monthly_cycle':
      return 3
    case 'alternating':
    case 'monthly_ordinal':
      return 2
    default:
      return 1
  }
}

export function professionalSucursalesOn(
  dateStr: string,
  professionalId: string,
  rules: readonly AvailabilityRule[],
  isHoliday?: (dateStr: string) => boolean,
): Set<string> {
  const matching = rules.filter(
    (r) => r.active && r.professionalId === professionalId && matchesPattern(dateStr, r.pattern, isHoliday),
  )
  if (matching.length === 0) return new Set<string>()
  let maxP = 1
  for (const r of matching) maxP = Math.max(maxP, rulePriority(r.pattern))
  const out = new Set<string>()
  for (const r of matching) if (rulePriority(r.pattern) === maxP) out.add(r.sucursal)
  return out
}

export function professionalsFor(
  dateStr: string,
  sucursal: string,
  slug: string,
  rules: readonly AvailabilityRule[],
  isHoliday?: (dateStr: string) => boolean,
): string[] {
  const set = new Set<string>()
  for (const r of rules) {
    if (ruleApplies(r, sucursal, slug) && matchesPattern(dateStr, r.pattern, isHoliday) && r.professionalId) {
      const resolved = professionalSucursalesOn(dateStr, r.professionalId, rules, isHoliday)
      if (resolved.size > 0 && !resolved.has(sucursal)) continue
      set.add(r.professionalId)
    }
  }
  return [...set]
}

export function availabilityFor(
  dateStr: string,
  sucursal: string,
  slug: string,
  rules: readonly AvailabilityRule[],
  exclusions: readonly AvailabilityExclusion[] = [],
  professionalId?: string,
  isHoliday?: (dateStr: string) => boolean,
  requireOwnRule?: boolean,
): AvailabilityWindow {
  const windows = openWindowsFor(dateStr, sucursal, slug, rules, professionalId, isHoliday, requireOwnRule)
  if (windows.length === 0) return { open: false }

  const resolved = professionalId
    ? professionalSucursalesOn(dateStr, professionalId, rules, isHoliday)
    : null
  if (resolved && resolved.size > 0 && !resolved.has(sucursal)) return { open: false }

  for (const ex of exclusions) {
    if (!ex.active || ex.sucursal !== sucursal) continue
    if (ex.treatmentSlugs.length > 0 && !ex.treatmentSlugs.includes(slug)) continue
    const triggers =
      ex.triggerSlugs && ex.triggerSlugs.length > 0
        ? ex.triggerSlugs
        : ex.treatmentSlugs.length > 0
          ? ex.treatmentSlugs
          : [slug]
    const blockedElsewhere = ex.whenActiveIn.some((other) =>
      triggers.some((ts) =>
        resolved
          ? resolved.has(other) &&
            isTreatmentActive(dateStr, other, ts, rules, professionalId, isHoliday, true)
          : isTreatmentActive(dateStr, other, ts, rules),
      ),
    )
    if (blockedElsewhere) return { open: false }
  }

  const openMin = Math.min(...windows.map((w) => w.openMin))
  const closeMin = Math.max(...windows.map((w) => w.closeMin))
  return { open: true, openMin, closeMin }
}

export function anyTreatmentAvailability(
  dateStr: string,
  sucursal: string,
  slugs: readonly string[],
  rules: readonly AvailabilityRule[],
  exclusions: readonly AvailabilityExclusion[] = [],
): AvailabilityWindow {
  if (slugs.length === 0) return { open: true }
  let openMin = Number.POSITIVE_INFINITY
  let closeMin = Number.NEGATIVE_INFINITY
  let open = false
  for (const slug of slugs) {
    const w = availabilityFor(dateStr, sucursal, slug, rules, exclusions)
    if (w.open) {
      open = true
      openMin = Math.min(openMin, w.openMin ?? openMin)
      closeMin = Math.max(closeMin, w.closeMin ?? closeMin)
    }
  }
  return open ? { open: true, openMin, closeMin } : { open: false }
}

export function genericAvailability(
  dateStr: string,
  sucursal: string,
  slug: string,
  rules: readonly AvailabilityRule[],
  isHoliday?: (dateStr: string) => boolean,
): AvailabilityWindow {
  let openMin = Number.POSITIVE_INFINITY
  let closeMin = Number.NEGATIVE_INFINITY
  let open = false
  for (const r of rules) {
    if (!r.active || r.professionalId != null || r.sucursal !== sucursal) continue
    if (r.treatmentSlugs.length > 0 && !r.treatmentSlugs.includes(slug)) continue
    if (r.treatmentExclude && r.treatmentExclude.includes(slug)) continue
    if (!matchesPattern(dateStr, r.pattern, isHoliday)) continue
    open = true
    openMin = Math.min(openMin, r.openMin)
    closeMin = Math.max(closeMin, r.closeMin)
  }
  return open ? { open: true, openMin, closeMin } : { open: false }
}
