export type TreatmentColor = {
  slug: string
  bgClass: string
  textClass: string
  dotClass: string
  hex: string
  emoji: string
  icon: string
  labelKey: string
}

const DEFAULT_COLOR: TreatmentColor = {
  slug: 'other',
  bgClass: 'bg-muted/40 dark:bg-darkmuted/40',
  textClass: 'text-link dark:text-darklink',
  dotClass: 'bg-link dark:bg-darklink',
  hex: '#8a94a6',
  emoji: '⬜',
  icon: 'solar:question-square-line-duotone',
  labelKey: 'treatments.category.other',
}

const PALETTE: Record<string, TreatmentColor> = {
  tatuaje: {
    slug: 'tatuaje',
    bgClass: 'bg-lightwarning',
    textClass: 'text-warning',
    dotClass: 'bg-warning',
    hex: '#ffae1f',
    emoji: '🟨',
    icon: 'solar:pen-new-square-line-duotone',
    labelKey: 'treatments.category.tatuaje',
  },
  depilacion: {
    slug: 'depilacion',
    bgClass: 'bg-pink-500/15',
    textClass: 'text-pink-500',
    dotClass: 'bg-pink-500',
    hex: '#ec4899',
    emoji: '🩷',
    icon: 'solar:bolt-line-duotone',
    labelKey: 'treatments.category.depilacion',
  },
  melasma: {
    slug: 'melasma',
    bgClass: 'bg-lightsecondary',
    textClass: 'text-secondary',
    dotClass: 'bg-secondary',
    hex: '#49beff',
    emoji: '🟦',
    icon: 'solar:user-rounded-line-duotone',
    labelKey: 'treatments.category.melasma',
  },
  endolift: {
    slug: 'endolift',
    bgClass: 'bg-lightsuccess',
    textClass: 'text-success',
    dotClass: 'bg-success',
    hex: '#13deb9',
    emoji: '🟩',
    icon: 'solar:magic-stick-3-line-duotone',
    labelKey: 'treatments.category.endolift',
  },
  acne: {
    slug: 'acne',
    bgClass: 'bg-orange-500/15',
    textClass: 'text-orange-500',
    dotClass: 'bg-orange-500',
    hex: '#f97316',
    emoji: '🟧',
    icon: 'solar:droplet-line-duotone',
    labelKey: 'treatments.category.acne',
  },
  microblading: {
    slug: 'microblading',
    bgClass: 'bg-purple-500/15',
    textClass: 'text-purple-500',
    dotClass: 'bg-purple-500',
    hex: '#a855f7',
    emoji: '🟪',
    icon: 'solar:pen-2-line-duotone',
    labelKey: 'treatments.category.microblading',
  },
  facial: {
    slug: 'facial',
    bgClass: 'bg-lightinfo',
    textClass: 'text-info',
    dotClass: 'bg-info',
    hex: '#539bff',
    emoji: '🟦',
    icon: 'solar:health-line-duotone',
    labelKey: 'treatments.category.facial',
  },
  cancelado: {
    slug: 'cancelado',
    bgClass: 'bg-gray-400/15',
    textClass: 'text-gray-500',
    dotClass: 'bg-gray-400',
    hex: '#9ca3af',
    emoji: '⬜',
    icon: 'solar:close-circle-line-duotone',
    labelKey: 'treatments.category.cancelado',
  },
}

export function inferTreatmentSlug(label: string): string {
  const l = label.toLowerCase()
  if (l.includes('tatuaj')) return 'tatuaje'
  if (l.includes('depila') || l.includes('láser') || l.includes('laser'))
    return 'depilacion'
  if (l.includes('melasma')) return 'melasma'
  if (l.includes('endolift')) return 'endolift'
  if (l.includes('acné') || l.includes('acne')) return 'acne'
  if (l.includes('microblading')) return 'microblading'
  if (l.includes('facial') || l.includes('laserpeel') || l.includes('foliculitis'))
    return 'facial'
  if (l.includes('cancel')) return 'cancelado'
  return 'other'
}

export function getTreatmentColor(label: string): TreatmentColor {
  return PALETTE[inferTreatmentSlug(label)] ?? DEFAULT_COLOR
}

export function getTreatmentColorBySlug(slug: string): TreatmentColor {
  return PALETTE[slug] ?? DEFAULT_COLOR
}

export const TREATMENT_SLUGS_ORDERED: readonly string[] = [
  'tatuaje',
  'depilacion',
  'melasma',
  'endolift',
  'acne',
  'microblading',
  'facial',
] as const