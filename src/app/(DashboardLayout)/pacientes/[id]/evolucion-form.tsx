'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Swal from 'sweetalert2'
import moment from 'moment'
import { es } from 'date-fns/locale'

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Calendar as DatePickerCalendar } from '@/components/ui/calendar'
import { fetchTreatmentCatalog } from '@/lib/data/treatment-catalog'
import { fetchAppUsers } from '@/app/(DashboardLayout)/usuarios/data'
import {
  createEvolucion,
  updateEvolucion,
  closeEvolucion,
  uploadEvolucionPhoto,
  deleteEvolucionMedia,
  fetchPatientTurnoOptions,
  fetchPatientEvoluciones,
  PAYMENT_METHODS,
  type Evolucion,
  type EvolucionPhoto,
  type PatientTurnoOption,
} from '@/lib/data/evoluciones'
import { getCurrentUserId, STATUS_LABEL_KEY, type TurnoStatus } from '@/lib/data/calendar-events'
import { fichaSchemaFor } from '@/lib/data/ficha-schemas'
import { generateComprobante } from '@/lib/data/comprobante-pdf'
import { Icon } from '@iconify/react'
import { useCurrentUser } from '@/lib/auth/useCurrentUser'
import { useTranslation } from '@/lib/i18n/context'
import type { TranslationKey } from '@/lib/i18n/dictionaries'

type TFn = (key: TranslationKey, params?: Record<string, string>) => string
type Option = { value: string; label: string }

const FIELD_CLS =
  'w-full px-3 py-2 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary transition-colors'

// This form is a Radix Dialog, which (via react-remove-scroll) sets
// `pointer-events: none` on <body>. Because pointer-events is inherited, a
// SweetAlert2 popup opened over the dialog becomes un-clickable and clicks fall
// through to the dialog behind it. Re-enable pointer events on the Swal container
// so the alert works and blocks the form (Andrés bug 2026-09-24).
const SWAL_OVER_DIALOG = {
  didOpen: () => {
    const c = Swal.getContainer()
    if (c) c.style.pointerEvents = 'auto'
  },
}

// Label with a leading icon for a friendlier, scannable form.
function FieldLabel({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <label className='flex items-center gap-1.5 text-xs font-medium text-dark dark:text-white mb-1'>
      <Icon icon={icon} height={14} width={14} className='text-link dark:text-darklink' />
      {children}
    </label>
  )
}

// Native select styled with a single chevron (hides the OS default arrow).
function SelectField({
  value,
  onChange,
  children,
}: {
  value: string
  onChange: (v: string) => void
  children: ReactNode
}) {
  return (
    <div className='relative'>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD_CLS} appearance-none pr-9 cursor-pointer`}>
        {children}
      </select>
      <Icon
        icon='solar:alt-arrow-down-line-duotone'
        height={16}
        width={16}
        className='pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-link dark:text-darklink'
      />
    </div>
  )
}

function dateToInput(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Popover date picker (localised, DD MMM YYYY) — replaces the native mm/dd/yyyy
// input so the format is consistent and the control is friendlier.
function DateField({
  value,
  onChange,
  locale,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  locale: string
  placeholder: string
}) {
  const [open, setOpen] = useState(false)
  const date = value ? new Date(`${value}T00:00:00`) : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type='button' className={`${FIELD_CLS} flex items-center justify-between gap-2 text-left`}>
          <span className={date ? '' : 'text-link dark:text-darklink'}>
            {date ? moment(date).format('DD MMM YYYY') : placeholder}
          </span>
          <Icon
            icon='solar:calendar-mark-line-duotone'
            height={16}
            width={16}
            className='text-link dark:text-darklink shrink-0'
          />
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-auto p-0' align='start'>
        <DatePickerCalendar
          mode='single'
          selected={date}
          defaultMonth={date}
          captionLayout='dropdown'
          startMonth={new Date(2020, 0)}
          endMonth={new Date(2035, 11)}
          locale={locale === 'es' ? es : undefined}
          onSelect={(d: Date | undefined) => {
            if (!d) return
            onChange(dateToInput(d))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

function isoToDateInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
// HH:MM (local) of an ISO instant — the time part of the attention (Andrés #3).
function isoToTimeInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const h = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${h}:${min}`
}
// Combine the date + time inputs into an ISO instant. The clinical date/time is
// what the profesional sets (auto-filled from the turno or "now"); created_at on
// the row keeps the independent record-creation timestamp (Andrés #3).
function dateTimeToIso(dateStr: string, timeStr: string): string | undefined {
  if (!dateStr) return undefined
  const [h, m] = (timeStr || '00:00').split(':')
  const d = new Date(`${dateStr}T00:00:00`)
  d.setHours(Number(h) || 0, Number(m) || 0, 0, 0)
  return d.toISOString()
}
function todayInput(): string {
  return isoToDateInput(new Date().toISOString())
}
function nowTimeInput(): string {
  return isoToTimeInput(new Date().toISOString())
}
// No dashes (client rule): slug hyphens become spaces, for a stored treatment
// that is no longer in the active catalog so it still shows on edit.
function prettySlug(slug: string): string {
  const spaced = slug.replace(/-/g, ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

// Convert an iPhone HEIC/HEIF photo to JPEG so it renders everywhere (Andrés #4 /
// round-2 #1). Other formats pass through untouched. heic2any is loaded on demand
// (client only). If the conversion fails we FLAG it (failed: true) instead of
// silently uploading a HEIC the browser can't display: the caller then warns and
// drops the file, so there are no "uploads but won't show" ghosts.
type Converted = { file: File; failed: boolean }
async function toUploadable(file: File): Promise<Converted> {
  const isHeic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)
  if (!isHeic) return { file, failed: false }
  try {
    const mod = (await import('heic2any')) as unknown as {
      default?: (o: { blob: Blob; toType?: string; quality?: number }) => Promise<Blob | Blob[]>
    }
    const convert = mod.default ?? (mod as unknown as typeof mod.default)
    if (!convert) throw new Error('heic2any unavailable')
    const out = await convert({ blob: file, toType: 'image/jpeg', quality: 0.9 })
    const blob = Array.isArray(out) ? out[0]! : out
    if (!blob || blob.size === 0) throw new Error('empty conversion')
    const name = file.name.replace(/\.(heic|heif)$/i, '.jpg')
    return { file: new File([blob], name, { type: 'image/jpeg' }), failed: false }
  } catch {
    return { file, failed: true }
  }
}
// Base date (the session date, or today) plus N months → date input value.
function addMonthsToInput(baseDate: string, n: number): string {
  const base = baseDate ? new Date(`${baseDate}T00:00:00`) : new Date()
  base.setMonth(base.getMonth() + n)
  return isoToDateInput(base.toISOString())
}

// Thumbnail for a staged (not yet uploaded) file. Owns its object URL and
// revokes it on unmount / file change, so previews don't leak blob URLs while
// the form stays open (previously URL.createObjectURL ran on every render).
function StagedThumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return (
    <div className='relative h-20 w-20 rounded-md overflow-hidden border border-border dark:border-darkborder'>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt='' className='h-full w-full object-cover' />
      <button
        type='button'
        onClick={onRemove}
        className='absolute top-0.5 right-0.5 h-5 w-5 flex items-center justify-center rounded-full bg-black/60 text-white'>
        <Icon icon='tabler:x' height={12} width={12} />
      </button>
    </div>
  )
}

// A clinical field row. In compare mode it shows the selected past ficha's value
// beside the editable control, with a per-field copy button when copyable — the
// AgendaPro dynamic from Andrés' 2026-11-27 prototype (round-2 #5). Copying fills
// the control; the value stays editable and the history is never modified.
function CompareRow({
  icon,
  label,
  compareOpen,
  historic,
  onCopy,
  copyTitle,
  children,
}: {
  icon: string
  label: string
  compareOpen: boolean
  historic?: string
  onCopy?: () => void
  copyTitle?: string
  children: ReactNode
}) {
  if (!compareOpen) {
    return (
      <div>
        <FieldLabel icon={icon}>{label}</FieldLabel>
        {children}
      </div>
    )
  }
  return (
    <div>
      <FieldLabel icon={icon}>{label}</FieldLabel>
      <div className='grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 items-start'>
        <div className='min-w-0'>{children}</div>
        <div className='flex items-start gap-1.5 min-w-0'>
          <div className='flex-1 min-w-0 px-3 py-2 rounded-md bg-muted/40 dark:bg-darkmuted/30 border border-border dark:border-darkborder text-sm text-dark dark:text-white whitespace-pre-wrap break-words'>
            {historic || ''}
          </div>
          {onCopy && (
            <button
              type='button'
              onClick={onCopy}
              disabled={!historic}
              aria-label={copyTitle}
              title={copyTitle}
              className='shrink-0 h-9 w-9 inline-flex items-center justify-center rounded-md border border-border dark:border-darkborder text-primary hover:bg-lightprimary disabled:opacity-40 transition-colors'>
              <Icon icon='solar:copy-line-duotone' height={16} width={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// Create a draft evolution or edit an existing one, then optionally sign+close.
export function EvolucionForm({
  open,
  onClose,
  onSaved,
  patientId,
  evolucion,
  prefill,
  startCompare,
}: {
  open: boolean
  onClose: () => void
  onSaved: () => void
  patientId: string
  evolucion: Evolucion | null
  // Pre-fill for a NEW evolution: opened from an agenda turno (links the turno),
  // or "copiar de anterior" (carries only the ADMIN data; clinical fields start
  // empty and are copied field by field from the side panel). Photos/signatures/
  // dates/session numbers are never copied (Andrés round-2 #5).
  prefill?: {
    treatmentSlug?: string
    professionalId?: string
    calendarEventId?: string
    sessionDate?: string
    notes?: string
    nextFollowup?: string
  }
  // Open the compare-while-editing side panel on mount (used by "copiar de
  // anterior"), so a previous ficha is visible beside the new one.
  startCompare?: boolean
}) {
  const { t, locale } = useTranslation() as { t: TFn; locale: string }
  const { role } = useCurrentUser()
  const isProfesional = role === 'profesional'
  const editing = !!evolucion

  const [treatments, setTreatments] = useState<Option[]>([])
  const [professionals, setProfessionals] = useState<Option[]>([])
  const [treatmentSlug, setTreatmentSlug] = useState('')
  const [professionalId, setProfessionalId] = useState('')
  const [sessionDate, setSessionDate] = useState('')
  const [sessionTime, setSessionTime] = useState('')
  const [notes, setNotes] = useState('')
  // Structured per-treatment clinical parameters (round-2 #5), keyed by field slug.
  const [clinicalParams, setClinicalParams] = useState<Record<string, string>>({})
  const [paymentMethod, setPaymentMethod] = useState('')
  const [nextFollowup, setNextFollowup] = useState('')
  const [saving, setSaving] = useState(false)
  const [existingPhotos, setExistingPhotos] = useState<EvolucionPhoto[]>([])
  const [newFiles, setNewFiles] = useState<File[]>([])
  // Existing photos the user removed in THIS editing session. The actual delete
  // is deferred to save, so closing the dialog without saving deletes nothing.
  const [removedPhotos, setRemovedPhotos] = useState<EvolucionPhoto[]>([])
  // The agenda turno this evolution closes (links agenda ↔ ficha). Kept in
  // state so a new-from-turno evolution carries it into createEvolucion.
  const [calendarEventId, setCalendarEventId] = useState<string | null>(null)
  // The patient's turnos, so a ficha created from the patient page can be linked
  // to its turno — then closing marks it "atendido" and the comprobante fills its
  // económico (Andrés round-2 #3/#2), and a second ficha on the same turno warns
  // without blocking a legitimate extra treatment (#4).
  const [turnoOptions, setTurnoOptions] = useState<PatientTurnoOption[]>([])
  // Compare-while-editing (Andrés round-2 #5): the patient's past fichas, a toggle
  // for the side panel, and which past ficha is shown as the copy source.
  const [history, setHistory] = useState<Evolucion[]>([])
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareId, setCompareId] = useState('')

  // Lookups + field init whenever the dialog opens for a (new/edit) record.
  useEffect(() => {
    if (!open) return
    // Treatment options come from the autogestión catalog (active, in order). The
    // evolution's stored slug is injected even if it's inactive / not in the catalog,
    // so editing a draft always re-shows its saved treatment (Andrés #2).
    const storedSlug = evolucion?.treatmentSlug ?? prefill?.treatmentSlug ?? ''
    void fetchTreatmentCatalog().then(({ data }) => {
      const opts = data
        .filter((c) => c.active)
        .map((c) => ({ value: c.slug, label: c.label }))
      if (storedSlug && !opts.some((o) => o.value === storedSlug)) {
        const label = data.find((c) => c.slug === storedSlug)?.label ?? prettySlug(storedSlug)
        opts.unshift({ value: storedSlug, label })
      }
      setTreatments(opts)
    })
    void fetchAppUsers().then(({ data }) =>
      setProfessionals(
        data.filter((u) => u.status === 'active').map((u) => ({ value: u.id, label: u.fullName })),
      ),
    )
    setTreatmentSlug(storedSlug)
    // Clinical date AND time (Andrés #3): from the record, else the linked turno's
    // start, else now — never a bare date that saves at 00:00.
    const sourceIso = evolucion?.sessionDate ?? prefill?.sessionDate ?? null
    setSessionDate(sourceIso ? isoToDateInput(sourceIso) : todayInput())
    setSessionTime(sourceIso ? isoToTimeInput(sourceIso) : nowTimeInput())
    setNotes(evolucion?.notes ?? prefill?.notes ?? '')
    // Structured params come only from the record being edited; a NEW ficha (incl.
    // "copiar de anterior") starts empty and is filled per-field from the panel.
    setClinicalParams(evolucion?.clinicalParams ?? {})
    setPaymentMethod(evolucion?.paymentMethod ?? '')
    setNextFollowup(evolucion?.nextFollowup ?? prefill?.nextFollowup ?? '')
    setExistingPhotos(evolucion?.photos ?? [])
    setNewFiles([])
    setRemovedPhotos([])
    setCalendarEventId(evolucion?.calendarEventId ?? prefill?.calendarEventId ?? null)
    // Load the patient's turnos so the ficha can be linked to one (round-2 #3/#2/#4).
    // A closed record can't be relinked, so skip it there.
    const linkedFromSource = evolucion?.calendarEventId ?? prefill?.calendarEventId ?? null
    if (evolucion?.status === 'cerrada') {
      setTurnoOptions([])
    } else {
      void fetchPatientTurnoOptions(patientId).then((opts) => {
        setTurnoOptions(opts)
        // Auto-link a sensible default only for a brand-new ficha with no explicit
        // turno: a turno dated today that has no evolución yet. Else leave unlinked.
        if (!evolucion && !linkedFromSource) {
          const today = todayInput()
          const pick = opts.find(
            (o) => !o.hasEvolucion && isoToDateInput(o.startsAt) === today,
          )
          if (pick) setCalendarEventId(pick.id)
        }
      })
    }
    // Patient history for the compare-while-editing panel (#5). Exclude the record
    // being edited. The side panel opens automatically when launched via "copiar
    // de anterior" (startCompare).
    void fetchPatientEvoluciones(patientId).then(({ data }) => {
      const hist = evolucion ? data.filter((d) => d.id !== evolucion.id) : data
      setHistory(hist)
      setCompareId(hist[0]?.id ?? '')
    })
    setCompareOpen(!!startCompare)
    // A profesional can only file their own record (RLS) — lock it to them.
    if (isProfesional) {
      void getCurrentUserId().then((uid) => setProfessionalId(uid ?? ''))
    } else {
      setProfessionalId(evolucion?.professionalId ?? prefill?.professionalId ?? '')
    }
  }, [open, evolucion, isProfesional])

  // The selected turno already carries a DIFFERENT evolución → creating/linking
  // here would duplicate the session (Andrés #4). Editing the ficha already linked
  // to that turno is not a duplicate.
  const selectedTurno = turnoOptions.find((o) => o.id === calendarEventId)
  const selectedTurnoHasOtherEvolucion =
    !!selectedTurno?.hasEvolucion &&
    !(editing && evolucion?.calendarEventId === calendarEventId)

  // Warn (not block) before saving a second ficha onto the same turno, so a
  // legitimate extra treatment in the same visit is still possible (#4).
  async function confirmTurnoDuplicate(): Promise<boolean> {
    if (!selectedTurnoHasOtherEvolucion) return true
    const res = await Swal.fire({
      ...SWAL_OVER_DIALOG,
      icon: 'warning',
      title: t('ficha.form.turnoDupTitle'),
      text: t('ficha.form.turnoDupText'),
      showCancelButton: true,
      confirmButtonText: t('ficha.form.turnoDupConfirm'),
      cancelButtonText: t('ficha.form.cancel'),
      confirmButtonColor: '#fa896b',
    })
    return res.isConfirmed
  }

  // Readable label for a turno option: date + time (so same-day turnos are
  // distinguishable), treatment, status, and a marker when it already has a ficha.
  function turnoLabel(o: PatientTurnoOption): string {
    const dt = moment(o.startsAt).format('DD MMM YYYY HH:mm')
    const tr = o.treatmentSlug ? ` · ${prettySlug(o.treatmentSlug)}` : ''
    const stKey = STATUS_LABEL_KEY[o.status as TurnoStatus]
    const st = stKey ? ` · ${t(stKey)}` : ''
    const dup = o.hasEvolucion ? ` · ${t('ficha.form.turnoHasFicha')}` : ''
    return `${dt}${tr}${st}${dup}`
  }

  // Compare-while-editing (#5): the past ficha currently shown as the copy source.
  const compareSource = history.find((h) => h.id === compareId) ?? null
  function compareLabel(h: Evolucion): string {
    const dt = moment(h.sessionDate).format('DD MMM YYYY HH:mm')
    const tr = h.treatmentSlug ? ` · ${prettySlug(h.treatmentSlug)}` : ''
    const pr = h.professionalName ? ` · ${h.professionalName}` : ''
    return `${dt}${tr}${pr}`
  }
  // Structured per-treatment fields for the selected treatment (empty = free-text
  // only ficha). Copying a field pulls it from the compare source; it stays editable.
  const schema = fichaSchemaFor(treatmentSlug)
  function setParam(key: string, value: string) {
    setClinicalParams((prev) => ({ ...prev, [key]: value }))
  }
  function copyParam(key: string) {
    const v = compareSource?.clinicalParams?.[key]
    if (v != null) setParam(key, v)
  }

  function draft() {
    return {
      patientId,
      treatmentSlug: treatmentSlug || null,
      professionalId: professionalId || null,
      calendarEventId: calendarEventId || null,
      sessionDate: dateTimeToIso(sessionDate, sessionTime),
      notes: notes.trim() || null,
      paymentMethod: paymentMethod || null,
      nextFollowup: nextFollowup || null,
      // Persist only the treatment's defined fields that have a value.
      clinicalParams: (() => {
        const entries = schema
          .map((f) => [f.key, (clinicalParams[f.key] ?? '').trim()] as const)
          .filter(([, v]) => v.length > 0)
        return entries.length > 0 ? Object.fromEntries(entries) : null
      })(),
    }
  }

  // Persist (create or update) and return the record id, or null on error.
  async function persist(): Promise<string | null> {
    if (editing && evolucion) {
      const { error } = await updateEvolucion(evolucion.id, draft())
      if (error) {
        await Swal.fire({ icon: 'error', title: t('ficha.form.saveError'), text: error, ...SWAL_OVER_DIALOG })
        return null
      }
      return evolucion.id
    }
    const { id, error } = await createEvolucion(draft())
    if (error || !id) {
      await Swal.fire({ icon: 'error', title: t('ficha.form.saveError'), text: error ?? '', ...SWAL_OVER_DIALOG })
      return null
    }
    return id
  }

  // Upload any newly staged photos against the (now persisted) evolution.
  // Returns the names of the ones that failed, so the caller can warn the user
  // (non-blocking) instead of silently reporting success.
  async function uploadStagedPhotos(id: string): Promise<string[]> {
    const failed: string[] = []
    for (const file of newFiles) {
      const { error } = await uploadEvolucionPhoto(id, file)
      if (error) failed.push(file.name)
    }
    return failed
  }

  // Commit the deferred removals of existing photos (best-effort). Called on save
  // only — cancelling the dialog leaves the removed photos untouched on the server.
  async function commitRemovedPhotos() {
    for (const photo of removedPhotos) {
      await deleteEvolucionMedia(photo.id, photo.storagePath)
    }
  }

  // Non-blocking warning when some staged photos failed to upload.
  async function warnPhotoUploads(failed: string[]) {
    await Swal.fire({
      ...SWAL_OVER_DIALOG,
      icon: 'warning',
      title: t('ficha.form.photoWarnTitle'),
      text: t('ficha.form.photoWarnText', { files: failed.join(', ') }),
      confirmButtonColor: '#5d87ff',
    })
  }

  // Stage an existing photo for removal. The real delete happens on save
  // (commitRemovedPhotos), so closing without saving does not delete it.
  function removeExistingPhoto(photo: EvolucionPhoto) {
    setExistingPhotos((prev) => prev.filter((p) => p.id !== photo.id))
    setRemovedPhotos((prev) => [...prev, photo])
  }

  async function handleSaveDraft() {
    if (!(await confirmTurnoDuplicate())) return
    setSaving(true)
    const id = await persist()
    let failed: string[] = []
    if (id) {
      failed = await uploadStagedPhotos(id)
      await commitRemovedPhotos()
    }
    setSaving(false)
    if (id) {
      if (failed.length) await warnPhotoUploads(failed)
      onSaved()
      onClose()
    }
  }

  async function handleSignClose() {
    // A signed clinical record needs real content: a treatment plus either
    // observaciones or at least one structured parameter (round-2 #5), so the
    // firmed comprobante isn't a hollow artifact.
    const hasParams = schema.some((f) => (clinicalParams[f.key] ?? '').trim().length > 0)
    if (!treatmentSlug || (!notes.trim() && !hasParams)) {
      await Swal.fire({
        ...SWAL_OVER_DIALOG,
        icon: 'warning',
        title: t('ficha.form.closeValidationTitle'),
        text: t('ficha.form.closeValidationText'),
        confirmButtonColor: '#5d87ff',
      })
      return
    }
    if (!(await confirmTurnoDuplicate())) return
    const confirm = await Swal.fire({
      ...SWAL_OVER_DIALOG,
      icon: 'question',
      title: t('ficha.form.closeConfirmTitle'),
      text: t('ficha.form.closeConfirmText'),
      showCancelButton: true,
      confirmButtonText: t('ficha.form.close'),
      cancelButtonText: t('ficha.form.cancel'),
      confirmButtonColor: '#5d87ff',
    })
    if (!confirm.isConfirmed) return
    setSaving(true)
    const id = await persist()
    let failedPhotos: string[] = []
    if (id) {
      failedPhotos = await uploadStagedPhotos(id)
      await commitRemovedPhotos()
      const { error } = await closeEvolucion(id)
      if (error) {
        setSaving(false)
        await Swal.fire({ icon: 'error', title: t('ficha.form.saveError'), text: error, ...SWAL_OVER_DIALOG })
        return
      }
      // Generate + store the signed comprobante PDF. The session is already
      // closed even if the PDF fails, so surface a non-blocking warning and let
      // the profesional regenerate it from the ficha instead of failing silently.
      const { error: pdfError } = await generateComprobante(id)
      if (pdfError) {
        await Swal.fire({
          ...SWAL_OVER_DIALOG,
          icon: 'warning',
          title: t('ficha.form.saveError'),
          text: t('ficha.form.comprobanteWarning'),
          confirmButtonColor: '#5d87ff',
        })
      }
    }
    setSaving(false)
    if (id) {
      if (failedPhotos.length) await warnPhotoUploads(failedPhotos)
      onSaved()
      onClose()
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose()
      }}>
      <DialogContent className={compareOpen ? 'max-w-4xl' : 'max-w-lg'}>
        <DialogHeader>
          <div className='flex items-center justify-between gap-2 pr-6'>
            <DialogTitle>
              {editing ? t('ficha.form.editTitle') : t('ficha.form.newTitle')}
            </DialogTitle>
            {history.length > 0 && evolucion?.status !== 'cerrada' && (
              <button
                type='button'
                onClick={() => setCompareOpen((v) => !v)}
                className='inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-border dark:border-darkborder text-dark dark:text-white hover:border-primary hover:text-primary transition-colors'>
                <Icon icon='solar:posts-carousel-horizontal-line-duotone' height={14} width={14} />
                {compareOpen ? t('ficha.form.compareHide') : t('ficha.form.compareShow')}
              </button>
            )}
          </div>
        </DialogHeader>

        <div className='space-y-3'>
          <div>
            <FieldLabel icon='solar:hand-heart-line-duotone'>{t('ficha.form.treatment')}</FieldLabel>
            <SelectField value={treatmentSlug} onChange={setTreatmentSlug}>
              <option value=''>{t('ficha.form.none')}</option>
              {treatments.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </SelectField>
          </div>

          {!isProfesional && (
            <div>
              <FieldLabel icon='solar:user-rounded-line-duotone'>{t('ficha.form.professional')}</FieldLabel>
              <SelectField value={professionalId} onChange={setProfessionalId}>
                <option value=''>{t('ficha.form.none')}</option>
                {professionals.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </SelectField>
            </div>
          )}

          {evolucion?.status !== 'cerrada' && turnoOptions.length > 0 && (
            <div>
              <FieldLabel icon='solar:calendar-mark-line-duotone'>{t('ficha.form.turno')}</FieldLabel>
              <SelectField value={calendarEventId ?? ''} onChange={(v) => setCalendarEventId(v || null)}>
                <option value=''>{t('ficha.form.turnoNone')}</option>
                {turnoOptions.map((o) => (
                  <option key={o.id} value={o.id}>{turnoLabel(o)}</option>
                ))}
              </SelectField>
              {selectedTurnoHasOtherEvolucion ? (
                <p className='mt-1 text-xs text-warning flex items-start gap-1'>
                  <Icon icon='solar:danger-triangle-line-duotone' height={13} width={13} className='mt-0.5 shrink-0' />
                  {t('ficha.form.turnoDupWarning')}
                </p>
              ) : (
                <p className='mt-1 text-[11px] text-link dark:text-darklink'>
                  {t('ficha.form.turnoHint')}
                </p>
              )}
            </div>
          )}

          <div>
            <FieldLabel icon='solar:calendar-mark-line-duotone'>{t('ficha.form.date')}</FieldLabel>
            <div className='flex items-center gap-2'>
              <div className='flex-1'>
                <DateField
                  value={sessionDate}
                  onChange={setSessionDate}
                  locale={locale}
                  placeholder={t('turno.chooseDate')}
                />
              </div>
              <input
                type='time'
                value={sessionTime}
                onChange={(e) => setSessionTime(e.target.value)}
                aria-label={t('ficha.form.time')}
                className={`${FIELD_CLS} w-28 cursor-pointer`}
              />
            </div>
          </div>

          <div>
            <FieldLabel icon='solar:card-line-duotone'>{t('ficha.form.paymentMethod')}</FieldLabel>
            <SelectField value={paymentMethod} onChange={setPaymentMethod}>
              <option value=''>{t('ficha.form.none')}</option>
              {PAYMENT_METHODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {locale === 'en' ? p.en : p.es}
                </option>
              ))}
            </SelectField>
          </div>

          {/* Compare-while-editing: pick which past ficha is the copy source. */}
          {compareOpen && (
            <div className='rounded-md border border-border dark:border-darkborder bg-muted/20 dark:bg-darkmuted/20 p-3 space-y-2'>
              <div className='flex items-center gap-2'>
                <Icon icon='solar:history-line-duotone' height={15} width={15} className='text-primary' />
                <span className='text-xs font-semibold text-dark dark:text-white'>
                  {t('ficha.form.compareTitle')}
                </span>
              </div>
              {history.length === 0 ? (
                <p className='text-xs text-link dark:text-darklink italic'>{t('ficha.form.compareEmpty')}</p>
              ) : (
                <>
                  <SelectField value={compareId} onChange={setCompareId}>
                    {history.map((h) => (
                      <option key={h.id} value={h.id}>{compareLabel(h)}</option>
                    ))}
                  </SelectField>
                  <p className='text-[11px] text-link dark:text-darklink'>{t('ficha.form.compareHint')}</p>
                </>
              )}
            </div>
          )}

          {/* Structured per-treatment clinical parameters (Manual Maestro). Each has
              its own value + per-field copy from the compare source. */}
          {schema.map((f) => (
            <CompareRow
              key={f.key}
              icon='solar:pen-2-line-duotone'
              label={f.label}
              compareOpen={compareOpen}
              historic={compareSource?.clinicalParams?.[f.key] ?? ''}
              onCopy={() => copyParam(f.key)}
              copyTitle={t('ficha.form.copyField')}>
              <input
                value={clinicalParams[f.key] ?? ''}
                onChange={(e) => setParam(f.key, e.target.value)}
                className={FIELD_CLS}
                placeholder={t('ficha.form.fieldPlaceholder')}
                autoComplete='off'
              />
            </CompareRow>
          ))}

          {/* Observaciones del día: historic shown for reference, never auto-copied. */}
          <CompareRow
            icon='solar:notebook-line-duotone'
            label={t('ficha.form.notes')}
            compareOpen={compareOpen}
            historic={compareSource?.notes ?? ''}>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={5}
              className={FIELD_CLS}
              placeholder={t('ficha.form.notesPlaceholder')}
            />
          </CompareRow>

          <div>
            <FieldLabel icon='solar:gallery-line-duotone'>{t('ficha.form.photos')}</FieldLabel>
            <div className={compareOpen ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 items-start' : ''}>
            <div className='flex flex-wrap gap-2'>
              {existingPhotos.map((p) => (
                <div
                  key={p.id}
                  className='relative h-20 w-20 rounded-md overflow-hidden border border-border dark:border-darkborder'>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt='' className='h-full w-full object-cover' />
                  <button
                    type='button'
                    onClick={() => void removeExistingPhoto(p)}
                    className='absolute top-0.5 right-0.5 h-5 w-5 flex items-center justify-center rounded-full bg-black/60 text-white'>
                    <Icon icon='tabler:x' height={12} width={12} />
                  </button>
                </div>
              ))}
              {newFiles.map((f, i) => (
                <StagedThumb
                  key={i}
                  file={f}
                  onRemove={() => setNewFiles((prev) => prev.filter((_, j) => j !== i))}
                />
              ))}
              <label className='h-20 w-20 flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border dark:border-darkborder cursor-pointer text-link dark:text-darklink hover:border-primary hover:text-primary transition-colors'>
                <Icon icon='tabler:camera-plus' height={18} width={18} />
                <span className='text-[10px] text-center leading-tight'>{t('ficha.form.addPhoto')}</span>
                <input
                  type='file'
                  accept='image/*,.heic,.heif'
                  multiple
                  className='hidden'
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? [])
                    e.target.value = ''
                    // Convert HEIC/HEIF up front so the preview AND the upload are
                    // JPEG and render everywhere (Andrés #4 / round-2 #1). A file
                    // that can't be converted is dropped with a warning rather than
                    // uploaded as an unviewable HEIC.
                    const results = await Promise.all(files.map(toUploadable))
                    const ok = results.filter((r) => !r.failed).map((r) => r.file)
                    const failed = results.filter((r) => r.failed).map((r) => r.file.name)
                    if (ok.length) setNewFiles((prev) => [...prev, ...ok])
                    if (failed.length) {
                      await Swal.fire({
                        ...SWAL_OVER_DIALOG,
                        icon: 'warning',
                        title: t('ficha.form.heicFailTitle'),
                        text: t('ficha.form.heicFailText', { files: failed.join(', ') }),
                        confirmButtonColor: '#5d87ff',
                      })
                    }
                  }}
                />
              </label>
            </div>
            {compareOpen && (
              <div className='flex flex-wrap gap-1.5 content-start'>
                {compareSource?.photos && compareSource.photos.length > 0 ? (
                  compareSource.photos.map((p) => (
                    <a
                      key={p.id}
                      href={p.url}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='block h-16 w-16 rounded-md overflow-hidden border border-border dark:border-darkborder'>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt='' className='h-full w-full object-cover' />
                    </a>
                  ))
                ) : (
                  <span className='text-[11px] text-link dark:text-darklink'>{t('ficha.form.noPhotos')}</span>
                )}
              </div>
            )}
            </div>
          </div>

          <div>
            <FieldLabel icon='solar:calendar-date-line-duotone'>{t('ficha.form.followup')}</FieldLabel>
            <div className='flex flex-wrap items-center gap-2 mb-2'>
              {[3, 6, 12].map((m) => {
                const active = nextFollowup === addMonthsToInput(sessionDate, m)
                return (
                  <button
                    key={m}
                    type='button'
                    onClick={() => setNextFollowup(addMonthsToInput(sessionDate, m))}
                    className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                      active
                        ? 'border-primary bg-lightprimary text-primary'
                        : 'border-border dark:border-darkborder text-dark dark:text-white hover:border-primary hover:text-primary'
                    }`}>
                    {t('ficha.form.months', { n: String(m) })}
                  </button>
                )
              })}
              {nextFollowup && (
                <button
                  type='button'
                  onClick={() => setNextFollowup('')}
                  className='inline-flex items-center gap-1 text-xs text-link dark:text-darklink hover:text-error'>
                  <Icon icon='tabler:x' height={12} width={12} />
                  {t('ficha.form.clear')}
                </button>
              )}
            </div>
            <DateField
              value={nextFollowup}
              onChange={setNextFollowup}
              locale={locale}
              placeholder={t('turno.chooseDate')}
            />
          </div>
        </div>

        <div className='mt-4 flex items-center justify-end gap-2'>
          <button
            type='button'
            onClick={handleSaveDraft}
            disabled={saving}
            className='inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium border border-border dark:border-darkborder text-dark dark:text-white hover:border-primary disabled:opacity-50 transition-colors'>
            <Icon icon='solar:diskette-line-duotone' height={16} width={16} />
            {t('ficha.form.saveDraft')}
          </button>
          <button
            type='button'
            onClick={handleSignClose}
            disabled={saving}
            className='inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium bg-primary text-white hover:bg-primary/90 disabled:opacity-50 transition-colors'>
            <Icon icon='solar:check-circle-line-duotone' height={16} width={16} />
            {t('ficha.form.close')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
