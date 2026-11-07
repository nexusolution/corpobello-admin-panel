import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import type { TranslationKey } from '@/lib/i18n/dictionaries'

export type RescheduleEntry = {
  at: string
  by: string | null
  byName: string | null
  fromStart: string
  fromEnd: string
  fromSucursal: string | null
  fromProfessionalId: string | null
  toStart: string
  reason: string | null
}

export type TurnoTreatment = {
  slug: string
  subtotal: number | null
  discount: number | null
}

export const TURNO_STATUSES = [
  'consulta',
  'presupuestado',
  'pre_reserva',
  'reservado',
  'pendiente_deposito',
  'sena_parcial',
  'pendiente',
  'confirmado',
  'confirmado_paciente',
  'reprogramado',
  'reprogramacion_solicitada',
  'en_sala',
  'en_atencion',
  'atendido',
  'ausente',
  'cancelado',
] as const
export type TurnoStatus = (typeof TURNO_STATUSES)[number]

export const STATUS_COLORS: Record<TurnoStatus, string> = {
  consulta: '#38bdf8',
  presupuestado: '#eab308',
  pre_reserva: '#b0bec5',
  reservado: '#7c4dff',
  pendiente_deposito: '#f59e0b',
  sena_parcial: '#ec4899',
  pendiente: '#ffae1f',
  confirmado: '#13deb9',
  confirmado_paciente: '#16a34a',
  reprogramado: '#06b6d4',
  reprogramacion_solicitada: '#f97316',
  en_sala: '#a855f7',
  en_atencion: '#5d87ff',
  atendido: '#22c55e',
  ausente: '#8a94a6',
  cancelado: '#fa896b',
}

export const STATUS_LABEL_KEY: Record<TurnoStatus, TranslationKey> = {
  consulta: 'agenda.status.consulta',
  presupuestado: 'agenda.status.presupuestado',
  pre_reserva: 'agenda.status.preReserva',
  reservado: 'agenda.status.reserved',
  pendiente_deposito: 'agenda.status.pendingDeposit',
  sena_parcial: 'agenda.status.partialDeposit',
  pendiente: 'agenda.status.pending',
  confirmado: 'agenda.status.confirmed',
  confirmado_paciente: 'agenda.status.confirmedByPatient',
  reprogramado: 'agenda.status.rescheduled',
  reprogramacion_solicitada: 'agenda.status.rescheduleRequested',
  en_sala: 'agenda.status.inRoom',
  en_atencion: 'agenda.status.inSession',
  atendido: 'agenda.status.attended',
  ausente: 'agenda.status.absent',
  cancelado: 'agenda.status.cancelled',
}

export const SUCURSALES = ['caballito', 'merlo', 'moreno'] as const
export type Sucursal = (typeof SUCURSALES)[number]

export const PRE_RESERVA_TTL_HOURS = 48

export const DEPOSIT_STATUSES = [
  'pendiente',
  'recibido',
  'verificado',
  'rechazado',
] as const
export type DepositStatus = (typeof DEPOSIT_STATUSES)[number]

export type CalendarEvent = {
  id: string
  title: string
  start: Date
  end: Date
  allDay: boolean
  status: TurnoStatus
  charged: boolean
  patientId: string | null
  patientName: string | null
  professionalId: string | null
  sucursal: string | null
  treatmentSlug: string | null
  observaciones: string | null
  packId: string | null
  depositAmount: number | null
  depositDate: string | null
  depositReceived: boolean
  depositStatus: DepositStatus
  depositRejectionReason: string | null
  totalAmount: number | null
  rescheduleReason: string | null
  rescheduleHistory: RescheduleEntry[]
  treatments: TurnoTreatment[]
  laserSex: 'mujer' | 'varon' | null
  laserZones: string[]
  bodyZones: string[]
  firstSession: boolean
  createdAt: Date
}

type Row = {
  id: string
  title: string
  starts_at: string
  ends_at: string
  all_day: boolean
  status: string
  charged: boolean
  patient_id: string | null
  professional_id: string | null
  sucursal: string | null
  treatment_slug: string | null
  observaciones: string | null
  pack_id: string | null
  deposit_amount: number | string | null
  deposit_date: string | null
  deposit_received: boolean | null
  deposit_status: string | null
  deposit_rejection_reason: string | null
  total_amount: number | string | null
  reschedule_reason: string | null
  reschedule_history: RescheduleEntry[] | null
  treatments: TurnoTreatment[] | null
  laser_sex: string | null
  laser_zones: string[] | null
  body_zones: string[] | null
  first_session: boolean | null
  created_at: string
  patient: { full_name: string | null } | { full_name: string | null }[] | null
}

function normalizeDepositStatus(s: string | null): DepositStatus {
  return (DEPOSIT_STATUSES as readonly string[]).includes(s ?? '')
    ? (s as DepositStatus)
    : 'pendiente'
}

function normalizeStatus(s: string): TurnoStatus {
  return (s ? s : 'pendiente') as TurnoStatus
}

function embeddedName(rel: Row['patient']): string | null {
  const r = Array.isArray(rel) ? rel[0] : rel
  return r?.full_name?.trim() || null
}

function rowToEvent(r: Row): CalendarEvent {
  return {
    id: r.id,
    title: r.title,
    start: new Date(r.starts_at),
    end: new Date(r.ends_at),
    allDay: r.all_day,
    status: normalizeStatus(r.status),
    charged: r.charged,
    patientId: r.patient_id,
    patientName: embeddedName(r.patient),
    professionalId: r.professional_id,
    sucursal: r.sucursal,
    treatmentSlug: r.treatment_slug,
    observaciones: r.observaciones,
    packId: r.pack_id,
    depositAmount: r.deposit_amount == null ? null : Number(r.deposit_amount),
    depositDate: r.deposit_date,
    depositReceived: !!r.deposit_received,
    depositStatus: normalizeDepositStatus(r.deposit_status),
    depositRejectionReason: r.deposit_rejection_reason,
    totalAmount: r.total_amount == null ? null : Number(r.total_amount),
    rescheduleReason: r.reschedule_reason,
    rescheduleHistory: Array.isArray(r.reschedule_history) ? r.reschedule_history : [],
    treatments:
      Array.isArray(r.treatments) && r.treatments.length > 0
        ? r.treatments
        : r.treatment_slug
          ? [{ slug: r.treatment_slug, subtotal: null, discount: null }]
          : [],
    laserSex: r.laser_sex === 'mujer' || r.laser_sex === 'varon' ? r.laser_sex : null,
    laserZones: r.laser_zones ?? [],
    bodyZones: r.body_zones ?? [],
    firstSession: r.first_session ?? false,
    createdAt: new Date(r.created_at),
  }
}

export function isExpiredReserva(e: CalendarEvent, now: Date = new Date()): boolean {
  if (e.status !== 'reservado') return false
  return now.getTime() - e.createdAt.getTime() > PRE_RESERVA_TTL_HOURS * 3600_000
}

export async function autoCancelExpiredReservas(): Promise<{
  cancelled: number
  error: string | null
}> {
  if (!isSupabaseConfigured()) return { cancelled: 0, error: null }
  const cutoff = new Date(Date.now() - PRE_RESERVA_TTL_HOURS * 3600_000).toISOString()
  const { data, error } = await getSupabase()
    .from('calendar_events')
    .update({
      status: 'cancelado',
      color: STATUS_COLORS.cancelado,
      updated_at: new Date().toISOString(),
    })
    .eq('status', 'reservado')
    .lt('created_at', cutoff)
    .select('id')
  if (error) return { cancelled: 0, error: error.message }
  return { cancelled: (data as { id: string }[] | null)?.length ?? 0, error: null }
}

const SELECT =
  'id, title, starts_at, ends_at, all_day, status, charged, patient_id, professional_id, sucursal, treatment_slug, observaciones, pack_id, deposit_amount, deposit_date, deposit_received, deposit_status, deposit_rejection_reason, total_amount, reschedule_reason, reschedule_history, treatments, laser_sex, laser_zones, body_zones, first_session, created_at, patient:patient_id (full_name)'

export async function fetchCalendarEvents(): Promise<{
  data: CalendarEvent[]
  error: string | null
}> {
  if (!isSupabaseConfigured()) return { data: [], error: null }
  const { data, error } = await getSupabase()
    .from('calendar_events')
    .select(SELECT)
    .order('starts_at', { ascending: true })
  if (error) return { data: [], error: error.message }
  return { data: (data as Row[]).map(rowToEvent), error: null }
}

export type CalendarEventInput = {
  title: string
  start: Date
  end: Date
  allDay: boolean
  status: TurnoStatus
  charged: boolean
  patientId: string | null
  professionalId: string | null
  sucursal: string | null
  treatmentSlug: string | null
  observaciones: string | null
  packId: string | null
  depositAmount: number | null
  depositDate: string | null
  depositReceived: boolean
  totalAmount: number | null
  laserSex: 'mujer' | 'varon' | null
  laserZones: string[]
  bodyZones?: string[]
  rescheduleReason?: string | null
  rescheduleHistory?: RescheduleEntry[]
  treatments?: TurnoTreatment[]
  firstSession?: boolean
}

function toPayload(input: CalendarEventInput) {
  const payload: Record<string, unknown> = {
    title: input.title,
    starts_at: input.start.toISOString(),
    ends_at: input.end.toISOString(),
    all_day: input.allDay,
    status: input.status,
    charged: input.charged,
    patient_id: input.patientId,
    professional_id: input.professionalId,
    sucursal: input.sucursal,
    treatment_slug: input.treatmentSlug,
    observaciones: input.observaciones,
    pack_id: input.packId,
    deposit_amount: input.depositAmount,
    deposit_date: input.depositDate,
    deposit_received: input.depositReceived,
    total_amount: input.totalAmount,
    laser_sex: input.laserSex,
    laser_zones: input.laserZones,
    color: STATUS_COLORS[input.status] ?? '#8a94a6',
  }
  if (input.rescheduleReason !== undefined) payload.reschedule_reason = input.rescheduleReason
  if (input.rescheduleHistory !== undefined) payload.reschedule_history = input.rescheduleHistory
  if (input.treatments !== undefined) {
    payload.treatments = input.treatments
    if (input.treatments.length > 0) payload.treatment_slug = input.treatments[0]!.slug
  }
  if (input.bodyZones !== undefined) payload.body_zones = input.bodyZones
  if (input.firstSession !== undefined) payload.first_session = input.firstSession
  return payload
}

export async function createCalendarEvent(
  input: CalendarEventInput,
): Promise<{ data: CalendarEvent | null; error: string | null }> {
  if (!isSupabaseConfigured()) return { data: null, error: null }
  const { data: userData } = await getSupabase().auth.getUser()
  const createdBy = userData?.user?.id ?? null
  const { data, error } = await getSupabase()
    .from('calendar_events')
    .insert({ ...toPayload(input), created_by: createdBy })
    .select(SELECT)
    .single()
  if (error) return { data: null, error: error.message }
  return { data: rowToEvent(data as Row), error: null }
}

export async function setDepositStatus(
  id: string,
  status: DepositStatus,
  rejectionReason?: string | null,
): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { data: userData } = await getSupabase().auth.getUser()
  const verifiedBy = userData?.user?.id ?? null
  const decided = status === 'verificado' || status === 'rechazado'
  const { error } = await getSupabase()
    .from('calendar_events')
    .update({
      deposit_status: status,
      deposit_received: status === 'verificado',
      deposit_verified_at: decided ? new Date().toISOString() : null,
      deposit_verified_by: decided ? verifiedBy : null,
      deposit_rejection_reason:
        status === 'rechazado' ? (rejectionReason ?? null) : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  return error ? error.message : null
}

export async function updateCalendarEvent(
  id: string,
  input: CalendarEventInput,
): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { error } = await getSupabase()
    .from('calendar_events')
    .update({ ...toPayload(input), updated_at: new Date().toISOString() })
    .eq('id', id)
  return error ? error.message : null
}

export async function deleteCalendarEvent(id: string): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { error } = await getSupabase().from('calendar_events').delete().eq('id', id)
  return error ? error.message : null
}

export async function getCurrentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { data } = await getSupabase().auth.getUser()
  return data?.user?.id ?? null
}

export type PatientOption = { id: string; name: string; dni: string | null }

export async function searchPatients(query: string): Promise<PatientOption[]> {
  if (!isSupabaseConfigured()) return []
  const q = query.trim()
  let req = getSupabase()
    .from('patients')
    .select('id, full_name, whatsapp_phone, dni')
    .order('full_name', { ascending: true })
    .limit(20)
  if (q) {
    const digits = q.replace(/\D/g, '')
    const parts = [`full_name.ilike.%${q}%`]
    if (digits.length >= 3) parts.push(`dni.ilike.%${digits}%`)
    req = req.or(parts.join(','))
  }
  const { data, error } = await req
  if (error || !data) return []
  return (
    data as { id: string; full_name: string | null; whatsapp_phone: string | null; dni: string | null }[]
  ).map((r) => ({ id: r.id, name: r.full_name?.trim() || r.whatsapp_phone || 'Sin nombre', dni: r.dni }))
}

export type PatientBasics = {
  id: string
  fullName: string
  dni: string | null
  email: string | null
  phone: string | null
  birthdate: string | null
  sucursal: string | null
  status: string | null
}

export async function fetchPatientBasics(id: string): Promise<PatientBasics | null> {
  if (!isSupabaseConfigured()) return null
  const { data } = await getSupabase()
    .from('patients')
    .select('id, full_name, whatsapp_phone, email, dni, birthdate, sucursal, status')
    .eq('id', id)
    .single<{
      id: string
      full_name: string | null
      whatsapp_phone: string | null
      email: string | null
      dni: string | null
      birthdate: string | null
      sucursal: string | null
      status: string | null
    }>()
  if (!data) return null
  return {
    id: data.id,
    fullName: data.full_name?.trim() || data.whatsapp_phone || 'Sin nombre',
    dni: data.dni,
    email: data.email,
    phone: data.whatsapp_phone,
    birthdate: data.birthdate,
    sucursal: data.sucursal,
    status: data.status,
  }
}
