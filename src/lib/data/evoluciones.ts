// Live Supabase read/write for clinical evolution records (Etapa 3, migration
// 0028 `evoluciones`). One row per attended session. RLS scopes a profesional to
// their own rows at the DB level; these helpers add no client-side scoping.
//
// This module covers the core record (create as draft, edit, close with
// signature) plus its session photos; the signed PDF lives in comprobante-pdf.ts.

import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { STATUS_COLORS } from '@/lib/data/calendar-events'
import { fetchTreatmentCatalog } from '@/lib/data/treatment-catalog'

// Session photos live in the same private bucket as bot patient photos (0026),
// under an evoluciones/<id>/ prefix, shown via short-lived signed URLs.
const MEDIA_BUCKET = 'patient-media'
const SIGNED_URL_TTL_SECONDS = 60 * 60

export type EvolucionStatus = 'borrador' | 'cerrada'

// Formas de pago del cierre (Doc 03 §9). El slug es estable y se guarda en la
// base; la etiqueta visible se resuelve por locale. No es contenido clínico ni
// precios: es la vía de cobro, ajustable si el cliente pide otras opciones.
export const PAYMENT_METHODS: { value: string; es: string; en: string }[] = [
  { value: 'efectivo', es: 'Efectivo', en: 'Cash' },
  { value: 'transferencia', es: 'Transferencia', en: 'Bank transfer' },
  { value: 'debito', es: 'Débito', en: 'Debit card' },
  { value: 'credito', es: 'Crédito', en: 'Credit card' },
  { value: 'mercadopago', es: 'Mercado Pago', en: 'Mercado Pago' },
  { value: 'otro', es: 'Otro', en: 'Other' },
]

// Etiqueta visible de una forma de pago. Cae al propio valor si es desconocido
// (p. ej. un dato viejo), así nunca se pierde lo guardado.
export function paymentMethodLabel(value: string | null, locale: string): string {
  if (!value) return ''
  const m = PAYMENT_METHODS.find((p) => p.value === value)
  if (!m) return value
  return locale === 'en' ? m.en : m.es
}

export type EvolucionPhoto = {
  id: string
  storagePath: string
  label: string | null
  url: string // signed
}

export type Evolucion = {
  id: string
  patientId: string
  patientName: string | null
  patientPhone: string | null
  professionalId: string | null
  professionalName: string | null
  calendarEventId: string | null
  treatmentSlug: string | null
  sessionDate: string // ISO
  notes: string | null
  status: EvolucionStatus
  signedAt: string | null
  pdfPath: string | null
  nextFollowup: string | null // 'YYYY-MM-DD'
  followupCompletedAt: string | null // ISO; set = seguimiento clínico resuelto
  followupNote: string | null // resultado del seguimiento
  // Structured per-treatment clinical parameters (equipo, fluencia, …), keyed by
  // field slug (see ficha-schemas.ts). Null/empty for free-text-only treatments.
  clinicalParams: Record<string, string> | null
  // Forma de pago del cierre (slug estable; ver PAYMENT_METHODS). Null sin dato.
  paymentMethod: string | null
  createdAt: string
  photos?: EvolucionPhoto[]
  pdfUrl?: string | null // signed URL for the comprobante PDF, when generated
  // Número de sesión de ESTE tratamiento dentro de la historia del paciente
  // (1 = primera), calculado sobre las filas cargadas. Null cuando no hay
  // tratamiento. Queda acotado por RLS, igual que la lista y el comprobante.
  sessionNumber?: number | null
  // Nombre del tratamiento tomado del catálogo (treatment_catalog.label). La UI
  // cae al slug prettificado cuando no se pudo resolver.
  treatmentLabel?: string | null
}

export type EvolucionDraft = {
  patientId: string
  professionalId?: string | null
  calendarEventId?: string | null
  treatmentSlug?: string | null
  sessionDate?: string
  notes?: string | null
  nextFollowup?: string | null
  clinicalParams?: Record<string, string> | null
  paymentMethod?: string | null
}

const SELECT =
  'id, patient_id, professional_id, calendar_event_id, treatment_slug, session_date, ' +
  'notes, status, signed_at, pdf_path, next_followup, followup_completed_at, followup_note, clinical_params, payment_method, created_at, ' +
  'patient:patient_id (full_name, whatsapp_phone), professional:professional_id (display_name)'

function embedded<T>(rel: T | T[] | null | undefined): T | null {
  return Array.isArray(rel) ? (rel[0] ?? null) : (rel ?? null)
}

function mapRow(row: any): Evolucion {
  return {
    id: row.id,
    patientId: row.patient_id,
    patientName:
      embedded<{ full_name: string | null }>(row.patient)?.full_name?.trim() || null,
    patientPhone:
      embedded<{ whatsapp_phone: string | null }>(row.patient)?.whatsapp_phone ?? null,
    professionalId: row.professional_id ?? null,
    professionalName:
      embedded<{ display_name: string | null }>(row.professional)?.display_name?.trim() ||
      null,
    calendarEventId: row.calendar_event_id ?? null,
    treatmentSlug: row.treatment_slug ?? null,
    sessionDate: row.session_date,
    notes: row.notes ?? null,
    status: row.status === 'cerrada' ? 'cerrada' : 'borrador',
    signedAt: row.signed_at ?? null,
    pdfPath: row.pdf_path ?? null,
    nextFollowup: row.next_followup ?? null,
    followupCompletedAt: row.followup_completed_at ?? null,
    followupNote: row.followup_note ?? null,
    clinicalParams:
      row.clinical_params && typeof row.clinical_params === 'object'
        ? (row.clinical_params as Record<string, string>)
        : null,
    paymentMethod: row.payment_method ?? null,
    createdAt: row.created_at,
  }
}

export type FollowupState = 'vencido' | 'proximo' | 'programado'

// Classify a follow-up date relative to today: overdue, within ~2 weeks, or
// further out. Returns null when there's no date. Pure.
export function followupState(dateStr: string | null): FollowupState | null {
  if (!dateStr) return null
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffDays = Math.round((d.getTime() - today.getTime()) / 86_400_000)
  if (diffDays < 0) return 'vencido'
  if (diffDays <= 14) return 'proximo'
  return 'programado'
}

type Result<T> = { data: T; error: string | null }

// Asigna a cada evolución su número de sesión dentro de la historia del paciente
// para el MISMO tratamiento (1 = la más antigua), calculado sobre las filas
// dadas. Puro, muta en el lugar. Las filas sin tratamiento quedan en null. Como
// las filas ya vienen acotadas por RLS, el número refleja las sesiones que el
// rol puede ver (la misma base que usan la ficha y el comprobante).
function computeSessionNumbers(rows: Evolucion[]): void {
  const groups = new Map<string, Evolucion[]>()
  for (const r of rows) {
    if (!r.treatmentSlug) {
      r.sessionNumber = null
      continue
    }
    const key = `${r.patientId}::${r.treatmentSlug}`
    const g = groups.get(key)
    if (g) g.push(r)
    else groups.set(key, [r])
  }
  for (const g of groups.values()) {
    // Orden ascendente por fecha de sesión; desempate estable por created_at.
    g.sort((a, b) => {
      const d = a.sessionDate.localeCompare(b.sessionDate)
      if (d !== 0) return d
      return a.createdAt.localeCompare(b.createdAt)
    })
    g.forEach((r, i) => {
      r.sessionNumber = i + 1
    })
  }
}

// Resuelve el nombre de catálogo (treatment_catalog.label) para los slugs de las
// filas, con una sola consulta, en el lugar. Best-effort: si falla, la UI cae al
// slug prettificado.
async function attachTreatmentLabels(rows: Evolucion[]): Promise<void> {
  if (rows.length === 0) return
  try {
    const { data } = await fetchTreatmentCatalog()
    if (data.length === 0) return
    const labels = new Map(data.map((it) => [it.slug, it.label]))
    for (const r of rows) {
      if (r.treatmentSlug) r.treatmentLabel = labels.get(r.treatmentSlug) ?? null
    }
  } catch {
    // dejamos treatmentLabel sin definir → la UI usa el slug prettificado
  }
}

/** A patient's clinical history, newest session first (for the ficha tab). */
export async function fetchPatientEvoluciones(
  patientId: string,
): Promise<Result<Evolucion[]>> {
  if (!isSupabaseConfigured()) return { data: [], error: null }
  const { data, error } = await getSupabase()
    .from('evoluciones')
    .select(SELECT)
    .eq('patient_id', patientId)
    .order('session_date', { ascending: false })
  if (error) return { data: [], error: error.message }
  const rows = (data as any[]).map(mapRow)
  computeSessionNumbers(rows)
  await Promise.all([attachEvolucionPhotos(rows), attachTreatmentLabels(rows)])
  return { data: rows, error: null }
}

/** Worklist for /fichas. RLS returns only the profesional's own rows; admin/
 *  operador get all. Newest first. */
export async function fetchEvoluciones(): Promise<Result<Evolucion[]>> {
  if (!isSupabaseConfigured()) return { data: [], error: null }
  const { data, error } = await getSupabase()
    .from('evoluciones')
    .select(SELECT)
    .order('session_date', { ascending: false })
  if (error) return { data: [], error: error.message }
  const rows = (data as any[]).map(mapRow)
  computeSessionNumbers(rows)
  await Promise.all([attachEvolucionPhotos(rows), attachTreatmentLabels(rows)])
  return { data: rows, error: null }
}

/** Create a draft evolution. Returns the new id (or null on failure). */
export async function createEvolucion(
  draft: EvolucionDraft,
): Promise<{ id: string | null; error: string | null }> {
  if (!isSupabaseConfigured()) return { id: null, error: null }
  const { data, error } = await getSupabase()
    .from('evoluciones')
    .insert({
      patient_id: draft.patientId,
      professional_id: draft.professionalId ?? null,
      calendar_event_id: draft.calendarEventId ?? null,
      treatment_slug: draft.treatmentSlug ?? null,
      ...(draft.sessionDate && { session_date: draft.sessionDate }),
      notes: draft.notes ?? null,
      next_followup: draft.nextFollowup ?? null,
      clinical_params: draft.clinicalParams ?? null,
      payment_method: draft.paymentMethod ?? null,
      status: 'borrador',
    })
    .select('id')
    .single()
  if (error) return { id: null, error: error.message }
  return { id: (data as { id: string }).id, error: null }
}

/** Edit a draft evolution's clinical fields. */
export async function updateEvolucion(
  id: string,
  patch: Partial<EvolucionDraft>,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured()) return { error: null }
  const body: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.notes !== undefined) body.notes = patch.notes
  if (patch.treatmentSlug !== undefined) body.treatment_slug = patch.treatmentSlug
  if (patch.professionalId !== undefined) body.professional_id = patch.professionalId
  if (patch.calendarEventId !== undefined) body.calendar_event_id = patch.calendarEventId
  if (patch.sessionDate !== undefined) body.session_date = patch.sessionDate
  if (patch.nextFollowup !== undefined) body.next_followup = patch.nextFollowup
  if (patch.clinicalParams !== undefined) body.clinical_params = patch.clinicalParams
  if (patch.paymentMethod !== undefined) body.payment_method = patch.paymentMethod
  const { error } = await getSupabase().from('evoluciones').update(body).eq('id', id)
  return { error: error ? error.message : null }
}

// Fetch each evolution's session photos + sign their URLs (and the comprobante
// PDF URL), in place. Best-effort. One query for all media + one batch sign that
// also covers the rows' pdf_path.
async function attachEvolucionPhotos(rows: Evolucion[]): Promise<void> {
  const ids = rows.map((r) => r.id)
  if (ids.length === 0) return
  try {
    const { data } = await getSupabase()
      .from('evolucion_media')
      .select('id, evolucion_id, storage_path, label')
      .in('evolucion_id', ids)
    const media = (data as any[]) ?? []

    // Sign every distinct path we need: photo objects + comprobante PDFs.
    const paths = [
      ...new Set([
        ...media.map((m) => m.storage_path as string),
        ...rows.map((r) => r.pdfPath).filter((p): p is string => !!p),
      ]),
    ]
    if (paths.length === 0) return

    const { data: signed } = await getSupabase().storage
      .from(MEDIA_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS)
    const urlByPath = new Map<string, string>()
    for (const s of signed ?? []) {
      if (s.signedUrl && s.path) urlByPath.set(s.path, s.signedUrl)
    }

    const byEvolucion = new Map<string, EvolucionPhoto[]>()
    for (const m of media) {
      const url = urlByPath.get(m.storage_path)
      if (!url) continue
      const arr = byEvolucion.get(m.evolucion_id) ?? []
      arr.push({ id: m.id, storagePath: m.storage_path, label: m.label ?? null, url })
      byEvolucion.set(m.evolucion_id, arr)
    }
    for (const r of rows) {
      r.photos = byEvolucion.get(r.id) ?? []
      r.pdfUrl = r.pdfPath ? (urlByPath.get(r.pdfPath) ?? null) : null
    }
  } catch {
    // Non-fatal — timeline/form still render without photos/PDF.
  }
}

/** Upload one session photo to Storage + link it to the evolution. */
export async function uploadEvolucionPhoto(
  evolucionId: string,
  file: File,
  label?: string | null,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured()) return { error: null }
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
  const path = `evoluciones/${evolucionId}/${crypto.randomUUID()}.${ext}`
  const { error: upErr } = await getSupabase()
    .storage.from(MEDIA_BUCKET)
    .upload(path, file, { contentType: file.type || undefined })
  if (upErr) return { error: upErr.message }
  const { error } = await getSupabase()
    .from('evolucion_media')
    .insert({ evolucion_id: evolucionId, storage_path: path, label: label ?? null })
  return { error: error ? error.message : null }
}

/** Remove a session photo (row + storage object; the object delete is best-effort). */
export async function deleteEvolucionMedia(
  id: string,
  storagePath: string,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured()) return { error: null }
  const { error } = await getSupabase().from('evolucion_media').delete().eq('id', id)
  if (error) return { error: error.message }
  await getSupabase().storage.from(MEDIA_BUCKET).remove([storagePath])
  return { error: null }
}

/** Sign + close a session: status 'cerrada' + signature by the current user.
 *  The caller then generates the signed PDF comprobante (comprobante-pdf.ts).
 *  If the session is linked to an agenda turno, closing it also marks that turno
 *  "atendido" (Andrés #9), so the agenda, los reportes y el panel reflejan la
 *  atención sin una acción manual aparte. A turno ya cancelado/ausente no se
 *  resucita; el update de la agenda es best-effort y nunca bloquea el cierre. */
export async function closeEvolucion(id: string): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured()) return { error: null }
  const { data: userData } = await getSupabase().auth.getUser()
  const uid = userData.user?.id ?? null
  const { data: closed, error } = await getSupabase()
    .from('evoluciones')
    .update({
      status: 'cerrada',
      signed_at: new Date().toISOString(),
      signed_by: uid,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('calendar_event_id')
    .maybeSingle()
  if (error) return { error: error.message }

  const calendarEventId =
    (closed as { calendar_event_id: string | null } | null)?.calendar_event_id ?? null
  if (calendarEventId) {
    try {
      await getSupabase()
        .from('calendar_events')
        .update({
          status: 'atendido',
          color: STATUS_COLORS.atendido,
          updated_at: new Date().toISOString(),
        })
        .eq('id', calendarEventId)
        // No revivir un turno cancelado o marcado como ausente al cerrar la ficha.
        .not('status', 'in', '(cancelado,ausente)')
    } catch {
      // Non-fatal: the session is closed; the turno status can be set in the agenda.
    }
  }
  return { error: null }
}

// A turno the ficha can be linked to, so closing the evolución marks it
// "atendido" and the comprobante pulls its económico (Andrés round-2 #3/#2). All
// roles may read calendar_events (is_operator covers profesional), so this works
// for every role that files a ficha.
export type PatientTurnoOption = {
  id: string
  startsAt: string
  treatmentSlug: string | null
  status: string
  // Whether this turno already has an evolución linked (to warn about duplicates
  // without hard-blocking a legitimate second treatment in the same visit, #4).
  hasEvolucion: boolean
}

/** The patient's recent/upcoming turnos (excluding cancelado/ausente), newest
 *  first, flagged with whether each already carries an evolución. Used by the
 *  ficha form's optional "Turno" selector. */
export async function fetchPatientTurnoOptions(
  patientId: string,
): Promise<PatientTurnoOption[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await getSupabase()
    .from('calendar_events')
    .select('id, starts_at, status, treatment_slug')
    .eq('patient_id', patientId)
    .not('status', 'in', '(cancelado,ausente)')
    .order('starts_at', { ascending: false })
    .limit(30)
  if (error || !data) return []
  const turnos = data as any[]
  const ids = turnos.map((r) => r.id as string)
  const linked = new Set<string>()
  if (ids.length > 0) {
    const { data: evs } = await getSupabase()
      .from('evoluciones')
      .select('calendar_event_id')
      .in('calendar_event_id', ids)
    for (const e of (evs as any[]) ?? []) {
      if (e.calendar_event_id) linked.add(e.calendar_event_id as string)
    }
  }
  return turnos.map((r) => ({
    id: r.id,
    startsAt: r.starts_at,
    treatmentSlug: r.treatment_slug ?? null,
    status: r.status,
    hasEvolucion: linked.has(r.id),
  }))
}

/** The evolution linked to an agenda turno (its calendar_event_id), if any — most
 *  recent first. Lets the agenda reuse an existing ficha instead of silently
 *  creating a duplicate for a turno already attended (Andrés #10). */
export async function fetchEvolucionByCalendarEvent(
  calendarEventId: string,
): Promise<Evolucion | null> {
  if (!isSupabaseConfigured()) return null
  const { data, error } = await getSupabase()
    .from('evoluciones')
    .select(SELECT)
    .eq('calendar_event_id', calendarEventId)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error || !data || (data as any[]).length === 0) return null
  const rows = (data as any[]).map(mapRow)
  await attachEvolucionPhotos(rows)
  return rows[0] ?? null
}

// ---- Clinical follow-ups (Etapa 3 #14/#15) --------------------------------
// A clinical follow-up is an evolución whose profesional set a next_followup
// date ("volver a ver al paciente el …"). It is DISTINCT from commercial lead
// recovery (Operación → Recuperación works embudo leads, not attended patients).
// These helpers power the /seguimientos management view + its Inicio widget.
// "Abierto" = has a target date and isn't marked done.

export type FollowupBucket = 'vencido' | 'proximo' | 'programado' | 'hecho'

/** Classify a follow-up for the management view: done if completed, else by date. */
export function followupBucket(
  ev: Pick<Evolucion, 'nextFollowup' | 'followupCompletedAt'>,
): FollowupBucket | null {
  if (ev.followupCompletedAt) return 'hecho'
  return followupState(ev.nextFollowup)
}

/** Every evolution that carries a follow-up (open or done), soonest date first.
 *  Photos are NOT attached — the worklist doesn't need them, so it stays light.
 *  RLS scopes a profesional to their own rows; admin/operador see all. */
export async function fetchFollowups(): Promise<Result<Evolucion[]>> {
  if (!isSupabaseConfigured()) return { data: [], error: null }
  const { data, error } = await getSupabase()
    .from('evoluciones')
    .select(SELECT)
    .not('next_followup', 'is', null)
    .order('next_followup', { ascending: true })
  if (error) return { data: [], error: error.message }
  return { data: (data as any[]).map(mapRow), error: null }
}

export type FollowupCounts = {
  overdue: number
  soon: number
  scheduled: number
  open: number
}

/** Lightweight counts of OPEN follow-ups, for the Inicio widget. */
export async function fetchFollowupCounts(): Promise<FollowupCounts> {
  const empty: FollowupCounts = { overdue: 0, soon: 0, scheduled: 0, open: 0 }
  if (!isSupabaseConfigured()) return empty
  const { data, error } = await getSupabase()
    .from('evoluciones')
    .select('next_followup, followup_completed_at')
    .not('next_followup', 'is', null)
    .is('followup_completed_at', null)
  if (error || !data) return empty
  const c: FollowupCounts = { ...empty }
  for (const row of data as any[]) {
    const s = followupState(row.next_followup ?? null)
    if (!s) continue
    c.open++
    if (s === 'vencido') c.overdue++
    else if (s === 'proximo') c.soon++
    else c.scheduled++
  }
  return c
}

/** Mark a clinical follow-up as done, with an optional outcome note. */
export async function markFollowupDone(
  id: string,
  note?: string | null,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured()) return { error: null }
  const { data: userData } = await getSupabase().auth.getUser()
  const uid = userData.user?.id ?? null
  const body: Record<string, unknown> = {
    followup_completed_at: new Date().toISOString(),
    followup_completed_by: uid,
    updated_at: new Date().toISOString(),
  }
  if (note !== undefined) body.followup_note = note
  const { error } = await getSupabase().from('evoluciones').update(body).eq('id', id)
  return { error: error ? error.message : null }
}

/** Reschedule a follow-up to a new date; reopens it if it had been marked done. */
export async function reprogramFollowup(
  id: string,
  date: string,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured()) return { error: null }
  const { error } = await getSupabase()
    .from('evoluciones')
    .update({
      next_followup: date,
      followup_completed_at: null,
      followup_completed_by: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  return { error: error ? error.message : null }
}

/** Cancel a follow-up entirely (clears its target date). */
export async function clearFollowup(id: string): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured()) return { error: null }
  const { error } = await getSupabase()
    .from('evoluciones')
    .update({ next_followup: null, updated_at: new Date().toISOString() })
    .eq('id', id)
  return { error: error ? error.message : null }
}
