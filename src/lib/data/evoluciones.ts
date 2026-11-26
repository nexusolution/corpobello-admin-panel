// Live Supabase read/write for clinical evolution records (Etapa 3, migration
// 0028 `evoluciones`). One row per attended session. RLS scopes a profesional to
// their own rows at the DB level; these helpers add no client-side scoping.
//
// This module covers the core record (create as draft, edit, close with
// signature) plus its session photos; the signed PDF lives in comprobante-pdf.ts.

import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { STATUS_COLORS } from '@/lib/data/calendar-events'

// Session photos live in the same private bucket as bot patient photos (0026),
// under an evoluciones/<id>/ prefix, shown via short-lived signed URLs.
const MEDIA_BUCKET = 'patient-media'
const SIGNED_URL_TTL_SECONDS = 60 * 60

export type EvolucionStatus = 'borrador' | 'cerrada'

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
  createdAt: string
  photos?: EvolucionPhoto[]
  pdfUrl?: string | null // signed URL for the comprobante PDF, when generated
}

export type EvolucionDraft = {
  patientId: string
  professionalId?: string | null
  calendarEventId?: string | null
  treatmentSlug?: string | null
  sessionDate?: string
  notes?: string | null
  nextFollowup?: string | null
}

const SELECT =
  'id, patient_id, professional_id, calendar_event_id, treatment_slug, session_date, ' +
  'notes, status, signed_at, pdf_path, next_followup, created_at, ' +
  'patient:patient_id (full_name), professional:professional_id (display_name)'

function embedded<T>(rel: T | T[] | null | undefined): T | null {
  return Array.isArray(rel) ? (rel[0] ?? null) : (rel ?? null)
}

function mapRow(row: any): Evolucion {
  return {
    id: row.id,
    patientId: row.patient_id,
    patientName:
      embedded<{ full_name: string | null }>(row.patient)?.full_name?.trim() || null,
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
  await attachEvolucionPhotos(rows)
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
  await attachEvolucionPhotos(rows)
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
