import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { fetchCalendarEvents } from '@/lib/data/calendar-events'
import { fetchPagos } from '@/lib/data/pagos'

const STATUS_BUCKETS: Record<string, readonly string[]> = {
  new: ['nuevo', 'new'],
  awaitingPhoto: ['en_conversacion'],
  quoteSent: ['cotizado'],
  awaitingDeposit: ['reservado'],
  preReservation: ['comprobante', 'comprobante_recibido'],
  confirmed: ['confirmado'],
  followUp: ['sin_respuesta'],
}

export type FunnelCounts = Record<string, number>

export type FunnelResult = {
  counts: FunnelCounts
  error: string | null
}

export async function fetchFunnelCounts(): Promise<FunnelResult> {
  const zero: FunnelCounts = {
    new: 0,
    awaitingPhoto: 0,
    quoteSent: 0,
    awaitingDeposit: 0,
    preReservation: 0,
    confirmed: 0,
    attended: 0,
    followUp: 0,
  }
  if (!isSupabaseConfigured()) return { counts: zero, error: null }

  const supabase = getSupabase()

  const [leadsRes, patientsRes] = await Promise.all([
    supabase.from('leads').select('status'),
    supabase.from('patients').select('id', { count: 'exact', head: true }),
  ])

  if (leadsRes.error) return { counts: zero, error: leadsRes.error.message }

  const counts: FunnelCounts = { ...zero }
  for (const row of (leadsRes.data as { status: string | null }[]) ?? []) {
    const status = (row.status ?? '').toLowerCase()
    for (const [key, values] of Object.entries(STATUS_BUCKETS)) {
      if (values.includes(status)) {
        counts[key] += 1
        break
      }
    }
  }
  counts.attended = patientsRes.count ?? 0

  return { counts, error: null }
}

export type TodaySummary = {
  scheduled: number
  attended: number
  cancellations: number
  pending: number
  confirmed: number
  dailyIncomeCash: number
  pendingCharges: number
  professionalsCount: number
  sucursales: string[]
  perTreatment: Record<string, number>
  myScheduled: number
  mySucursal: string | null
}

const EMPTY_TODAY: TodaySummary = {
  scheduled: 0,
  attended: 0,
  cancellations: 0,
  pending: 0,
  confirmed: 0,
  dailyIncomeCash: 0,
  pendingCharges: 0,
  professionalsCount: 0,
  sucursales: [],
  perTreatment: {},
  myScheduled: 0,
  mySucursal: null,
}

export async function fetchTodaySummary(
  professionalId?: string | null,
): Promise<TodaySummary> {
  if (!isSupabaseConfigured()) return EMPTY_TODAY
  const now = new Date()
  const startIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString()
  const endIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString()
  const todayStart = new Date(startIso)
  const todayEnd = new Date(endIso)

  const [eventsRes, pagosRes] = await Promise.all([
    fetchCalendarEvents(),
    fetchPagos(startIso, endIso),
  ])

  const todays = (eventsRes.data ?? []).filter((e) => e.start <= todayEnd && e.end >= todayStart)
  const active = todays.filter((e) => e.status !== 'cancelado')

  const perTreatment: Record<string, number> = {}
  const pros = new Set<string>()
  const sucs = new Set<string>()
  for (const e of active) {
    if (e.treatmentSlug) perTreatment[e.treatmentSlug] = (perTreatment[e.treatmentSlug] ?? 0) + 1
    if (e.professionalId) pros.add(e.professionalId)
    if (e.sucursal) sucs.add(e.sucursal)
  }

  const dailyIncomeCash = (pagosRes.data ?? [])
    .filter((p) => p.method === 'efectivo')
    .reduce((sum, p) => sum + p.amount, 0)
  const pendingCharges = active
    .filter((e) => !e.charged)
    .reduce((sum, e) => sum + (e.totalAmount ?? 0), 0)

  const mine = professionalId ? active.filter((e) => e.professionalId === professionalId) : []

  return {
    scheduled: active.length,
    attended: todays.filter((e) => e.status === 'atendido').length,
    cancellations: todays.filter((e) => e.status === 'cancelado').length,
    pending: todays.filter((e) => e.status === 'pendiente').length,
    confirmed: todays.filter((e) => e.status === 'confirmado').length,
    dailyIncomeCash,
    pendingCharges,
    professionalsCount: pros.size,
    sucursales: [...sucs],
    perTreatment,
    myScheduled: mine.length,
    mySucursal: mine.find((e) => e.sucursal)?.sucursal ?? null,
  }
}
