export interface DurationRule {
  standardMinutes: number
  firstSessionExtraMinutes: number
  laserBaseMinutes: number
  laserFirstSessionExtraMinutes: number
}

export const defaultDurationRule: DurationRule = {
  standardMinutes: 15,
  firstSessionExtraMinutes: 5,
  laserBaseMinutes: 20,
  laserFirstSessionExtraMinutes: 10,
}

export function isLaserSlug(slug: string): boolean {
  const s = slug.toLowerCase()
  if (/peel/.test(s)) return false
  return /laser|láser|depilacion|depilación/.test(s)
}

export function suggestDurationMinutes(
  slug: string,
  firstSession: boolean,
  rule: DurationRule = defaultDurationRule,
  catalogMinutes?: number | null,
): number {
  if (!slug) return 0
  if (catalogMinutes != null && catalogMinutes > 0) {
    const extra = isLaserSlug(slug) ? rule.laserFirstSessionExtraMinutes : rule.firstSessionExtraMinutes
    return catalogMinutes + (firstSession ? extra : 0)
  }
  if (isLaserSlug(slug)) {
    return rule.laserBaseMinutes + (firstSession ? rule.laserFirstSessionExtraMinutes : 0)
  }
  return rule.standardMinutes + (firstSession ? rule.firstSessionExtraMinutes : 0)
}
