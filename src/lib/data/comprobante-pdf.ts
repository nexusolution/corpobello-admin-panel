// Generates the signed session-close PDF for a clinical evolution (Etapa 3) and
// stores it in the patient-media bucket, then records pdf_path on the row. Runs
// client-side; jsPDF is dynamically imported so it stays out of the main bundle.

import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { fichaSchemaFor } from '@/lib/data/ficha-schemas'
import { paymentMethodLabel } from '@/lib/data/evoluciones'

const MEDIA_BUCKET = 'patient-media'

function embedded<T>(rel: T | T[] | null | undefined): T | null {
  return Array.isArray(rel) ? (rel[0] ?? null) : (rel ?? null)
}

// No dashes in output (client rule): slug hyphens become spaces.
function prettySlug(slug: string | null): string {
  if (!slug) return ''
  const spaced = slug.replace(/-/g, ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function formatDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

// Date-only (YYYY-MM-DD, next_followup) → readable, no time.
function formatDay(dateStr: string | null): string {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' })
}

function formatMoney(v: number | null | undefined): string {
  if (v == null) return ''
  try {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(v)
  } catch {
    return `$${v}`
  }
}

function prettySucursal(s: string | null): string {
  if (!s) return ''
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function toNum(v: number | string | null | undefined): number | null {
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// Build + store the comprobante PDF. Best-effort; returns the storage path.
export async function generateComprobante(
  evolucionId: string,
): Promise<{ pdfPath: string | null; error: string | null }> {
  if (!isSupabaseConfigured()) return { pdfPath: null, error: null }
  const supabase = getSupabase()

  const { data, error } = await supabase
    .from('evoluciones')
    .select(
      'id, patient_id, session_date, treatment_slug, notes, signed_at, next_followup, clinical_params, payment_method, ' +
        'patient:patient_id (full_name), professional:professional_id (display_name), ' +
        'turno:calendar_event_id (sucursal, total_amount, deposit_amount, deposit_status, laser_zones, body_zones)',
    )
    .eq('id', evolucionId)
    .maybeSingle()
  if (error) return { pdfPath: null, error: error.message }
  if (!data) return { pdfPath: null, error: 'Evolución no encontrada' }
  const row = data as any

  const patientName =
    embedded<{ full_name: string | null }>(row.patient)?.full_name?.trim() || 'Paciente'
  const professionalName =
    embedded<{ display_name: string | null }>(row.professional)?.display_name?.trim() ||
    'Sin asignar'

  // Económico + sucursal + zonas se toman del turno vinculado (agenda ↔ ficha).
  const turno = embedded<{
    sucursal: string | null
    total_amount: number | string | null
    deposit_amount: number | string | null
    deposit_status: string | null
    laser_zones: string[] | null
    body_zones: string[] | null
  }>(row.turno)
  const sucursal = prettySucursal(turno?.sucursal ?? null)
  const importe = toNum(turno?.total_amount)
  // El depósito solo cuenta como aplicado al saldo si está acreditado (verificado).
  const depositApplied =
    turno?.deposit_status === 'verificado' ? toNum(turno?.deposit_amount) : null
  const saldo =
    importe != null && depositApplied != null ? Math.max(0, importe - depositApplied) : null

  // Zonas tratadas: láser + corporales del turno, deduplicadas (Doc 03 §9).
  const zonasText = Array.from(
    new Set(
      [...(turno?.laser_zones ?? []), ...(turno?.body_zones ?? [])]
        .map((z) => String(z).trim())
        .filter(Boolean),
    ),
  ).join(', ')

  // Nombre del tratamiento tomado del catálogo (treatment_catalog.label), con
  // caída al slug prettificado.
  let treatmentName = prettySlug(row.treatment_slug)
  if (row.treatment_slug) {
    const { data: tc } = await supabase
      .from('treatment_catalog')
      .select('label')
      .eq('slug', row.treatment_slug)
      .maybeSingle()
    const label = (tc as { label: string | null } | null)?.label?.trim()
    if (label) treatmentName = label
  }

  // Número de sesión de este tratamiento para el paciente (1 = primera). Cuenta
  // las sesiones hasta la fecha de ésta inclusive; acotado por RLS, igual que la
  // ficha. Best-effort: si falla, no se imprime la línea.
  let sessionNumber: number | null = null
  if (row.treatment_slug && row.patient_id && row.session_date) {
    const { count } = await supabase
      .from('evoluciones')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', row.patient_id)
      .eq('treatment_slug', row.treatment_slug)
      .lte('session_date', row.session_date)
    if (typeof count === 'number' && count > 0) sessionNumber = count
  }

  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const marginX = 48
  const TOP_Y = 64
  let y = TOP_Y

  // Salto de página: si no entra el bloque, arranca una hoja nueva. Evita que las
  // observaciones largas o muchos campos se corten al pie del A4.
  const pageHeight = doc.internal.pageSize.getHeight()
  const bottomLimit = pageHeight - 56
  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage()
      y = TOP_Y
    }
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.setTextColor(45, 53, 71)
  doc.text('Corpo Bello', marginX, y)
  y += 22
  doc.setFontSize(13)
  doc.setTextColor(93, 135, 255)
  doc.text('Comprobante de cierre de sesión', marginX, y)
  y += 12
  doc.setDrawColor(230, 230, 230)
  doc.line(marginX, y, 547, y)
  y += 28

  const field = (label: string, value: string) => {
    ensureSpace(40)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(120, 130, 150)
    doc.text(label, marginX, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(12)
    doc.setTextColor(45, 53, 71)
    doc.text(value || 'Sin especificar', marginX, y + 16)
    y += 40
  }

  // Only render a field when it has a value, so the comprobante stays clean when a
  // turno has no economic data loaded.
  const optionalField = (label: string, value: string) => {
    if (!value) return
    field(label, value)
  }

  field('Paciente', patientName)
  field('Profesional', professionalName)
  optionalField('Sucursal', sucursal)
  field('Tratamiento', treatmentName)
  optionalField('Zonas', zonasText)
  optionalField('Número de sesión', sessionNumber != null ? String(sessionNumber) : '')
  field('Fecha de la sesión', formatDate(row.session_date))

  // Datos económicos del cierre (importe, forma de pago, depósito, saldo), cuando
  // existen. Orden según Doc 03 §9.
  optionalField('Importe', formatMoney(importe))
  optionalField('Forma de pago', paymentMethodLabel(row.payment_method ?? null, 'es'))
  optionalField('Depósito aplicado', formatMoney(depositApplied))
  optionalField('Saldo', formatMoney(saldo))
  optionalField('Próximo seguimiento', formatDay(row.next_followup))

  // Parámetros clínicos de la ficha específica del tratamiento (equipo, fluencia, …).
  const params =
    row.clinical_params && typeof row.clinical_params === 'object'
      ? (row.clinical_params as Record<string, string>)
      : null
  if (params) {
    const schema = fichaSchemaFor(row.treatment_slug)
    const labelFor = (k: string) => schema.find((f) => f.key === k)?.label ?? k
    for (const [k, v] of Object.entries(params)) {
      if (v && String(v).trim()) optionalField(labelFor(k), String(v))
    }
  }

  ensureSpace(16 + 15)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(120, 130, 150)
  doc.text('Evolución clínica', marginX, y)
  y += 16
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(11)
  doc.setTextColor(45, 53, 71)
  const notes = (row.notes as string | null)?.trim() || 'Sin observaciones registradas.'
  const lines = doc.splitTextToSize(notes, 499) as string[]
  // Una línea por vez, con salto de página, para que las observaciones largas no
  // se corten al pie (jsPDF.text() no pagina solo).
  for (const line of lines) {
    ensureSpace(15)
    doc.text(line, marginX, y)
    y += 15
  }
  y += 25

  // Firma del profesional (atribución electrónica del cierre).
  ensureSpace(66)
  doc.setDrawColor(200, 200, 200)
  doc.line(marginX, y, marginX + 220, y)
  y += 14
  doc.setFontSize(10)
  doc.setTextColor(120, 130, 150)
  doc.text(`Firma del profesional · ${professionalName}`, marginX, y)
  y += 16
  doc.text(`Sesión cerrada el ${formatDate(row.signed_at)}`, marginX, y)
  y += 36

  // Firma del paciente: espacio para la firma. La captura electrónica desde el
  // celular del paciente (página pública) se incorpora en el circuito de cierre
  // de la Etapa 3; hasta entonces el comprobante deja el campo listo para firmar.
  ensureSpace(30)
  doc.setDrawColor(200, 200, 200)
  doc.line(marginX, y, marginX + 220, y)
  y += 14
  doc.setTextColor(120, 130, 150)
  doc.text('Firma del paciente', marginX, y)

  const blob = doc.output('blob')
  const path = `evoluciones/${evolucionId}/comprobante.pdf`
  const { error: upErr } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, blob, { contentType: 'application/pdf', upsert: true })
  if (upErr) return { pdfPath: null, error: upErr.message }

  const { error: updErr } = await supabase
    .from('evoluciones')
    .update({ pdf_path: path, updated_at: new Date().toISOString() })
    .eq('id', evolucionId)
  if (updErr) return { pdfPath: null, error: updErr.message }

  return { pdfPath: path, error: null }
}
