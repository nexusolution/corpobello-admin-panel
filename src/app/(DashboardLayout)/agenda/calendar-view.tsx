'use client'

import {
  cloneElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type DragEvent as ReactDragEvent,
} from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { computeAge } from '@/lib/age'
import { whatsappWebHref } from '@/lib/utils'
import { Icon } from '@iconify/react'
import Swal from 'sweetalert2'
import {
  Calendar,
  momentLocalizer,
  Views,
  type View,
  type SlotInfo,
  type ToolbarProps,
} from 'react-big-calendar'
import withDragAndDrop, {
  type withDragAndDropProps,
} from 'react-big-calendar/lib/addons/dragAndDrop'
import TimeGrid from 'react-big-calendar/lib/TimeGrid'
import moment from 'moment'
import 'moment/locale/es'
import { es } from 'date-fns/locale'

import { Calendar as DatePickerCalendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { TimeField } from '@/components/ui/time-field'
import {
  fetchCalendarEvents,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  searchPatients,
  fetchPatientBasics,
  getCurrentUserId,
  isExpiredReserva,
  autoCancelExpiredReservas,
  setDepositStatus,
  DEPOSIT_STATUSES,
  TURNO_STATUSES,
  STATUS_COLORS,
  STATUS_LABEL_KEY,
  SUCURSALES,
  type CalendarEvent,
  type TurnoStatus,
  type PatientOption,
  type PatientBasics,
  type RescheduleEntry,
  type TurnoTreatment,
  type DepositStatus,
} from '@/lib/data/calendar-events'
import { fetchTreatmentPrices } from '@/lib/data/treatment-prices'
import { fetchMenuOverrides } from '@/lib/data/menu-overrides'
import { fetchTreatmentCatalog } from '@/lib/data/treatment-catalog'
import { fetchAvailability } from '@/lib/data/availability'
import { logTurnoAudit } from '@/lib/data/turno-audit'
import { fetchTurnoStatusConfig, type TurnoStatusConfig } from '@/lib/data/turno-statuses'
import { fetchTreatmentColors } from '@/lib/data/treatment-colors-config'
import {
  availabilityFor,
  anyTreatmentAvailability,
  genericAvailability,
  professionalsFor,
  type AvailabilityRule,
  type AvailabilityExclusion,
} from '@/lib/scheduling/availability'
import { suggestDurationMinutes, isLaserSlug } from '@/lib/scheduling/duration'
import { computeLaserDuration, defaultLaserDurationConfig, type LaserSex, type LaserDurationConfig } from '@/lib/scheduling/laser-duration'
import { computeLaserPrice, fetchLaserPriceConfig, LASER_PRICE_KEY_BY_ZONE } from '@/lib/scheduling/laser-price'
import { LASER_DEFAULT, type LaserRulesJson } from '@/lib/data/quoting-defaults'
import { fetchLaserDurationConfig } from '@/lib/data/laser-duration-config'
import { CursorTooltip, type CursorTooltipHandle } from '@/components/ui/cursor-tooltip'
import {
  fetchLunch,
  resolveLunch,
  saveLunchOverride,
  type LunchConfig,
  type LunchOverride,
  type LunchWindow,
} from '@/lib/data/lunch'
import {
  fetchProfessionalTreatments,
  professionalDoesTreatment as resolveDoesTreatment,
  type ProfessionalTreatments,
} from '@/lib/data/professional-treatments'
import { RescheduleDialog, type RescheduleTurno } from './reschedule-dialog'
import { validateMove, minToHHMM, type RescheduleCtx } from '@/lib/scheduling/reschedule'
import {
  fetchPackConfigs,
  fetchActivePacks,
  fetchPatientPacks,
  createPatientPack,
  deletePatientPack,
  updatePatientPack,
  fetchPacksConsumed,
  fetchPackTurnos,
  fetchPackTotals,
  packProgress,
  turnoConsumesSession,
  type TreatmentPackConfig,
  type PatientPack,
} from '@/lib/data/packs'
import { getTreatmentColorBySlug, getTreatmentColor } from '@/lib/treatment-colors'
import { fetchAppUsers } from '@/app/(DashboardLayout)/usuarios/data'
import { fetchAgendaBlocks, type AgendaBlock } from '@/lib/data/agenda-blocks'
import { EvolucionForm } from '@/app/(DashboardLayout)/pacientes/[id]/evolucion-form'
import { useCurrentUser } from '@/lib/auth/useCurrentUser'
import { useTranslation } from '@/lib/i18n/context'
import type { TranslationKey } from '@/lib/i18n/dictionaries'

import 'react-big-calendar/lib/css/react-big-calendar.css'
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css'
import './calendar-theme.css'
import { DaySchedule } from './day-schedule'
import { WeekSchedule } from './week-schedule'
import { useHorizontalDragScroll } from './use-hscroll'

type TFn = (key: TranslationKey, params?: Record<string, string>) => string
type Option = { value: string; label: string }

const SUCURSAL_COLORS: Record<string, string> = {
  caballito: '#5d87ff',
  merlo: '#13deb9',
  moreno: '#ffae1f',
}
function sucursalColor(s: string): string {
  return SUCURSAL_COLORS[s] ?? '#8a8a8a'
}
function hexToRgba(hex: string, a: number): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

function stripesBackground(markers: readonly { color: string }[]): string {
  if (markers.length === 0) return ''
  const n = markers.length
  if (n === 1) return hexToRgba(markers[0]!.color, 0.16)
  return `linear-gradient(180deg, ${markers
    .map(
      (m, i) =>
        `${hexToRgba(m.color, 0.16)} ${Math.round((i / n) * 100)}% ${Math.round(((i + 1) / n) * 100)}%`,
    )
    .join(', ')})`
}

function darkenHex(hex: string, factor = 0.72): string {
  const h = hex.replace('#', '')
  const r = Math.round(parseInt(h.slice(0, 2), 16) * factor)
  const g = Math.round(parseInt(h.slice(2, 4), 16) * factor)
  const b = Math.round(parseInt(h.slice(4, 6), 16) * factor)
  return `rgb(${r}, ${g}, ${b})`
}

function lightenHex(hex: string, factor = 0.6): string {
  const h = hex.replace('#', '')
  const mix = (c: number) => Math.round(c + (255 - c) * factor)
  const r = mix(parseInt(h.slice(0, 2), 16))
  const g = mix(parseInt(h.slice(2, 4), 16))
  const b = mix(parseInt(h.slice(4, 6), 16))
  return `rgb(${r}, ${g}, ${b})`
}

function darkCardBg(hex: string, factor = 0.74): string {
  const h = hex.replace('#', '')
  const base = [42, 53, 71]
  const mix = (c: number, b: number) => Math.round(c + (b - c) * factor)
  const r = mix(parseInt(h.slice(0, 2), 16), base[0]!)
  const g = mix(parseInt(h.slice(2, 4), 16), base[1]!)
  const b = mix(parseInt(h.slice(4, 6), 16), base[2]!)
  return `rgb(${r}, ${g}, ${b})`
}

function treatmentColorFor(slug: string | null | undefined, name?: string) {
  if (!slug) return getTreatmentColorBySlug('other')
  const direct = getTreatmentColorBySlug(slug)
  if (direct.slug !== 'other') return direct
  return getTreatmentColor(`${slug} ${name ?? ''}`)
}

function MultiSelect({
  options,
  selected,
  onChange,
  allLabel,
}: {
  options: Option[]
  selected: string[]
  onChange: (v: string[]) => void
  allLabel: string
}) {
  const [open, setOpen] = useState(false)
  const summary =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? options.find((o) => o.value === selected[0])?.label ?? '1'
        : `${selected.length}`
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          className='inline-flex items-center justify-between gap-2 min-w-[120px] pl-2.5 pr-2 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white hover:border-primary focus:outline-none focus:border-primary transition-colors'>
          <span className='truncate'>{summary}</span>
          <Icon icon='tabler:chevron-down' height={15} width={15} className='text-link dark:text-darklink shrink-0' />
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-[230px] p-1' align='start'>
        <button
          type='button'
          onClick={() => onChange([])}
          className={`w-full text-left px-2.5 py-1.5 rounded text-sm hover:bg-lightprimary hover:text-primary ${selected.length === 0 ? 'text-primary font-medium' : 'text-dark dark:text-white'}`}>
          {allLabel}
        </button>
        <div className='max-h-60 overflow-y-auto'>
          {options.map((o) => {
            const on = selected.includes(o.value)
            return (
              <label
                key={o.value}
                className='flex items-center gap-2 px-2.5 py-1.5 rounded cursor-pointer hover:bg-lightprimary text-sm text-dark dark:text-white'>
                <input
                  type='checkbox'
                  checked={on}
                  onChange={() => onChange(on ? selected.filter((x) => x !== o.value) : [...selected, o.value])}
                  className='h-4 w-4 rounded border-border dark:border-darkborder accent-primary'
                />
                <span className='truncate'>{o.label}</span>
              </label>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}


function sucursalLabel(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const BODY_ZONE_PRESETS = [
  'Rostro',
  'Cuello',
  'Escote',
  'Papada',
  'Mamas',
  'Abdomen',
  'Cintura',
  'Flancos',
  'Espalda',
  'Brazos',
  'Antebrazos',
  'Manos',
  'Axilas',
  'Glúteos',
  'Cadera',
  'Piernas',
  'Muslos',
  'Rodillas',
  'Pantorrillas',
  'Tobillos',
  'Pies',
] as const

const NONE_RESOURCE = '__sin__'

export const RETURN_TURNO_KEY = 'cb:agenda:returnTurno'

function toDateInput(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
function ymdToDMY(s: string): string {
  const [y, m, d] = s.split('-')
  return y && m && d ? `${d}/${m}/${y}` : s
}
function startOfDay(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00`)
}
function endOfDay(dateStr: string): Date {
  return new Date(`${dateStr}T23:59:59.999`)
}
function toTimeInput(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
function dateTime(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr}:00`)
}

function Toolbar({
  label,
  view,
  onView,
  onNavigate,
  onAdd,
  canAdd = true,
  t,
}: {
  label: string
  view: View
  onView: (v: View) => void
  onNavigate: (action: 'TODAY' | 'PREV' | 'NEXT') => void
  onAdd: () => void
  canAdd?: boolean
  t: TFn
}) {
  const views: { key: View; label: string }[] = [
    { key: Views.MONTH, label: t('agendaCal.month') },
    { key: Views.WEEK, label: t('agendaCal.week') },
    { key: Views.DAY, label: t('agendaCal.day') },
    { key: Views.AGENDA, label: t('agendaCal.agenda') },
  ]
  const groupCls =
    'inline-flex items-center rounded-full border border-primary/40 overflow-hidden text-sm font-medium'
  const segCls =
    'px-4 py-1.5 text-dark dark:text-white hover:bg-lightprimary/50 transition-colors'
  return (
    <div className='flex items-center justify-between gap-3 flex-wrap mb-4'>
      <div className='flex items-center gap-2'>
        <div className={groupCls}>
          <button type='button' onClick={() => onNavigate('TODAY')} className={segCls}>
            {t('agendaCal.today')}
          </button>
          <button
            type='button'
            onClick={() => onNavigate('PREV')}
            className={`${segCls} border-l border-primary/30`}>
            {t('agendaCal.back')}
          </button>
          <button
            type='button'
            onClick={() => onNavigate('NEXT')}
            className={`${segCls} border-l border-primary/30`}>
            {t('agendaCal.next')}
          </button>
        </div>
        {canAdd && (
          <button
            type='button'
            onClick={onAdd}
            className='inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary text-white text-sm font-medium hover:bg-primaryemphasis transition-colors'>
            <Icon icon='tabler:plus' height={16} width={16} />
            {t('agendaCal.new')}
          </button>
        )}
      </div>

      <h5 className='text-base font-semibold text-dark dark:text-white order-first w-full text-center sm:order-none sm:flex-1 sm:min-w-0'>
        {label ? label.charAt(0).toUpperCase() + label.slice(1) : label}
      </h5>

      <div className={groupCls}>
        {views.map((v, i) => (
          <button
            key={v.key}
            type='button'
            onClick={() => onView(v.key)}
            className={`px-4 py-1.5 transition-colors ${i > 0 ? 'border-l border-primary/30' : ''} ${
              view === v.key
                ? 'bg-primary text-white'
                : 'text-dark dark:text-white hover:bg-lightprimary/50'
            }`}>
            {v.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function DateField({
  label,
  value,
  min,
  onChange,
  defaultMonth,
}: {
  label: string
  value: string
  min?: string
  onChange: (v: string) => void
  defaultMonth?: string
}) {
  const { t, locale } = useTranslation()
  const [open, setOpen] = useState(false)
  const date = value ? new Date(`${value}T00:00:00`) : undefined
  const minDate = min ? new Date(`${min}T00:00:00`) : undefined
  const openMonth = date ?? (defaultMonth ? new Date(`${defaultMonth}T00:00:00`) : undefined)

  return (
    <div className='block'>
      <span className='text-xs font-medium text-dark dark:text-white'>{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type='button'
            className='mt-1 w-full flex items-center justify-between gap-2 rounded-md border border-border dark:border-darkborder bg-background px-3 py-2 text-sm text-dark dark:text-white hover:border-primary focus:outline-none focus:border-primary transition-colors'>
            <span>{date ? moment(date).format('DD MMM YYYY') : t('turno.chooseDate')}</span>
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
            defaultMonth={openMonth}
            captionLayout='dropdown'
            startMonth={new Date(2020, 0)}
            endMonth={new Date(2035, 11)}
            disabled={minDate ? { before: minDate } : undefined}
            locale={locale === 'es' ? es : undefined}
            onSelect={(d: Date | undefined) => {
              if (!d) return
              onChange(toDateInput(d))
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}

function PatientPicker({
  valueName,
  onChange,
  t,
}: {
  valueName: string | null
  onChange: (id: string, name: string) => void
  t: TFn
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PatientOption[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    const h = setTimeout(() => {
      void searchPatients(query).then((r) => {
        if (active) {
          setResults(r)
          setLoading(false)
        }
      })
    }, 250)
    return () => {
      active = false
      clearTimeout(h)
    }
  }, [query, open])

  return (
    <div className='block'>
      <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.patient')}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type='button'
            className='mt-1 w-full flex items-center justify-between gap-2 rounded-md border border-border dark:border-darkborder bg-background px-3 py-2 text-sm hover:border-primary focus:outline-none focus:border-primary transition-colors'>
            <span className={valueName ? 'text-dark dark:text-white' : 'text-link dark:text-darklink'}>
              {valueName || t('turno.patientPlaceholder')}
            </span>
            <Icon
              icon='tabler:chevron-down'
              height={15}
              width={15}
              className='text-link dark:text-darklink shrink-0'
            />
          </button>
        </PopoverTrigger>
        <PopoverContent className='w-[280px] p-0' align='start'>
          <div className='p-2 border-b border-border dark:border-darkborder'>
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('turno.searchPatient')}
              className='w-full rounded-md border border-border dark:border-darkborder bg-background px-2.5 py-1.5 text-sm text-dark dark:text-white focus:outline-none focus:border-primary'
            />
          </div>
          <div className='max-h-60 overflow-y-auto py-1'>
            {loading ? (
              <div className='px-3 py-2 text-xs text-link dark:text-darklink'>{t('turno.loading')}</div>
            ) : results.length === 0 ? (
              <div className='px-3 py-2 text-xs text-link dark:text-darklink'>{t('turno.noPatients')}</div>
            ) : (
              results.map((p) => (
                <button
                  key={p.id}
                  type='button'
                  onClick={() => {
                    onChange(p.id, p.name)
                    setOpen(false)
                  }}
                  className='w-full text-left px-3 py-2 text-sm text-dark dark:text-white hover:bg-lightprimary/50 transition-colors'>
                  {p.name}
                  {p.dni && <span className='text-link dark:text-darklink'> · DNI {p.dni}</span>}
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

type Draft = {
  id: string | null
  patientId: string | null
  patientName: string | null
  treatmentSlug: string
  professionalId: string
  sucursal: string
  status: TurnoStatus
  charged: boolean
  allDay: boolean
  startStr: string
  endStr: string
  startTime: string
  endTime: string
  observaciones: string
  packId: string | null
  depositAmount: string
  depositDate: string
  depositReceived: boolean
  depositStatus?: DepositStatus
  depositRejectionReason?: string | null
  totalAmount: string
  rescheduleReason?: string | null
  rescheduleHistory?: RescheduleEntry[]
  treatments?: TurnoTreatment[]
  laserSex: LaserSex | null
  laserZones: string[]
  bodyZones?: string[]
  firstSession?: boolean
  defaultMonth?: string
}

const DEPOSIT_STATUS_COLOR: Record<DepositStatus, string> = {
  pendiente: '#94a3b8',
  recibido: '#f59e0b',
  verificado: '#16a34a',
  rechazado: '#dc2626',
}

const SELECT_CLS =
  'mt-1 w-full pl-2.5 pr-9 py-2 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary transition-colors'
const SELECT_TRIGGER_CLS =
  'mt-1 w-full pl-2.5 pr-3 py-2 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary transition-colors'

function StatusSelect({
  value,
  onChange,
  options,
  labelFor,
  colorFor,
}: {
  value: string
  onChange: (v: string) => void
  options: { key: string; label: string; color: string }[]
  labelFor: (key: string) => string
  colorFor: (key: string) => string
}) {
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const raf = requestAnimationFrame(() => {
      const cont = listRef.current
      const el = cont?.querySelector<HTMLElement>('[data-selected="true"]')
      if (!cont || !el) return
      cont.scrollTop = el.offsetTop - cont.clientHeight / 2 + el.clientHeight / 2
    })
    return () => cancelAnimationFrame(raf)
  }, [open])
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type='button' className={`${SELECT_TRIGGER_CLS} flex items-center justify-between gap-2 text-left`}>
          <span className='flex items-center gap-2 truncate'>
            <span className='h-2.5 w-2.5 rounded-full shrink-0' style={{ backgroundColor: colorFor(value) }} />
            <span className='truncate'>{labelFor(value)}</span>
          </span>
          <Icon icon='tabler:chevron-down' height={15} width={15} className='text-link dark:text-darklink shrink-0' />
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-[240px] p-1' align='start'>
        <div ref={listRef} className='max-h-72 overflow-y-auto'>
          {options.map((s) => (
            <button
              key={s.key}
              type='button'
              data-selected={s.key === value}
              onClick={() => {
                onChange(s.key)
                setOpen(false)
              }}
              className={`w-full text-left flex items-center gap-2 px-2.5 py-1.5 rounded text-sm hover:bg-lightprimary text-dark dark:text-white ${s.key === value ? 'bg-lightprimary/60' : ''}`}>
              <span className='h-2.5 w-2.5 rounded-full shrink-0' style={{ backgroundColor: s.color }} />
              <span className='truncate'>{s.label}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function TreatmentSelect({
  value,
  options,
  onChange,
  colorFor,
  t,
  enabledValues = null,
  isAdmin = false,
}: {
  value: string
  options: Option[]
  onChange: (v: string) => void
  colorFor: (slug: string, name?: string) => string
  t: TFn
  enabledValues?: Set<string> | null
  isAdmin?: boolean
}) {
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const raf = requestAnimationFrame(() => {
      const cont = listRef.current
      const el = cont?.querySelector<HTMLElement>('[data-selected="true"]')
      if (!cont || !el) return
      cont.scrollTop = el.offsetTop - cont.clientHeight / 2 + el.clientHeight / 2
    })
    return () => cancelAnimationFrame(raf)
  }, [open])
  const current = options.find((o) => o.value === value)
  const filtering = enabledValues != null
  const enabled = filtering
    ? options.filter((o) => enabledValues!.has(o.value) || o.value === value)
    : options
  const others = filtering
    ? options.filter((o) => !enabledValues!.has(o.value) && o.value !== value)
    : []
  const renderOpt = (o: Option) => (
    <button
      key={o.value}
      type='button'
      data-selected={o.value === value}
      onClick={() => { onChange(o.value); setOpen(false) }}
      className={`w-full text-left flex items-center gap-2 px-2.5 py-1.5 rounded text-sm hover:bg-lightprimary text-dark dark:text-white ${o.value === value ? 'bg-lightprimary/60' : ''}`}>
      <span className='h-2.5 w-2.5 rounded-sm shrink-0' style={{ backgroundColor: colorFor(o.value, o.label) }} />
      <span className='truncate'>{o.label}</span>
    </button>
  )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type='button' className={`${SELECT_TRIGGER_CLS} flex items-center justify-between gap-2 text-left`}>
          <span className='flex items-center gap-2 truncate'>
            {value && (
              <span
                className='h-2.5 w-2.5 rounded-sm shrink-0'
                style={{ backgroundColor: colorFor(value, current?.label) }}
              />
            )}
            <span className='truncate'>{current ? current.label : t('turno.none')}</span>
          </span>
          <Icon icon='tabler:chevron-down' height={15} width={15} className='text-link dark:text-darklink shrink-0' />
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-[260px] p-1' align='start'>
        <div ref={listRef} className='max-h-72 overflow-y-auto'>
          <button
            type='button'
            onClick={() => { onChange(''); setOpen(false) }}
            className={`w-full text-left px-2.5 py-1.5 rounded text-sm hover:bg-lightprimary text-dark dark:text-white ${value === '' ? 'bg-lightprimary/60' : ''}`}>
            {t('turno.none')}
          </button>
          {enabled.map(renderOpt)}
          {filtering && isAdmin && others.length > 0 && (
            <>
              <div className='px-2.5 pt-2 pb-1 mt-1 border-t border-border dark:border-darkborder text-[11px] font-semibold uppercase tracking-wide text-link/70 dark:text-darklink/70'>
                {t('turno.exceptionGroup')}
              </div>
              {others.map(renderOpt)}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

type LegendItem = { label: string; color: string; shape?: 'dot' | 'bar' | 'ring' }
function LegendDropdown({ label, items }: { label: string; items: LegendItem[] }) {
  const [open, setOpen] = useState(false)
  if (items.length === 0) return null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          className='inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border dark:border-darkborder text-xs font-medium text-link dark:text-darklink hover:border-primary hover:text-primary transition-colors'>
          {label}
          <Icon icon='tabler:chevron-down' height={13} width={13} />
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-auto min-w-[170px] p-2' align='start'>
        <div className='flex flex-col gap-1.5 max-h-72 overflow-y-auto'>
          {items.map((it) => (
            <span key={it.label} className='inline-flex items-center gap-2 text-xs text-dark dark:text-white'>
              {it.shape === 'bar' ? (
                <span className='h-3 w-1.5 rounded-sm shrink-0' style={{ backgroundColor: it.color }} />
              ) : it.shape === 'ring' ? (
                <span className='h-3 w-3 rounded-full border border-border dark:border-darkborder bg-card shrink-0' />
              ) : (
                <span className='h-3 w-3 rounded-full shrink-0' style={{ backgroundColor: it.color }} />
              )}
              {it.label}
            </span>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function EventDialog({
  draft,
  treatments,
  professionals,
  rules,
  exclusions,
  catalogSlugs,
  treatmentDurations,
  treatmentPrices,
  laserConfig,
  laserPriceConfig,
  lunchFor,
  professionalDoesTreatment,
  allEvents,
  dialogAvailWindow,
  isSucursalClosed,
  closureReasonFor,
  isAdmin,
  canEditFull,
  canDelete,
  actorId,
  actorName,
  statusOptions,
  statusLabelFor,
  statusColorFor,
  treatmentColor,
  backDate,
  backView,
  onClose,
  onSaved,
  onReschedule,
  onCloseSession,
  t,
}: {
  draft: Draft
  treatments: Option[]
  professionals: Option[]
  rules: AvailabilityRule[]
  exclusions: AvailabilityExclusion[]
  catalogSlugs: string[]
  treatmentDurations: Map<string, number>
  treatmentPrices: Map<string, number>
  laserConfig: LaserDurationConfig
  laserPriceConfig: LaserRulesJson
  lunchFor: (sucursal: string, professionalId: string | undefined, dateStr: string) => LunchWindow | null
  professionalDoesTreatment: (professionalId: string, slug: string) => boolean
  allEvents: CalendarEvent[]
  dialogAvailWindow: (
    ds: string,
    sucursal: string | undefined,
    slug: string | undefined,
    professionalId: string | undefined,
  ) => { openMin: number; closeMin: number } | null
  isSucursalClosed: (ds: string, sucursal: string) => boolean
  closureReasonFor: (ds: string, sucursal: string) => string
  isAdmin: boolean
  canEditFull: boolean
  canDelete: boolean
  actorId: string | null
  actorName: string
  statusOptions: { key: string; label: string; color: string }[]
  statusLabelFor: (key: string) => string
  statusColorFor: (key: string) => string
  treatmentColor: (slug: string, name?: string) => string
  backDate: string
  backView: string
  onClose: () => void
  onSaved: () => void
  onReschedule?: (turno: RescheduleTurno) => void
  onCloseSession: (prefill: {
    patientId: string
    treatmentSlug?: string
    professionalId?: string
    calendarEventId: string
    sessionDate: string
  }) => void
  t: TFn
}) {
  const [patientId, setPatientId] = useState(draft.patientId)
  const [patientName, setPatientName] = useState(draft.patientName)
  const [treatmentSlug, setTreatmentSlug] = useState(draft.treatmentSlug)
  const [professionalId, setProfessionalId] = useState(draft.professionalId)
  const [sucursal, setSucursal] = useState(draft.sucursal)
  const [status, setStatus] = useState<TurnoStatus>(draft.status)
  const [charged, setCharged] = useState(draft.charged)
  const [allDay] = useState(false)
  const [startStr, setStartStr] = useState(draft.startStr)
  const [endStr, setEndStr] = useState(draft.allDay ? draft.startStr : draft.endStr)
  const [startTime, setStartTime] = useState(draft.allDay ? '09:00' : draft.startTime)
  const [endTime, setEndTime] = useState(draft.allDay ? '09:30' : draft.endTime)
  const [observaciones, setObservaciones] = useState(draft.observaciones)
  const [depositAmount, setDepositAmount] = useState(draft.depositAmount)
  const [depositDate, setDepositDate] = useState(draft.depositDate)
  const [depositReceived, setDepositReceived] = useState(draft.depositReceived)
  const [depositStatus, setDepositStatusState] = useState<DepositStatus>(
    draft.depositStatus ?? 'pendiente',
  )
  const [depositRejectionReason, setDepositRejectionReason] = useState(
    draft.depositRejectionReason ?? '',
  )
  const [showRejectReason, setShowRejectReason] = useState(false)
  const [depositVerifSaving, setDepositVerifSaving] = useState(false)
  const [depositVerifError, setDepositVerifError] = useState<string | null>(null)
  const [depositVerifSaved, setDepositVerifSaved] = useState(false)
  const applyDepositStatus = useCallback(
    async (next: DepositStatus, reason?: string) => {
      if (!draft.id) return
      setDepositVerifSaving(true)
      setDepositVerifError(null)
      setDepositVerifSaved(false)
      const err = await setDepositStatus(draft.id, next, reason ?? null)
      setDepositVerifSaving(false)
      if (err) {
        setDepositVerifError(err)
        return
      }
      setDepositStatusState(next)
      setDepositReceived(next === 'verificado')
      setDepositRejectionReason(next === 'rechazado' ? (reason ?? '') : '')
      setShowRejectReason(false)
      setDepositVerifSaved(true)
    },
    [draft.id],
  )
  const [totalAmount, setTotalAmount] = useState(draft.totalAmount)
  const [firstSession, setFirstSession] = useState(draft.firstSession ?? false)
  const [laserSex, setLaserSex] = useState<LaserSex>(draft.laserSex ?? 'mujer')
  const [laserZones, setLaserZones] = useState<string[]>(draft.laserZones ?? [])
  const [zoneQuery, setZoneQuery] = useState('')
  const isLaser = isLaserSlug(treatmentSlug)
  const [bodyZones, setBodyZones] = useState<string[]>(draft.bodyZones ?? [])
  const [bodyZoneInput, setBodyZoneInput] = useState('')
  const [bodyZoneOpen, setBodyZoneOpen] = useState(false)

  const money = (s: string) => {
    const n = parseFloat(s.replace(/[^\d.,]/g, '').replace(',', '.'))
    return Number.isNaN(n) ? 0 : n
  }
  const moneyOrNull = (s: string): number | null => (s.trim() === '' ? null : money(s))
  const initTreatments =
    draft.treatments && draft.treatments.length > 0
      ? draft.treatments
      : draft.treatmentSlug
        ? [{ slug: draft.treatmentSlug, subtotal: null, discount: null } as TurnoTreatment]
        : []
  const [primarySubtotal, setPrimarySubtotal] = useState(
    initTreatments[0]?.subtotal != null ? String(initTreatments[0]!.subtotal) : '',
  )
  const [primaryDiscount, setPrimaryDiscount] = useState(
    initTreatments[0]?.discount != null ? String(initTreatments[0]!.discount) : '',
  )
  type ExtraLine = { slug: string; subtotal: string; discount: string }
  const [extraTreatments, setExtraTreatments] = useState<ExtraLine[]>(
    initTreatments.slice(1).map((l) => ({
      slug: l.slug,
      subtotal: l.subtotal != null ? String(l.subtotal) : '',
      discount: l.discount != null ? String(l.discount) : '',
    })),
  )
  const enabledTreatmentValues = useMemo(
    () =>
      professionalId
        ? new Set(treatments.filter((o) => professionalDoesTreatment(professionalId, o.value)).map((o) => o.value))
        : null,
    [professionalId, treatments, professionalDoesTreatment],
  )
  const [packId, setPackId] = useState<string | null>(draft.packId)
  const [packConfigs, setPackConfigs] = useState<TreatmentPackConfig[]>([])
  const [activePacks, setActivePacks] = useState<PatientPack[]>([])
  const [packAttended, setPackAttended] = useState(0)
  const [creatingPack, setCreatingPack] = useState(false)
  const router = useRouter()
  const [basics, setBasics] = useState<PatientBasics | null>(null)
  useEffect(() => {
    if (!patientId) {
      setBasics(null)
      return
    }
    let active = true
    void fetchPatientBasics(patientId).then((b) => {
      if (active) setBasics(b)
    })
    return () => {
      active = false
    }
  }, [patientId])
  useEffect(() => {
    let active = true
    void fetchPackConfigs().then(({ data }) => {
      if (active) setPackConfigs(data)
    })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!patientId || !treatmentSlug) {
      setActivePacks([])
      return
    }
    let active = true
    void (async () => {
      const packs = await fetchActivePacks(patientId, treatmentSlug)
      const consumed = await fetchPacksConsumed(packs.map((p) => p.id))
      const selectable: PatientPack[] = []
      for (const p of packs) {
        const done = Math.min(p.totalSessions, (consumed.get(p.id) ?? 0) + p.manualAdjustment)
        if (done >= p.totalSessions) {
          void updatePatientPack(p.id, { status: 'completed' })
        } else {
          selectable.push(p)
        }
      }
      if (draft.packId && !selectable.some((p) => p.id === draft.packId)) {
        const all = await fetchPatientPacks(patientId)
        const linked = all.data.find((p) => p.id === draft.packId)
        if (linked) selectable.unshift({ ...linked, status: 'completed' })
      }
      if (active) setActivePacks(selectable)
    })()
    return () => {
      active = false
    }
  }, [patientId, treatmentSlug, draft.packId])
  useEffect(() => {
    if (!packId) {
      setPackAttended(0)
      return
    }
    let active = true
    void fetchPackTurnos(packId).then((turnos) => {
      if (active) setPackAttended(turnos.filter((x) => turnoConsumesSession(x.status)).length)
    })
    return () => {
      active = false
    }
  }, [packId])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const suggestedMinutesFor = (
    slug: string,
    first: boolean,
    zones: string[],
    sex: LaserSex,
  ): number => {
    if (isLaserSlug(slug) && zones.length > 0) {
      return computeLaserDuration(sex, zones, laserConfig).minutes
    }
    return suggestDurationMinutes(slug, first, undefined, treatmentDurations.get(slug))
  }
  const applyAutoDuration = (
    slug: string,
    first: boolean,
    sStr: string = startStr,
    sTime: string = startTime,
    zones: string[] = laserZones,
    sex: LaserSex = laserSex,
    extras: { slug: string }[] = extraTreatments,
  ) => {
    if (allDay || !slug || !sStr || !sTime) return
    const extraMin = extras.reduce(
      (sum, e) =>
        sum + (e.slug ? suggestDurationMinutes(e.slug, false, undefined, treatmentDurations.get(e.slug)) : 0),
      0,
    )
    const minutes = suggestedMinutesFor(slug, first, zones, sex) + extraMin
    if (minutes <= 0) return
    const end = new Date(dateTime(sStr, sTime).getTime() + minutes * 60_000)
    setEndStr(toDateInput(end))
    setEndTime(toTimeInput(end))
  }
  const applyAutoPrice = (
    slug: string = treatmentSlug,
    zones: string[] = laserZones,
    sex: LaserSex = laserSex,
  ) => {
    if (!isLaserSlug(slug) || zones.length === 0) return
    const { listTotal } = computeLaserPrice(sex, zones, laserConfig, laserPriceConfig)
    if (listTotal > 0) {
      const s = String(listTotal)
      setPrimarySubtotal(s)
      recalcTotal(s, primaryDiscount, extraTreatments)
    }
  }
  const toggleLaserZone = (key: string) => {
    const next = laserZones.includes(key) ? laserZones.filter((k) => k !== key) : [...laserZones, key]
    setLaserZones(next)
    applyAutoDuration(treatmentSlug, firstSession, startStr, startTime, next, laserSex)
    applyAutoPrice(treatmentSlug, next, laserSex)
  }
  const changeLaserSex = (sex: LaserSex) => {
    setLaserSex(sex)
    const valid = new Set(laserConfig[sex].zones.map((z) => z.key))
    const kept = laserZones.filter((k) => valid.has(k))
    setLaserZones(kept)
    applyAutoDuration(treatmentSlug, firstSession, startStr, startTime, kept, sex)
    applyAutoPrice(treatmentSlug, kept, sex)
  }
  const laserPrice = useMemo(
    () => computeLaserPrice(laserSex, laserZones, laserConfig, laserPriceConfig),
    [laserSex, laserZones, laserConfig, laserPriceConfig],
  )
  const zonePriceByKey = useMemo(() => {
    const m = new Map<string, number | null>()
    const byKey = new Map(laserPriceConfig.zones.map((z) => [z.key, z.pricePerSession]))
    const keyMap = LASER_PRICE_KEY_BY_ZONE[laserSex]
    for (const z of laserConfig[laserSex].zones) {
      const pk = keyMap[z.key]
      m.set(z.key, pk != null ? byKey.get(pk) ?? null : null)
    }
    return m
  }, [laserSex, laserConfig, laserPriceConfig])
  const fmtMoney = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`

  const suggestedSubtotalFor = (slug: string): number => {
    if (!slug) return 0
    if (isLaserSlug(slug)) return computeLaserPrice(laserSex, laserZones, laserConfig, laserPriceConfig).listTotal
    return treatmentPrices.get(slug) ?? 0
  }
  const recalcTotal = (pSub: string, pDisc: string, extras: ExtraLine[]) => {
    let sum = Math.max(0, money(pSub) - money(pDisc))
    for (const e of extras) if (e.slug) sum += Math.max(0, money(e.subtotal) - money(e.discount))
    setTotalAmount(sum > 0 ? String(sum) : '')
  }
  const buildTreatments = (): TurnoTreatment[] => {
    if (!treatmentSlug) return []
    return [
      { slug: treatmentSlug, subtotal: moneyOrNull(primarySubtotal), discount: moneyOrNull(primaryDiscount) },
      ...extraTreatments
        .filter((e) => e.slug)
        .map((e) => ({ slug: e.slug, subtotal: moneyOrNull(e.subtotal), discount: moneyOrNull(e.discount) })),
    ]
  }
  const addExtraTreatment = () => setExtraTreatments((prev) => [...prev, { slug: '', subtotal: '', discount: '' }])
  const removeExtraTreatment = (idx: number) => {
    const next = extraTreatments.filter((_, i) => i !== idx)
    setExtraTreatments(next)
    recalcTotal(primarySubtotal, primaryDiscount, next)
    applyAutoDuration(treatmentSlug, firstSession, startStr, startTime, laserZones, laserSex, next)
  }
  const changeExtraTreatment = (idx: number, patch: Partial<ExtraLine>) => {
    const next = extraTreatments.map((e, i) => (i === idx ? { ...e, ...patch } : e))
    if (patch.slug !== undefined) {
      next[idx] = { ...next[idx]!, subtotal: String(suggestedSubtotalFor(patch.slug) || '') }
    }
    setExtraTreatments(next)
    recalcTotal(primarySubtotal, primaryDiscount, next)
    applyAutoDuration(treatmentSlug, firstSession, startStr, startTime, laserZones, laserSex, next)
  }

  const toggleBodyZone = (z: string) =>
    setBodyZones((prev) => (prev.includes(z) ? prev.filter((x) => x !== z) : [...prev, z]))
  const addBodyZoneFromInput = () => {
    const z = bodyZoneInput.trim()
    if (!z) return
    setBodyZones((prev) => (prev.some((x) => x.toLowerCase() === z.toLowerCase()) ? prev : [...prev, z]))
    setBodyZoneInput('')
  }
  const isEdit = draft.id !== null

  const packConfig = packConfigs.find((c) => c.treatmentSlug === treatmentSlug && c.active) ?? null
  const selectedPack = activePacks.find((p) => p.id === packId) ?? null
  const packStats = selectedPack
    ? packProgress(selectedPack.totalSessions, packAttended, selectedPack.manualAdjustment)
    : null

  async function createPack() {
    if (!patientId || !packConfig || creatingPack) return
    const isDarkNow =
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    if (activePacks.length > 0) {
      const res = await Swal.fire({
        icon: 'question',
        iconColor: '#5d87ff',
        title: t('turno.pack.dupTitle'),
        text: t('turno.pack.dupBody', { label: packConfig.label }),
        showCancelButton: true,
        confirmButtonText: t('turno.pack.dupConfirm'),
        cancelButtonText: t('agendaCal.cancel'),
        confirmButtonColor: '#5d87ff',
        cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
        background: isDarkNow ? '#2a3547' : '#ffffff',
        color: isDarkNow ? '#ffffff' : '#2a3547',
        width: '400px',
        customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
      })
      if (!res.isConfirmed) return
    }
    setCreatingPack(true)
    const { data, error: err } = await createPatientPack({
      patientId,
      treatmentSlug,
      totalSessions: packConfig.totalSessions,
      label: packConfig.label,
    })
    setCreatingPack(false)
    if (err || !data) {
      setError(err)
      return
    }
    setActivePacks((prev) => [data, ...prev])
    setPackId(data.id)
  }
  async function removeSelectedPack() {
    if (!selectedPack) return
    const isDarkNow =
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    const res = await Swal.fire({
      icon: 'warning',
      iconColor: '#fa896b',
      title: t('turno.pack.deleteTitle'),
      text: t('turno.pack.deleteBody'),
      showCancelButton: true,
      confirmButtonText: t('turno.pack.deleteConfirm'),
      cancelButtonText: t('agendaCal.cancel'),
      confirmButtonColor: '#fa896b',
      cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
      background: isDarkNow ? '#2a3547' : '#ffffff',
      color: isDarkNow ? '#ffffff' : '#2a3547',
      width: '400px',
      customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
    })
    if (!res.isConfirmed) return
    const id = selectedPack.id
    const err = await deletePatientPack(id)
    if (err) {
      setError(err)
      return
    }
    setActivePacks((prev) => prev.filter((p) => p.id !== id))
    setPackId(null)
  }

  const valid =
    !!patientId &&
    !!startStr &&
    !!endStr &&
    (isEdit || !!sucursal) &&
    (allDay
      ? endStr >= startStr
      : !!startTime &&
        !!endTime &&
        dateTime(endStr, endTime).getTime() > dateTime(startStr, startTime).getTime())

  const hasClosedDay = useMemo(() => {
    if (!sucursal || !startStr) return false
    const pid = professionalId || undefined
    const endBound = allDay ? endStr || startStr : startStr
    const end = new Date(`${endBound}T00:00:00`)
    for (const d = new Date(`${startStr}T00:00:00`); d <= end; d.setDate(d.getDate() + 1)) {
      const ds = toDateInput(d)
      const open = treatmentSlug
        ? availabilityFor(ds, sucursal, treatmentSlug, rules, exclusions, pid, undefined, !!pid).open
        : pid
          ? catalogSlugs.some((s) => availabilityFor(ds, sucursal, s, rules, exclusions, pid, undefined, true).open)
          : anyTreatmentAvailability(ds, sucursal, catalogSlugs, rules, exclusions).open
      if (!open) return true
    }
    return false
  }, [sucursal, treatmentSlug, professionalId, startStr, endStr, allDay, rules, exclusions, catalogSlugs])

  const startScrollMin = useMemo(
    () =>
      dialogAvailWindow(
        startStr,
        sucursal || undefined,
        treatmentSlug || undefined,
        professionalId || undefined,
      )?.openMin ?? null,
    [dialogAvailWindow, startStr, sucursal, treatmentSlug, professionalId],
  )

  const inlineIssues = useMemo(() => {
    const who = professionalId ? professionals.find((p) => p.value === professionalId)?.label || '' : ''
    const sucTxt = sucursal ? sucursalLabel(sucursal) : ''
    const list: string[] = []
    const performs = !professionalId || !treatmentSlug || professionalDoesTreatment(professionalId, treatmentSlug)
    if (professionalId && treatmentSlug && !performs) {
      const treatmentLabel = treatments.find((tt) => tt.value === treatmentSlug)?.label || treatmentSlug
      list.push(t('turno.incompatTreatment', { name: who, treatment: treatmentLabel }))
    }
    if (professionalId) {
      for (const line of extraTreatments) {
        if (line.slug && !professionalDoesTreatment(professionalId, line.slug)) {
          const label = treatments.find((tt) => tt.value === line.slug)?.label || line.slug
          list.push(t('turno.incompatTreatment', { name: who, treatment: label }))
        }
      }
    }
    if (hasClosedDay) {
      list.push(who ? t('turno.noAvailWho', { name: who, sucursal: sucTxt }) : t('turno.noAvailBranch', { sucursal: sucTxt }))
    }
    return list
  }, [professionalId, treatmentSlug, hasClosedDay, professionals, treatments, sucursal, professionalDoesTreatment, extraTreatments, t])

  async function save() {
    if (!valid || saving) return
    const isDarkNow =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark')
    const placementChanged =
      !isEdit ||
      startStr !== draft.startStr ||
      sucursal !== draft.sucursal ||
      professionalId !== draft.professionalId ||
      startTime !== draft.startTime ||
      endTime !== draft.endTime ||
      (allDay && (endStr || startStr) !== (draft.endStr || draft.startStr))
    const closedByFeriado = (() => {
      if (!sucursal || !startStr || !placementChanged) return false
      const endBound = allDay ? endStr || startStr : startStr
      const end = new Date(`${endBound}T00:00:00`)
      for (const d = new Date(`${startStr}T00:00:00`); d <= end; d.setDate(d.getDate() + 1)) {
        if (isSucursalClosed(toDateInput(d), sucursal)) return true
      }
      return false
    })()
    if (closedByFeriado) {
      const reason = closureReasonFor(startStr, sucursal)
      const motivo = reason ? ` ${t('turno.closedReason', { reason })}` : ''
      const sucTxt = sucursal ? sucursalLabel(sucursal) : ''
      const commonSwal = {
        background: isDarkNow ? '#2a3547' : '#ffffff',
        color: isDarkNow ? '#ffffff' : '#2a3547',
        width: '380px',
        customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
      }
      if (isAdmin) {
        const res = await Swal.fire({
          ...commonSwal,
          icon: 'warning',
          iconColor: '#fa896b',
          title: t('turno.closedBlockedTitle'),
          text: `${t('turno.closedAdminBody', { sucursal: sucTxt })}${motivo}`,
          showCancelButton: true,
          confirmButtonText: t('turno.closedGoFeriados'),
          cancelButtonText: t('agendaCal.cancel'),
          confirmButtonColor: '#5d87ff',
          cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
        })
        if (res.isConfirmed && typeof window !== 'undefined') {
          const snapshot: Draft = {
            id: draft.id,
            patientId,
            patientName,
            treatmentSlug,
            professionalId,
            sucursal,
            status,
            charged,
            allDay: false,
            startStr,
            endStr,
            startTime,
            endTime,
            observaciones,
            packId,
            depositAmount,
            depositDate,
            depositReceived,
            totalAmount,
            treatments: buildTreatments(),
            laserSex: isLaser ? laserSex : null,
            laserZones: isLaser ? laserZones : [],
            bodyZones: isLaser ? [] : bodyZones,
            firstSession,
          }
          try {
            sessionStorage.setItem(
              RETURN_TURNO_KEY,
              JSON.stringify({ draft: snapshot, view: backView, date: backDate }),
            )
          } catch {
          }
          const qs = new URLSearchParams({ tab: 'feriados' })
          if (sucursal) qs.set('suc', sucursal)
          if (startStr) qs.set('date', startStr)
          window.location.href = `/auto-gestion?${qs.toString()}`
        }
        return
      }
      await Swal.fire({
        ...commonSwal,
        icon: 'error',
        title: t('turno.closedBlockedTitle'),
        text: `${t('turno.closedStaffBody', { sucursal: sucTxt })}${motivo}`,
        confirmButtonText: t('turno.closedBlockedOk'),
        confirmButtonColor: '#5d87ff',
      })
      return
    }
    const whoLabel = professionalId
      ? professionals.find((p) => p.value === professionalId)?.label || ''
      : ''
    const sucTxt = sucursal ? sucursalLabel(sucursal) : ''
    const performsSelectedTreatment =
      !professionalId || !treatmentSlug || professionalDoesTreatment(professionalId, treatmentSlug)
    const incompat: string[] = []
    if (!performsSelectedTreatment) {
      const treatmentLabel = treatmentSlug
        ? treatments.find((tt) => tt.value === treatmentSlug)?.label || treatmentSlug
        : ''
      incompat.push(t('turno.incompatTreatment', { name: whoLabel, treatment: treatmentLabel }))
    }
    if (hasClosedDay) {
      incompat.push(
        whoLabel
          ? t('turno.noAvailWho', { name: whoLabel, sucursal: sucTxt })
          : t('turno.noAvailBranch', { sucursal: sucTxt }),
      )
    }
    if (incompat.length > 0 && !closedByFeriado && placementChanged) {
      const commonSwal = {
        background: isDarkNow ? '#2a3547' : '#ffffff',
        color: isDarkNow ? '#ffffff' : '#2a3547',
        width: '400px',
        customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
      }
      const listHtml = `<ul style="text-align:left;margin:0 0 .6em;padding-left:1.15em">${incompat
        .map((i) => `<li style="margin:.15em 0">${i}</li>`)
        .join('')}</ul>`
      if (isAdmin) {
        const res = await Swal.fire({
          ...commonSwal,
          icon: 'warning',
          iconColor: '#ffae1f',
          title: t('turno.incompatTitle'),
          html: `${listHtml}<div>${t('turno.noAvailAdminTail')}</div>`,
          showConfirmButton: true,
          showDenyButton: true,
          showCancelButton: true,
          confirmButtonText: t('turno.noAvailAuthorize'),
          denyButtonText: t('turno.noAvailEditDispo'),
          cancelButtonText: t('agendaCal.cancel'),
          confirmButtonColor: '#5d87ff',
          denyButtonColor: '#13deb9',
          cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
        })
        if (res.isDenied) {
          if (typeof window !== 'undefined') {
            const snapshot: Draft = {
              id: draft.id,
              patientId,
              patientName,
              treatmentSlug,
              professionalId,
              sucursal,
              status,
              charged,
              allDay: false,
              startStr,
              endStr,
              startTime,
              endTime,
              observaciones,
              packId,
              depositAmount,
              depositDate,
              depositReceived,
              totalAmount,
              treatments: buildTreatments(),
              laserSex: isLaser ? laserSex : null,
              laserZones: isLaser ? laserZones : [],
              bodyZones: isLaser ? [] : bodyZones,
              firstSession,
            }
            try {
              sessionStorage.setItem(
                RETURN_TURNO_KEY,
                JSON.stringify({ draft: snapshot, view: backView, date: backDate }),
              )
            } catch {
            }
            const capabilityIssue = !performsSelectedTreatment
            const qs = new URLSearchParams({ tab: capabilityIssue ? 'profesionales' : 'disponibilidad' })
            if (professionalId) qs.set('prof', professionalId)
            if (!capabilityIssue) {
              if (sucursal) qs.set('suc', sucursal)
              if (startStr) qs.set('date', startStr)
            }
            window.location.href = `/auto-gestion?${qs.toString()}`
          }
          return
        }
        if (!res.isConfirmed) return
      } else {
        await Swal.fire({
          ...commonSwal,
          icon: 'error',
          title: t('turno.incompatTitle'),
          html: `${listHtml}<div>${t('turno.noAvailStaffTail')}</div>`,
          confirmButtonText: t('turno.closedBlockedOk'),
          confirmButtonColor: '#5d87ff',
        })
        return
      }
    }
    if (!allDay && sucursal && placementChanged) {
      const lunch = lunchFor(sucursal, professionalId || undefined, startStr)
      if (lunch) {
        const s = dateTime(startStr, startTime)
        const e = dateTime(startStr, endTime)
        const sMin = s.getHours() * 60 + s.getMinutes()
        const eMin = e.getHours() * 60 + e.getMinutes()
        if (sMin < lunch.endMin && eMin > lunch.startMin) {
          const commonSwal = {
            background: isDarkNow ? '#2a3547' : '#ffffff',
            color: isDarkNow ? '#ffffff' : '#2a3547',
            width: '380px',
            customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
          }
          if (isAdmin) {
            const res = await Swal.fire({
              ...commonSwal,
              icon: 'warning',
              iconColor: '#ffae1f',
              title: t('turno.lunchTitle'),
              text: t('turno.lunchAdminBody'),
              showCancelButton: true,
              confirmButtonText: t('turno.lunchAuthorize'),
              cancelButtonText: t('agendaCal.cancel'),
              confirmButtonColor: '#5d87ff',
              cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
            })
            if (!res.isConfirmed) return
          } else {
            await Swal.fire({
              ...commonSwal,
              icon: 'error',
              title: t('turno.lunchTitle'),
              text: t('turno.lunchStaffBody'),
              confirmButtonText: t('turno.closedBlockedOk'),
              confirmButtonColor: '#5d87ff',
            })
            return
          }
        }
      }
    }
    if (!allDay && (professionalId || sucursal)) {
      const s = dateTime(startStr, startTime).getTime()
      const e = dateTime(startStr, endTime).getTime()
      const conflicts = allEvents.filter(
        (ev) =>
          ev.id !== draft.id &&
          !ev.allDay &&
          ev.status !== 'cancelado' &&
          (professionalId
            ? ev.professionalId === professionalId
            : ev.sucursal === sucursal) &&
          ev.start.getTime() < e &&
          ev.end.getTime() > s,
      )
      if (conflicts.length > 0) {
        const exact =
          !!professionalId &&
          conflicts.some((c) => c.professionalId === professionalId && c.start.getTime() === s)
        const other = conflicts[0]!
        const otherName = other.patientName || other.title || t('turno.none')
        const otherRange = `${toTimeInput(other.start)} - ${toTimeInput(other.end)}`
        const isDark =
          typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark')
        const res = await Swal.fire({
          title: t(exact ? 'turno.overlapExactTitle' : 'turno.overlapTitle'),
          text: t(exact ? 'turno.overlapExactBody' : 'turno.overlapBody', {
            name: otherName,
            range: otherRange,
          }),
          icon: 'warning',
          iconColor: exact ? '#fa896b' : '#ffae1f',
          showCancelButton: true,
          confirmButtonText: t('turno.overlapConfirm'),
          cancelButtonText: t('agendaCal.cancel'),
          confirmButtonColor: exact ? '#fa896b' : '#5d87ff',
          cancelButtonColor: isDark ? '#3f4a5d' : '#e5e7eb',
          background: isDark ? '#2a3547' : '#ffffff',
          color: isDark ? '#ffffff' : '#2a3547',
          width: '380px',
          customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
        })
        if (!res.isConfirmed) return
      }
    }
    setSaving(true)
    setError(null)
    const input = {
      title: patientName ?? 'Turno',
      start: allDay ? startOfDay(startStr) : dateTime(startStr, startTime),
      end: allDay ? endOfDay(endStr) : dateTime(startStr, endTime),
      allDay,
      status,
      charged,
      patientId,
      professionalId: professionalId || null,
      sucursal: sucursal || null,
      treatmentSlug: treatmentSlug || null,
      observaciones: observaciones.trim() || null,
      packId: packId || null,
      depositAmount: depositAmount.trim() ? Number(depositAmount.replace(/[^\d.,]/g, '').replace(',', '.')) : null,
      depositDate: depositDate || null,
      depositReceived,
      totalAmount: totalAmount.trim() ? Number(totalAmount.replace(/[^\d.,]/g, '').replace(',', '.')) : null,
      treatments: buildTreatments(),
      laserSex: isLaser ? laserSex : null,
      laserZones: isLaser ? laserZones : [],
      bodyZones: isLaser ? [] : bodyZones,
      firstSession,
    }
    const statusLabel = (s: TurnoStatus) => statusLabelFor(s)
    const profLabel = (id: string) => professionals.find((p) => p.value === id)?.label ?? id
    const sucLabel = (s: string) => (s ? sucursalLabel(s) : t('turno.none'))
    let auditAction: 'created' | 'updated' | 'rescheduled' | 'status_changed' | 'forced_closed'
    let auditDetail: string
    if (!isEdit) {
      auditAction = closedByFeriado ? 'forced_closed' : 'created'
      auditDetail = `${t('turnoAudit.created')}: ${statusLabel(status)}`
    } else {
      const changes: string[] = []
      const dateChanged =
        draft.startStr !== startStr ||
        draft.endStr !== endStr ||
        draft.startTime !== startTime ||
        draft.endTime !== endTime ||
        draft.allDay !== allDay
      if (dateChanged)
        changes.push(`${t('turnoAudit.rescheduledTo')} ${ymdToDMY(startStr)}${allDay ? '' : ' ' + startTime}`)
      if (draft.status !== status)
        changes.push(`${t('turnoAudit.status')}: ${statusLabel(draft.status)} → ${statusLabel(status)}`)
      if (draft.sucursal !== sucursal)
        changes.push(`${t('turnoAudit.sucursal')}: ${sucLabel(draft.sucursal)} → ${sucLabel(sucursal)}`)
      if (draft.professionalId !== professionalId)
        changes.push(
          `${t('turnoAudit.professional')}: ${draft.professionalId ? profLabel(draft.professionalId) : t('turno.none')} → ${professionalId ? profLabel(professionalId) : t('turno.none')}`,
        )
      if (draft.charged !== charged)
        changes.push(charged ? t('turnoAudit.charged') : t('turnoAudit.uncharged'))
      auditAction = dateChanged
        ? 'rescheduled'
        : draft.status !== status
          ? 'status_changed'
          : 'updated'
      auditDetail = changes.length ? changes.join(' · ') : t('turnoAudit.updated')
    }
    if (closedByFeriado) auditDetail += ` · ${t('turnoAudit.forcedNote')}`

    let savedId: string | null = draft.id
    let err: string | null
    if (isEdit) {
      err = await updateCalendarEvent(draft.id as string, input)
    } else {
      const res = await createCalendarEvent(input)
      err = res.error
      savedId = res.data?.id ?? null
    }
    setSaving(false)
    if (err) {
      setError(err)
      return
    }
    void logTurnoAudit({
      calendarEventId: savedId,
      patientId,
      action: auditAction,
      detail: auditDetail,
      changedBy: actorId,
      changedByName: actorName,
    })
    onSaved()
  }

  async function remove() {
    if (!isEdit || !canDelete) return
    const isDark =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark')
    const res = await Swal.fire({
      title: t('agendaCal.deleteConfirmTitle'),
      text: t('agendaCal.deleteConfirmBody'),
      icon: 'warning',
      iconColor: '#ffae1f',
      showCancelButton: true,
      confirmButtonText: t('agendaCal.deleteYes'),
      cancelButtonText: t('agendaCal.cancel'),
      confirmButtonColor: '#fa896b',
      cancelButtonColor: isDark ? '#3f4a5d' : '#e5e7eb',
      background: isDark ? '#2a3547' : '#ffffff',
      color: isDark ? '#ffffff' : '#2a3547',
      width: '360px',
      customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
    })
    if (!res.isConfirmed) return
    setSaving(true)
    const err = await deleteCalendarEvent(draft.id as string)
    setSaving(false)
    if (err) {
      setError(err)
      return
    }
    void logTurnoAudit({
      calendarEventId: null,
      patientId,
      action: 'deleted',
      detail: t('turnoAudit.deleted'),
      changedBy: actorId,
      changedByName: actorName,
    })
    onSaved()
  }

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50'
      onClick={onClose}>
      <div
        className='w-full max-w-lg rounded-xl bg-card shadow-xl flex flex-col max-h-[90vh]'
        onClick={(e) => e.stopPropagation()}>
        <div className='p-6 pb-3 shrink-0'>
          <div className='flex items-start justify-between mb-1'>
            <h3 className='text-lg font-semibold text-dark dark:text-white'>
              {isEdit ? t('turno.editTitle') : t('turno.addTitle')}
            </h3>
            <button
              type='button'
              onClick={onClose}
              aria-label={t('agendaCal.cancel')}
              className='text-link dark:text-darklink hover:text-primary transition-colors'>
              <Icon icon='tabler:x' height={20} width={20} />
            </button>
          </div>
          <p className='text-xs text-link dark:text-darklink'>{t('turno.subtitle')}</p>
        </div>

        <div className='px-6 pb-4 overflow-y-auto flex-1 space-y-4'>
          {!canEditFull && (
            <div className='rounded-md border border-primary/30 bg-lightprimary/20 dark:bg-lightprimary/10 p-3 space-y-2'>
              <p className='text-xs text-link dark:text-darklink flex items-start gap-1.5'>
                <Icon icon='solar:lock-keyhole-minimalistic-line-duotone' height={14} width={14} className='mt-0.5 shrink-0' />
                {t('turno.profStatusOnly')}
              </p>
              <label className='block'>
                <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.status')}</span>
                <StatusSelect
                  value={status}
                  onChange={(v) => setStatus(v as TurnoStatus)}
                  options={statusOptions}
                  labelFor={statusLabelFor}
                  colorFor={statusColorFor}
                />
              </label>
            </div>
          )}
          <fieldset disabled={!canEditFull} className='space-y-4 min-w-0 border-0 p-0 m-0 disabled:opacity-60'>
          <PatientPicker
            valueName={patientName}
            onChange={(id, name) => {
              setPatientId(id)
              setPatientName(name)
            }}
            t={t}
          />

          {basics && (
            <div className='rounded-md border border-border dark:border-darkborder bg-lightprimary/30 dark:bg-white/5 px-3 py-2.5 text-xs space-y-1'>
              <div className='flex items-center justify-between gap-2'>
                <span className='font-semibold text-dark dark:text-white text-sm'>{basics.fullName}</span>
                <div className='flex items-center gap-3 shrink-0'>
                {whatsappWebHref(basics.phone) && (
                  <a
                    href={whatsappWebHref(basics.phone)!}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='inline-flex items-center gap-1 text-success hover:underline font-medium'>
                    <Icon icon='tabler:brand-whatsapp' height={14} width={14} />
                    {t('turno.whatsapp')}
                  </a>
                )}
                {patientId && (
                  <button
                    type='button'
                    onClick={() => {
                      const snapshot: Draft = {
                        id: draft.id,
                        patientId,
                        patientName,
                        treatmentSlug,
                        professionalId,
                        sucursal,
                        status,
                        charged,
                        allDay: false,
                        startStr,
                        endStr,
                        startTime,
                        endTime,
                        observaciones,
                        packId,
                        depositAmount,
                        depositDate,
                        depositReceived,
                        totalAmount,
                        treatments: buildTreatments(),
                        laserSex: isLaser ? laserSex : null,
                        laserZones: isLaser ? laserZones : [],
                        bodyZones: isLaser ? [] : bodyZones,
                        firstSession,
                      }
                      try {
                        sessionStorage.setItem(
                          RETURN_TURNO_KEY,
                          JSON.stringify({ draft: snapshot, view: backView, date: backDate }),
                        )
                      } catch {
                      }
                      router.push(
                        `/pacientes/${patientId}?from=agenda&date=${backDate}&view=${backView}`,
                      )
                    }}
                    className='inline-flex items-center gap-1 text-primary hover:underline font-medium shrink-0'>
                    <Icon icon='solar:user-id-line-duotone' height={14} width={14} />
                    {t('turno.viewFicha')}
                  </button>
                )}
                </div>
              </div>
              <div className='flex flex-wrap gap-x-4 gap-y-1 text-link dark:text-darklink'>
                {basics.dni && <span>{t('turno.dni')}: {basics.dni}</span>}
                {basics.phone && <span>{t('turno.phone')}: {basics.phone}</span>}
                {basics.email && <span>{t('turno.email')}: {basics.email}</span>}
                {basics.birthdate && (
                  <span>
                    {t('turno.birthdate')}: {basics.birthdate}
                    {computeAge(basics.birthdate) != null ? ` (${computeAge(basics.birthdate)} ${t('turno.yearsShort')})` : ''}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className='grid grid-cols-2 gap-3'>
            <label className='block'>
              <span className='flex items-center gap-1.5 text-xs font-medium text-dark dark:text-white'>
                {t('turno.treatment')}
                {selectedPack && (
                  <span
                    className='inline-block rounded px-1 text-[10px] font-extrabold leading-tight'
                    style={{ backgroundColor: '#c026d3', color: '#ffffff' }}>
                    {selectedPack.label}
                  </span>
                )}
              </span>
              <TreatmentSelect
                value={treatmentSlug}
                options={treatments}
                onChange={(v) => {
                  setTreatmentSlug(v)
                  const zones = isLaserSlug(v) ? laserZones : []
                  if (!isLaserSlug(v) && laserZones.length) setLaserZones([])
                  applyAutoDuration(v, firstSession, startStr, startTime, zones, laserSex)
                  const sub = String(suggestedSubtotalFor(v) || '')
                  setPrimarySubtotal(sub)
                  recalcTotal(sub, primaryDiscount, extraTreatments)
                  applyAutoPrice(v, zones, laserSex)
                }}
                colorFor={treatmentColor}
                t={t}
                enabledValues={enabledTreatmentValues}
                isAdmin={isAdmin}
              />
            </label>
            <label className='block'>
              <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.professional')}</span>
              <select value={professionalId} onChange={(e) => setProfessionalId(e.target.value)} className={SELECT_CLS}>
                <option value=''>{t('turno.none')}</option>
                {(() => {
                  if (!treatmentSlug)
                    return professionals.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
                  const enabledP = professionals.filter((o) => professionalDoesTreatment(o.value, treatmentSlug))
                  const otherP = professionals.filter((o) => !professionalDoesTreatment(o.value, treatmentSlug))
                  if (!isAdmin) {
                    return professionals
                      .filter((o) => professionalDoesTreatment(o.value, treatmentSlug) || o.value === professionalId)
                      .map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
                  }
                  return (
                    <>
                      <optgroup label={t('turno.enabledGroup')}>
                        {enabledP.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </optgroup>
                      {otherP.length > 0 && (
                        <optgroup label={t('turno.exceptionGroup')}>
                          {otherP.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </optgroup>
                      )}
                    </>
                  )
                })()}
              </select>
            </label>
            <label className='block'>
              <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.sucursal')}</span>
              <select value={sucursal} onChange={(e) => setSucursal(e.target.value)} className={SELECT_CLS}>
                <option value=''>{t('turno.none')}</option>
                {SUCURSALES.map((s) => (
                  <option key={s} value={s}>{sucursalLabel(s)}</option>
                ))}
              </select>
            </label>
            <label className='block'>
              <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.status')}</span>
              <StatusSelect
                value={status}
                onChange={(v) => setStatus(v as TurnoStatus)}
                options={statusOptions}
                labelFor={statusLabelFor}
                colorFor={statusColorFor}
              />
            </label>
          </div>

          {packConfig && patientId && (
            <div className='rounded-md border border-secondary/30 bg-secondary/5 px-3 py-2.5 space-y-2'>
              <div className='flex items-center gap-1.5 text-xs font-semibold text-dark dark:text-white'>
                <Icon icon='solar:box-line-duotone' height={15} width={15} className='text-secondary' />
                {t('turno.pack.title')} · {packConfig.label}
              </div>
              <p className='text-[11px] text-link dark:text-darklink'>{t('turno.pack.pickHint')}</p>
              {activePacks.length > 0 ? (
                <select
                  value={packId ?? ''}
                  onChange={(e) => setPackId(e.target.value || null)}
                  className={SELECT_CLS}>
                  <option value=''>{t('turno.pack.none')}</option>
                  {activePacks.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} · {t('turno.pack.createdOn', { date: new Date(p.createdAt).toLocaleDateString() })}
                      {p.status === 'completed' ? ` · ${t('turno.pack.completed')}` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <p className='text-xs text-link dark:text-darklink'>{t('turno.pack.noneYet')}</p>
              )}
              {packStats && (
                <p className='text-xs text-link dark:text-darklink'>
                  {t('turno.pack.progress', {
                    done: String(packStats.done),
                    total: String(selectedPack?.totalSessions ?? 0),
                    remaining: String(packStats.remaining),
                  })}
                  {packStats.next != null && (
                    <>
                      {' · '}
                      <span className='font-medium text-secondary'>
                        {t('turno.pack.next', {
                          n: String(packStats.next),
                          total: String(selectedPack?.totalSessions ?? 0),
                        })}
                      </span>
                    </>
                  )}
                </p>
              )}
              <div className='flex items-center justify-between gap-2 flex-wrap'>
                <button
                  type='button'
                  onClick={createPack}
                  disabled={creatingPack}
                  className='inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:underline disabled:opacity-50'>
                  <Icon icon='tabler:plus' height={13} width={13} />
                  {activePacks.length > 0 ? t('turno.pack.createAnother') : t('turno.pack.create', { label: packConfig.label })}
                </button>
                {selectedPack && packStats && packStats.done === 0 && (
                  <button
                    type='button'
                    onClick={removeSelectedPack}
                    className='inline-flex items-center gap-1.5 text-xs font-medium text-error hover:underline'>
                    <Icon icon='tabler:trash' height={13} width={13} />
                    {t('turno.pack.deleteLink')}
                  </button>
                )}
              </div>
            </div>
          )}

          {isLaser && (
            <div className='rounded-md border border-primary/25 bg-primary/5 px-3 py-2.5 space-y-2'>
              <div className='flex items-center justify-between gap-2 flex-wrap'>
                <div className='flex items-center gap-1.5 text-xs font-semibold text-dark dark:text-white'>
                  <Icon icon='solar:magic-stick-3-line-duotone' height={15} width={15} className='text-primary' />
                  {t('turno.laser.title')}
                </div>
                <div className='inline-flex rounded-md border border-border dark:border-darkborder overflow-hidden text-xs'>
                  {(['mujer', 'varon'] as LaserSex[]).map((sx) => (
                    <button
                      key={sx}
                      type='button'
                      onClick={() => changeLaserSex(sx)}
                      className={`px-2.5 py-1 font-medium transition-colors ${
                        laserSex === sx ? 'bg-primary text-white' : 'text-link dark:text-darklink hover:bg-lightprimary/40'
                      }`}>
                      {t(sx === 'mujer' ? 'turno.laser.female' : 'turno.laser.male')}
                    </button>
                  ))}
                </div>
              </div>

              <input
                value={zoneQuery}
                onChange={(e) => setZoneQuery(e.target.value)}
                placeholder={t('turno.laser.search')}
                className='w-full px-2.5 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary'
              />

              {laserZones.length > 0 && (
                <div className='flex flex-wrap gap-1.5'>
                  {laserZones.map((k) => {
                    const z = laserConfig[laserSex].zones.find((x) => x.key === k)
                    return (
                      <button
                        key={k}
                        type='button'
                        onClick={() => toggleLaserZone(k)}
                        className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary text-white text-xs'>
                        {z?.label ?? k}
                        <Icon icon='tabler:x' height={12} width={12} />
                      </button>
                    )
                  })}
                </div>
              )}

              <div className='max-h-44 overflow-y-auto cb-hscroll rounded-md border border-border dark:border-darkborder divide-y divide-border/60 dark:divide-darkborder/60'>
                {laserConfig[laserSex].zones
                  .filter((z) => {
                    const q = zoneQuery.trim().toLowerCase()
                    return !q || z.label.toLowerCase().includes(q)
                  })
                  .map((z) => (
                    <label key={z.key} className='flex items-center gap-2 px-2.5 py-1.5 cursor-pointer hover:bg-lightprimary/30'>
                      <input
                        type='checkbox'
                        checked={laserZones.includes(z.key)}
                        onChange={() => toggleLaserZone(z.key)}
                        className='accent-primary'
                      />
                      <span className='text-sm text-dark dark:text-white flex-1'>{z.label}</span>
                      <span className='text-[11px] text-link dark:text-darklink tabular-nums'>
                        {(() => {
                          const p = zonePriceByKey.get(z.key)
                          return p != null ? fmtMoney(p) : t('turno.laser.noPrice')
                        })()}{' '}
                        · {z.sola} min
                      </span>
                    </label>
                  ))}
              </div>

              <p className='text-[11px] text-link dark:text-darklink flex items-center gap-1'>
                <Icon icon='solar:clock-circle-line-duotone' height={13} width={13} className='shrink-0' />
                {laserZones.length === 0
                  ? t('turno.laser.pickHint')
                  : t('turno.laser.computed', {
                      min: String(computeLaserDuration(laserSex, laserZones, laserConfig).minutes),
                    })}
              </p>

              {laserZones.length > 0 && (
                <div className='rounded-md bg-background/70 border border-border dark:border-darkborder px-2.5 py-2 space-y-1.5'>
                  <div className='flex items-center justify-between text-xs'>
                    <span className='text-link dark:text-darklink'>{t('turno.laser.totalList')}</span>
                    <span className='font-semibold text-dark dark:text-white tabular-nums'>{fmtMoney(laserPrice.listTotal)}</span>
                  </div>
                  {laserPrice.efectivoDiscount > 0 && (
                    <div className='flex items-center justify-between text-xs'>
                      <span className='text-link dark:text-darklink'>
                        {t('turno.laser.totalEfectivo', { pct: String(Math.round(laserPrice.efectivoDiscount * 100)) })}
                      </span>
                      <span className='font-semibold text-success tabular-nums'>{fmtMoney(laserPrice.efectivoTotal)}</span>
                    </div>
                  )}
                  {laserPrice.unpriced.length > 0 && (
                    <p className='text-[11px] text-warning flex items-start gap-1'>
                      <Icon icon='solar:danger-triangle-line-duotone' height={12} width={12} className='mt-0.5 shrink-0' />
                      {t('turno.laser.someUnpriced')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {!isLaser && treatmentSlug && (
            <div className='rounded-md border border-border dark:border-darkborder bg-muted/20 px-3 py-2.5 space-y-2'>
              <button
                type='button'
                onClick={() => setBodyZoneOpen((o) => !o)}
                className='w-full flex items-center gap-1.5 text-xs font-semibold text-dark dark:text-white'>
                <Icon icon='solar:map-point-line-duotone' height={15} width={15} className='text-primary shrink-0' />
                {t('turno.bodyZone.title')}
                {!bodyZoneOpen && bodyZones.length > 0 ? (
                  <span className='font-normal text-dark dark:text-white truncate'>: {bodyZones.join(' + ')}</span>
                ) : (
                  <span className='font-normal text-link dark:text-darklink'>· {t('turno.bodyZone.optional')}</span>
                )}
                <Icon
                  icon='tabler:chevron-down'
                  height={14}
                  width={14}
                  className={`ml-auto shrink-0 text-link dark:text-darklink transition-transform ${bodyZoneOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {bodyZoneOpen && (
                <>
                  {bodyZones.length > 0 && (
                    <div className='flex flex-wrap gap-1.5'>
                      {bodyZones.map((z) => (
                        <button
                          key={z}
                          type='button'
                          onClick={() => toggleBodyZone(z)}
                          className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary text-white text-xs'>
                          {z}
                          <Icon icon='tabler:x' height={12} width={12} />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className='flex flex-wrap gap-1.5'>
                    {BODY_ZONE_PRESETS.filter((z) => !bodyZones.includes(z)).map((z) => (
                      <button
                        key={z}
                        type='button'
                        onClick={() => toggleBodyZone(z)}
                        className='inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border dark:border-darkborder text-xs text-link dark:text-darklink hover:bg-lightprimary/40'>
                        <Icon icon='tabler:plus' height={11} width={11} />
                        {z}
                      </button>
                    ))}
                  </div>
                  <div className='flex items-center gap-2'>
                    <input
                      value={bodyZoneInput}
                      onChange={(e) => setBodyZoneInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addBodyZoneFromInput()
                        }
                      }}
                      placeholder={t('turno.bodyZone.addPlaceholder')}
                      className='flex-1 px-2.5 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary'
                    />
                    <button
                      type='button'
                      onClick={addBodyZoneFromInput}
                      className='px-2.5 py-1.5 rounded-md border border-border dark:border-darkborder text-xs text-link dark:text-darklink hover:bg-lightprimary/40'>
                      {t('turno.bodyZone.add')}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {treatmentSlug && (
            <div className='rounded-md border border-border dark:border-darkborder bg-muted/20 px-3 py-2.5 space-y-2'>
              <div className='flex items-center justify-between'>
                <div className='flex items-center gap-1.5 text-xs font-semibold text-dark dark:text-white'>
                  <Icon icon='solar:bill-list-line-duotone' height={15} width={15} className='text-primary' />
                  {t('turno.treatments.title')}
                </div>
                <button
                  type='button'
                  onClick={addExtraTreatment}
                  className='inline-flex items-center gap-1 text-xs text-primary hover:underline'>
                  <Icon icon='tabler:plus' height={13} width={13} />
                  {t('turno.treatments.add')}
                </button>
              </div>

              <div className='hidden sm:grid grid-cols-[1fr_88px_88px_24px] gap-2 text-[10px] uppercase tracking-wide text-link dark:text-darklink'>
                <span>{t('turno.treatments.treatment')}</span>
                <span className='text-right'>{t('turno.treatments.subtotal')}</span>
                <span className='text-right'>{t('turno.treatments.discount')}</span>
                <span />
              </div>

              <div className='grid grid-cols-[1fr_88px_88px_24px] gap-2 items-center'>
                <span className='text-sm text-dark dark:text-white truncate' title={treatments.find((o) => o.value === treatmentSlug)?.label ?? treatmentSlug}>
                  {treatments.find((o) => o.value === treatmentSlug)?.label ?? treatmentSlug}
                  {isLaser && <span className='ml-1 text-[10px] text-link dark:text-darklink'>({t('turno.treatments.byZones')})</span>}
                </span>
                <input
                  type='text'
                  inputMode='decimal'
                  value={primarySubtotal}
                  onChange={(e) => {
                    setPrimarySubtotal(e.target.value)
                    recalcTotal(e.target.value, primaryDiscount, extraTreatments)
                  }}
                  placeholder='0'
                  className='w-full px-2 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-right text-dark dark:text-white focus:outline-none focus:border-primary'
                />
                <input
                  type='text'
                  inputMode='decimal'
                  value={primaryDiscount}
                  onChange={(e) => {
                    setPrimaryDiscount(e.target.value)
                    recalcTotal(primarySubtotal, e.target.value, extraTreatments)
                  }}
                  placeholder='0'
                  className='w-full px-2 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-right text-dark dark:text-white focus:outline-none focus:border-primary'
                />
                <span />
              </div>

              {extraTreatments.map((line, idx) => (
                <div key={idx} className='grid grid-cols-[1fr_88px_88px_24px] gap-2 items-center'>
                  <select
                    value={line.slug}
                    onChange={(e) => changeExtraTreatment(idx, { slug: e.target.value })}
                    className='w-full pl-2 pr-7 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary'>
                    <option value=''>{t('turno.treatments.choose')}</option>
                    {treatments.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                  <input
                    type='text'
                    inputMode='decimal'
                    value={line.subtotal}
                    onChange={(e) => changeExtraTreatment(idx, { subtotal: e.target.value })}
                    placeholder='0'
                    className='w-full px-2 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-right text-dark dark:text-white focus:outline-none focus:border-primary'
                  />
                  <input
                    type='text'
                    inputMode='decimal'
                    value={line.discount}
                    onChange={(e) => changeExtraTreatment(idx, { discount: e.target.value })}
                    placeholder='0'
                    className='w-full px-2 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-right text-dark dark:text-white focus:outline-none focus:border-primary'
                  />
                  <button
                    type='button'
                    onClick={() => removeExtraTreatment(idx)}
                    title={t('turno.treatments.remove')}
                    className='flex items-center justify-center text-link dark:text-darklink hover:text-error'>
                    <Icon icon='tabler:x' height={15} width={15} />
                  </button>
                </div>
              ))}

              <div className='flex items-center justify-between gap-2 pt-1.5 border-t border-border dark:border-darkborder'>
                <span className='text-xs font-semibold text-dark dark:text-white'>{t('turno.treatments.total')}</span>
                <div className='flex items-center gap-2'>
                  <button
                    type='button'
                    onClick={() => recalcTotal(primarySubtotal, primaryDiscount, extraTreatments)}
                    className='px-2 py-1.5 rounded-md border border-border dark:border-darkborder text-[11px] text-link dark:text-darklink hover:bg-lightprimary/40 whitespace-nowrap'>
                    {t('turno.laser.useSuggested')}
                  </button>
                  <input
                    type='text'
                    inputMode='decimal'
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder='0'
                    className='w-32 px-2.5 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-right font-semibold text-dark dark:text-white focus:outline-none focus:border-primary'
                  />
                </div>
              </div>
            </div>
          )}

          <div className='rounded-md border border-border dark:border-darkborder p-3 space-y-2'>
            <div className='flex items-center gap-2'>
              <Icon icon='solar:hand-money-line-duotone' height={16} width={16} className='text-secondary' />
              <span className='text-sm font-medium text-dark dark:text-white'>{t('turno.deposit.title')}</span>
            </div>
            <div className='grid grid-cols-2 gap-2'>
              <label className='block'>
                <span className='text-xs text-link dark:text-darklink'>{t('turno.deposit.amount')}</span>
                <input
                  type='text'
                  inputMode='decimal'
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder='0'
                  className='mt-1 w-full px-2.5 py-2 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary transition-colors'
                />
              </label>
              <DateField
                label={t('turno.deposit.date')}
                value={depositDate}
                onChange={setDepositDate}
              />
            </div>
            <div className='pt-1 border-t border-border dark:border-darkborder space-y-2'>
              <div className='flex items-center gap-2 flex-wrap'>
                <span className='text-xs text-link dark:text-darklink'>{t('turno.deposit.verif.title')}</span>
                <span
                  className='inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium'
                  style={{
                    color: DEPOSIT_STATUS_COLOR[depositStatus],
                    backgroundColor: `${DEPOSIT_STATUS_COLOR[depositStatus]}22`,
                  }}>
                  <span className='h-2 w-2 rounded-full' style={{ backgroundColor: DEPOSIT_STATUS_COLOR[depositStatus] }} />
                  {t(`turno.deposit.status.${depositStatus}`)}
                </span>
              </div>
              {draft.id ? (
                <>
                  <div className='flex items-center gap-2 flex-wrap'>
                    {depositStatus !== 'recibido' && depositStatus !== 'verificado' && (
                      <button
                        type='button'
                        disabled={depositVerifSaving}
                        onClick={() => void applyDepositStatus('recibido')}
                        className='px-2.5 py-1.5 rounded-md border border-border dark:border-darkborder text-[11px] text-dark dark:text-white hover:bg-lightprimary/40 disabled:opacity-50'>
                        {t('turno.deposit.verif.markReceived')}
                      </button>
                    )}
                    {depositStatus !== 'verificado' && (
                      <button
                        type='button'
                        disabled={depositVerifSaving}
                        onClick={() => void applyDepositStatus('verificado')}
                        className='px-2.5 py-1.5 rounded-md bg-success text-white text-[11px] font-medium hover:opacity-90 disabled:opacity-50'>
                        {t('turno.deposit.verif.verify')}
                      </button>
                    )}
                    {depositStatus !== 'rechazado' && (
                      <button
                        type='button'
                        disabled={depositVerifSaving}
                        onClick={() => setShowRejectReason((v) => !v)}
                        className='px-2.5 py-1.5 rounded-md border border-error text-error text-[11px] font-medium hover:bg-error/10 disabled:opacity-50'>
                        {t('turno.deposit.verif.reject')}
                      </button>
                    )}
                  </div>
                  {showRejectReason && (
                    <div className='space-y-1.5'>
                      <textarea
                        value={depositRejectionReason}
                        onChange={(e) => setDepositRejectionReason(e.target.value)}
                        rows={2}
                        placeholder={t('turno.deposit.verif.reasonPlaceholder')}
                        className='w-full px-2.5 py-2 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary'
                      />
                      <button
                        type='button'
                        disabled={depositVerifSaving}
                        onClick={() => void applyDepositStatus('rechazado', depositRejectionReason.trim() || undefined)}
                        className='px-2.5 py-1.5 rounded-md bg-error text-white text-[11px] font-medium hover:opacity-90 disabled:opacity-50'>
                        {t('turno.deposit.verif.confirmReject')}
                      </button>
                    </div>
                  )}
                  {depositStatus === 'rechazado' && depositRejectionReason && !showRejectReason && (
                    <p className='text-[11px] text-error'>
                      {t('turno.deposit.verif.reasonLabel')}: {depositRejectionReason}
                    </p>
                  )}
                  {depositStatus === 'recibido' && (
                    <p className='text-[11px] text-link dark:text-darklink'>{t('turno.deposit.verif.pendingHint')}</p>
                  )}
                  {depositVerifError && <p className='text-[11px] text-error'>{depositVerifError}</p>}
                  {depositVerifSaved && !depositVerifError && (
                    <p className='text-[11px] text-success'>{t('turno.deposit.verif.saved')}</p>
                  )}
                </>
              ) : (
                <p className='text-[11px] text-link dark:text-darklink'>{t('turno.deposit.verif.saveFirst')}</p>
              )}
            </div>
          </div>

          <DateField
            label={t('turno.date')}
            value={startStr}
            defaultMonth={draft.defaultMonth}
            onChange={(v) => {
              setStartStr(v)
              setEndStr(v)
            }}
          />

          {!allDay && (
            <div className='grid grid-cols-2 gap-3'>
              <label className='block'>
                <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.startTime')}</span>
                <TimeField
                  className='mt-1'
                  value={startTime}
                  defaultMinutes={startScrollMin ?? undefined}
                  onChange={(v) => {
                    setStartTime(v)
                    applyAutoDuration(treatmentSlug, firstSession, startStr, v)
                  }}
                />
              </label>
              <label className='block'>
                <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.endTime')}</span>
                <TimeField
                  className='mt-1'
                  value={endTime}
                  defaultMinutes={startScrollMin ?? undefined}
                  onChange={setEndTime}
                />
              </label>
            </div>
          )}

          {!allDay && (
            <div className='space-y-1.5'>
              <label className='flex items-center gap-2 cursor-pointer select-none'>
                <input
                  type='checkbox'
                  checked={firstSession}
                  onChange={(e) => {
                    const c = e.target.checked
                    setFirstSession(c)
                    applyAutoDuration(treatmentSlug, c)
                  }}
                  className='h-4 w-4 rounded border-border dark:border-darkborder accent-primary'
                />
                <span className='text-sm text-dark dark:text-white'>{t('turno.firstSession')}</span>
              </label>
              <p className='text-xs text-link dark:text-darklink'>{t('turno.durationHint')}</p>
            </div>
          )}

          <label className='flex items-center gap-2 cursor-pointer select-none'>
            <input
              type='checkbox'
              checked={charged}
              onChange={(e) => setCharged(e.target.checked)}
              className='h-4 w-4 rounded border-border dark:border-darkborder accent-success'
            />
            <span className='text-sm text-dark dark:text-white'>{t('turno.charged')}</span>
          </label>

          <label className='block'>
            <span className='text-xs font-medium text-dark dark:text-white'>{t('turno.observaciones')}</span>
            <textarea
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              rows={2}
              placeholder={t('turno.observacionesPlaceholder')}
              className='mt-1 w-full rounded-md border border-border dark:border-darkborder bg-background px-3 py-2 text-sm text-dark dark:text-white focus:outline-none focus:border-primary transition-colors resize-y'
            />
          </label>

          {(draft.rescheduleHistory?.length ?? 0) > 0 && (
            <div className='rounded-md border border-border dark:border-darkborder bg-lightprimary/20 px-3 py-2.5 space-y-2'>
              <div className='flex items-center gap-1.5 text-xs font-semibold text-dark dark:text-white'>
                <Icon icon='solar:history-line-duotone' height={15} width={15} className='text-primary' />
                {t('turno.reschedule.historyTitle')}
              </div>
              {(() => {
                const hist = draft.rescheduleHistory!
                const fmt = (iso: string) => {
                  const d = new Date(iso)
                  return `${ymdToDMY(toDateInput(d))} ${toTimeInput(d)}`
                }
                const profLabel = (id: string | null) =>
                  id ? professionals.find((p) => p.value === id)?.label ?? id : t('turno.none')
                const first = hist[0]!
                return (
                  <>
                    <div className='text-xs text-link dark:text-darklink'>
                      <span className='font-medium text-dark dark:text-white'>
                        {t('turno.reschedule.original')}:
                      </span>{' '}
                      {fmt(first.fromStart)} ·{' '}
                      {first.fromSucursal ? sucursalLabel(first.fromSucursal) : t('turno.none')} ·{' '}
                      {profLabel(first.fromProfessionalId)}
                    </div>
                    <ul className='space-y-1'>
                      {hist.map((h, i) => (
                        <li key={i} className='text-xs text-link dark:text-darklink flex flex-col'>
                          <span>
                            <span className='tabular-nums'>{fmt(h.fromStart)}</span> {'→'}{' '}
                            <span className='tabular-nums text-dark dark:text-white'>{fmt(h.toStart)}</span>
                            {h.byName ? ` · ${h.byName}` : ''}
                          </span>
                          {h.reason && <span className='italic'>“{h.reason}”</span>}
                        </li>
                      ))}
                    </ul>
                  </>
                )
              })()}
            </div>
          )}

          {inlineIssues.length > 0 && (
            <div className='space-y-1'>
              {inlineIssues.map((msg, i) => (
                <p key={i} className='flex items-start gap-1.5 text-xs text-warning'>
                  <Icon icon='solar:danger-triangle-line-duotone' height={14} width={14} className='mt-0.5 shrink-0' />
                  {msg}
                </p>
              ))}
            </div>
          )}

          {error && <p className='text-xs text-error'>{t('agendaCal.saveError')}</p>}
          </fieldset>
        </div>

        <div className='px-5 py-3 shrink-0 border-t border-border dark:border-darkborder flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-1'>
            {isEdit && canDelete && (
              <button
                type='button'
                onClick={remove}
                disabled={saving}
                title={t('agendaCal.delete')}
                aria-label={t('agendaCal.delete')}
                className='inline-flex items-center justify-center h-9 w-9 rounded-md text-error hover:bg-lighterror/60 transition-colors disabled:opacity-50'>
                <Icon icon='tabler:trash' height={18} width={18} />
              </button>
            )}
            {isEdit && patientId && (
              <button
                type='button'
                onClick={() =>
                  onCloseSession({
                    patientId,
                    ...(treatmentSlug && { treatmentSlug }),
                    ...(professionalId && { professionalId }),
                    calendarEventId: draft.id!,
                    sessionDate: allDay
                      ? new Date(`${startStr}T12:00:00`).toISOString()
                      : dateTime(startStr, startTime).toISOString(),
                  })
                }
                title={t('turno.closeSession')}
                aria-label={t('turno.closeSession')}
                className='inline-flex items-center justify-center h-9 w-9 rounded-md text-primary hover:bg-lightprimary transition-colors'>
                <Icon icon='solar:clipboard-heart-line-duotone' height={18} width={18} />
              </button>
            )}
          </div>
          <div className='flex flex-wrap items-center justify-end gap-2'>
            {isEdit && canEditFull && !allDay && (
              <button
                type='button'
                onClick={() =>
                  onReschedule?.({
                    id: draft.id!,
                    patientName: patientName ?? '',
                    treatmentSlug,
                    professionalId: professionalId || undefined,
                    sucursal,
                    start: dateTime(startStr, startTime),
                    end: dateTime(startStr, endTime),
                  })
                }
                className='inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md text-sm font-medium text-primary hover:bg-lightprimary transition-colors'>
                <Icon icon='solar:calendar-search-line-duotone' height={16} width={16} />
                {t('reschedule.button')}
              </button>
            )}
            <button
              type='button'
              onClick={onClose}
              className='px-3 py-2 rounded-md border border-border dark:border-darkborder text-sm font-medium text-dark dark:text-white hover:bg-muted/40 transition-colors'>
              {t('agendaCal.cancel')}
            </button>
            <button
              type='button'
              onClick={save}
              disabled={!valid || saving}
              className='px-3 py-2 rounded-md bg-primary text-white text-sm font-medium hover:bg-primaryemphasis disabled:opacity-40 disabled:cursor-not-allowed transition-colors'>
              {saving ? t('agendaCal.saving') : isEdit ? t('agendaCal.save') : t('agendaCal.add')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

const DnDCalendar = withDragAndDrop<CalendarEvent>(Calendar)

type RbcLocalizer = {
  startOf: (d: Date, unit: string) => Date
  endOf: (d: Date, unit: string) => Date
  add: (d: Date, amount: number, unit: string) => Date
  format: (d: Date, fmt: string) => string
}
function weekMonToSat(date: Date, localizer: RbcLocalizer): Date[] {
  const base = localizer.startOf(date, 'day')
  const wd = base.getDay()
  const back = wd === 0 ? -1 : wd - 1
  const monday = localizer.add(base, -back, 'day')
  return [0, 1, 2, 3, 4, 5].map((i) => localizer.add(monday, i, 'day'))
}
function WorkWeekView(props: any) {
  const range = weekMonToSat(props.date, props.localizer as RbcLocalizer)
  return <TimeGrid {...props} range={range} eventOffset={15} />
}
WorkWeekView.range = (date: Date, { localizer }: { localizer: RbcLocalizer }) =>
  weekMonToSat(date, localizer)
WorkWeekView.navigate = (
  date: Date,
  action: string,
  { localizer }: { localizer: RbcLocalizer },
) => {
  if (action === 'PREV') return localizer.add(date, -7, 'day')
  if (action === 'NEXT') return localizer.add(date, 7, 'day')
  return date
}
WorkWeekView.title = (date: Date, { localizer }: { localizer: RbcLocalizer }) => {
  const days = weekMonToSat(date, localizer)
  const start = days[0]
  const end = days[days.length - 1]
  return `${localizer.format(start, 'ddd D MMM')} a ${localizer.format(end, 'ddd D MMM YYYY')}`
}

export function CalendarView() {
  const { t, locale } = useTranslation()
  const { role, name: actorName, userId: actorId } = useCurrentUser()
  const isProfesional = role === 'profesional'
  const [isDarkMode, setIsDarkMode] = useState(false)
  useEffect(() => {
    if (typeof document === 'undefined') return
    const el = document.documentElement
    const update = () => setIsDarkMode(el.classList.contains('dark'))
    update()
    const obs = new MutationObserver(update)
    obs.observe(el, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [view, setView] = useState<View>(() => {
    if (typeof window === 'undefined') return Views.MONTH
    const v = new URLSearchParams(window.location.search).get('view')
    return v === 'week' || v === 'day' || v === 'agenda' || v === 'month' ? (v as View) : Views.MONTH
  })
  const [date, setDate] = useState<Date>(() => {
    if (typeof window === 'undefined') return new Date()
    const d = new URLSearchParams(window.location.search).get('date')
    return d ? new Date(`${d}T00:00:00`) : new Date()
  })
  const [agendaLength, setAgendaLength] = useState(30)
  const preAgendaDateRef = useRef<Date | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [evolucionPrefill, setEvolucionPrefill] = useState<{
    patientId: string
    treatmentSlug?: string
    professionalId?: string
    calendarEventId: string
    sessionDate: string
  } | null>(null)
  const [treatments, setTreatments] = useState<Option[]>([])
  const [professionals, setProfessionals] = useState<Option[]>([])
  const [myUserId, setMyUserId] = useState<string | null>(null)
  const [professionalFilterIds, setProfessionalFilterIds] = useState<string[]>([])
  const [sucursalFilter, setSucursalFilter] = useState('')
  const [columnMode, setColumnMode] = useState<'none' | 'sucursal' | 'professional'>('none')
  const inColumns = columnMode !== 'none'
  const columnsActive = inColumns && view === Views.DAY
  const [scaleMin, setScaleMin] = useState(15)
  const [availRules, setAvailRules] = useState<AvailabilityRule[]>([])
  const [availExclusions, setAvailExclusions] = useState<AvailabilityExclusion[]>([])
  const [lunchConfig, setLunchConfig] = useState<LunchConfig[]>([])
  const [lunchOverrides, setLunchOverrides] = useState<LunchOverride[]>([])
  const [profTreatments, setProfTreatments] = useState<Map<string, ProfessionalTreatments>>(new Map())
  const [laserConfig, setLaserConfig] = useState<LaserDurationConfig>(defaultLaserDurationConfig)
  const [laserPriceConfig, setLaserPriceConfig] = useState<LaserRulesJson>(LASER_DEFAULT)
  const [rescheduleTurno, setRescheduleTurno] = useState<RescheduleTurno | null>(null)
  const [catalogSlugs, setCatalogSlugs] = useState<string[]>([])
  const [treatmentDurations, setTreatmentDurations] = useState<Map<string, number>>(new Map())
  const [treatmentPrices, setTreatmentPrices] = useState<Map<string, number>>(new Map())
  const [treatmentFilterSlugs, setTreatmentFilterSlugs] = useState<string[]>([])
  const [blocks, setBlocks] = useState<AgendaBlock[]>([])
  const [packTotals, setPackTotals] = useState<Map<string, { total: number; label: string }>>(
    new Map(),
  )
  const [treatmentColorMap, setTreatmentColorMap] = useState<Map<string, string>>(new Map())
  const treatmentColorResolved = useCallback(
    (slug: string | null | undefined, name?: string) =>
      (slug && treatmentColorMap.get(slug)) || treatmentColorFor(slug, name).hex,
    [treatmentColorMap],
  )
  const [statusConfigs, setStatusConfigs] = useState<TurnoStatusConfig[]>([])
  const statusColorFor = useCallback(
    (key: string) =>
      statusConfigs.find((c) => c.statusKey === key)?.color ??
      STATUS_COLORS[key as TurnoStatus] ??
      '#8a94a6',
    [statusConfigs],
  )
  const statusLabelFor = useCallback(
    (key: string) => {
      const cfg = statusConfigs.find((c) => c.statusKey === key)
      if (cfg) return cfg.label
      const k = STATUS_LABEL_KEY[key as TurnoStatus]
      return k ? t(k) : key
    },
    [statusConfigs, t],
  )
  const statusOptions = useMemo(() => {
    const list = statusConfigs.length
      ? statusConfigs.filter((c) => c.active).map((c) => ({ key: c.statusKey, label: c.label, color: c.color }))
      : TURNO_STATUSES.map((s) => ({ key: s, label: t(STATUS_LABEL_KEY[s]), color: STATUS_COLORS[s] }))
    return list
  }, [statusConfigs, t])

  moment.locale(locale)
  const localizer = useMemo(() => momentLocalizer(moment), [locale])

  const monthScrollRef = useRef<HTMLDivElement>(null)
  useHorizontalDragScroll(monthScrollRef, { drag: false })

  const calendarFormats = useMemo(() => {
    const sep = locale === 'es' ? ' a ' : ' to '
    type Rng = { start: Date; end: Date }
    type Loc = { format: (d: Date, f: string, c?: string) => string }
    const hm = (d: Date, c: string | undefined, l: Loc) => l.format(d, 'HH:mm', c)
    const dmy = (d: Date, c: string | undefined, l: Loc) => l.format(d, 'DD/MM/YYYY', c)
    return {
      timeGutterFormat: 'HH:mm',
      dayHeaderFormat: locale === 'es' ? 'dddd D [de] MMMM' : 'dddd, MMMM D',
      eventTimeRangeFormat: ({ start, end }: Rng, c: string, l: Loc) =>
        `${hm(start, c, l)}${sep}${hm(end, c, l)}`,
      agendaTimeRangeFormat: ({ start, end }: Rng, c: string, l: Loc) =>
        `${hm(start, c, l)}${sep}${hm(end, c, l)}`,
      agendaHeaderFormat: ({ start, end }: Rng, c: string, l: Loc) =>
        `${dmy(start, c, l)}${sep}${dmy(end, c, l)}`,
      agendaDateFormat: 'ddd DD/MM',
    }
  }, [locale])

  const reload = useCallback(() => {
    void fetchCalendarEvents().then(({ data, error }) => {
      setEvents(data)
      setLoadError(error)
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    reload()
    void getCurrentUserId().then(setMyUserId)
    void autoCancelExpiredReservas().then(({ cancelled }) => {
      if (cancelled <= 0) return
      const isDark =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      Swal.fire({
        title: t('agendaCal.autoCancelled', { count: String(cancelled) }),
        icon: 'info',
        iconColor: '#5d87ff',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3500,
        background: isDark ? '#2a3547' : '#ffffff',
        color: isDark ? '#ffffff' : '#2a3547',
        customClass: { popup: '!rounded-lg', title: '!text-sm' },
      })
      reload()
    })
    void Promise.all([fetchMenuOverrides(), fetchTreatmentPrices(), fetchTreatmentCatalog()]).then(
      ([mo, tp, cat]) => {
        setTreatmentPrices(new Map(tp.data.map((p) => [p.slug, p.listAmount])))
        if (cat.data.length > 0) {
          const active = cat.data.filter((c) => c.active)
          setTreatments(active.map((c) => ({ value: c.slug, label: c.label })))
          setCatalogSlugs(active.map((c) => c.slug))
          setTreatmentDurations(
            new Map(
              cat.data
                .filter((c) => c.durationMin != null && c.durationMin > 0)
                .map((c) => [c.slug, c.durationMin as number]),
            ),
          )
          return
        }
        const byslug = new Map<string, string>()
        for (const m of mo.data) byslug.set(m.slug, m.displayName)
        for (const p of tp.data) if (!byslug.has(p.slug)) byslug.set(p.slug, p.displayName)
        const opts = [...byslug.entries()]
          .map(([value, label]) => ({ value, label }))
          .sort((a, b) => a.label.localeCompare(b.label))
        setTreatments(opts)
        setCatalogSlugs(opts.map((o) => o.value))
      },
    )
    void fetchLunch().then(({ config, overrides }) => {
      setLunchConfig(config)
      setLunchOverrides(overrides)
    })
    void fetchProfessionalTreatments().then(({ data }) => setProfTreatments(data))
    void fetchLaserDurationConfig().then(({ data }) => setLaserConfig(data))
    void fetchLaserPriceConfig().then((cfg) => setLaserPriceConfig(cfg))
    void fetchAvailability().then(({ rules, exclusions }) => {
      setAvailRules(rules)
      setAvailExclusions(exclusions)
    })
    void fetchPackTotals().then(setPackTotals)
    void fetchTurnoStatusConfig().then(({ data }) => setStatusConfigs(data))
    void fetchTreatmentColors().then(setTreatmentColorMap)
    void fetchAppUsers().then(({ data }) =>
      setProfessionals(
        data
          .filter((u) => u.status === 'active')
          .map((u) => ({ value: u.id, label: u.fullName })),
      ),
    )
  }, [reload, t])

  useEffect(() => {
    const POLL_MS = 20_000
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      reload()
    }, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reload])

  const effectiveProfessionalIds = useMemo(
    () => (isProfesional ? [myUserId ?? '__none__'] : professionalFilterIds),
    [isProfesional, myUserId, professionalFilterIds],
  )
  const visibleEvents = useMemo(
    () =>
      events.filter(
        (e) =>
          (effectiveProfessionalIds.length === 0 ||
            (e.professionalId != null && effectiveProfessionalIds.includes(e.professionalId))) &&
          (!sucursalFilter || e.sucursal === sucursalFilter) &&
          (treatmentFilterSlugs.length === 0 ||
            (e.treatmentSlug != null && treatmentFilterSlugs.includes(e.treatmentSlug))),
      ),
    [events, effectiveProfessionalIds, sucursalFilter, treatmentFilterSlugs],
  )

  useEffect(() => {
    let active = true
    void fetchAgendaBlocks().then(({ data }) => {
      if (active) setBlocks(data)
    })
    return () => {
      active = false
    }
  }, [])

  const closureBlocks = useMemo(
    () =>
      blocks.filter(
        (b) =>
          b.professionalId === null &&
          (b.sucursal === null || b.sucursal === sucursalFilter),
      ),
    [blocks, sucursalFilter],
  )
  const isBlockedDay = useCallback(
    (d: Date) => {
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      return closureBlocks.some((b) => b.startDate <= ds && b.endDate >= ds)
    },
    [closureBlocks],
  )
  const isSucursalClosed = useCallback(
    (ds: string, suc: string) =>
      blocks.some(
        (b) =>
          b.professionalId === null &&
          (b.sucursal === null || b.sucursal === suc) &&
          b.startDate <= ds &&
          b.endDate >= ds,
      ),
    [blocks],
  )
  const closureReasonFor = useCallback(
    (ds: string, suc: string) => {
      const b = blocks.find(
        (x) =>
          x.professionalId === null &&
          (x.sucursal === null || x.sucursal === suc) &&
          x.startDate <= ds &&
          x.endDate >= ds,
      )
      return b?.reason ?? ''
    },
    [blocks],
  )

  const sucursalOpen = useCallback(
    (ds: string, sucursal: string) => {
      const slugs = treatmentFilterSlugs.length ? treatmentFilterSlugs : catalogSlugs
      const realProfs = professionals.map((p) => p.value)
      const scoped = professionalFilterIds.length > 0
      const profs: (string | undefined)[] = scoped
        ? professionalFilterIds
        : realProfs.length
          ? realProfs
          : [undefined]
      const hol = (d: string) => isSucursalClosed(d, sucursal)
      let open = false
      let openMin = Number.POSITIVE_INFINITY
      let closeMin = Number.NEGATIVE_INFINITY
      const take = (w: { open: boolean; openMin?: number; closeMin?: number }) => {
        if (!w.open) return
        open = true
        openMin = Math.min(openMin, w.openMin ?? openMin)
        closeMin = Math.max(closeMin, w.closeMin ?? closeMin)
      }
      const exForShade = scoped ? availExclusions : []
      for (const slug of slugs) {
        if (!scoped) take(genericAvailability(ds, sucursal, slug, availRules, hol))
        for (const p of profs) take(availabilityFor(ds, sucursal, slug, availRules, exForShade, p, hol, scoped))
      }
      return open ? { open: true, openMin, closeMin } : { open: false }
    },
    [treatmentFilterSlugs, professionalFilterIds, professionals, catalogSlugs, availRules, availExclusions, isSucursalClosed],
  )

  const shadeWindow = useCallback(
    (d: Date) => (sucursalFilter ? sucursalOpen(toDateInput(d), sucursalFilter) : null),
    [sucursalFilter, sucursalOpen],
  )

  const dialogAvailWindow = useCallback(
    (
      ds: string,
      sucursal: string | undefined,
      slug: string | undefined,
      professionalId: string | undefined,
    ): { openMin: number; closeMin: number } | null => {
      if (!ds) return null
      const slugs = slug ? [slug] : catalogSlugs
      const realProfs = professionals.map((p) => p.value)
      const profs: (string | undefined)[] = professionalId
        ? [professionalId]
        : realProfs.length
          ? realProfs
          : [undefined]
      const sucs = sucursal ? [sucursal] : [...SUCURSALES]
      let open = false
      let openMin = Number.POSITIVE_INFINITY
      let closeMin = Number.NEGATIVE_INFINITY
      const take = (w: { open: boolean; openMin?: number; closeMin?: number }) => {
        if (!w.open) return
        open = true
        openMin = Math.min(openMin, w.openMin ?? openMin)
        closeMin = Math.max(closeMin, w.closeMin ?? closeMin)
      }
      for (const suc of sucs) {
        if (isSucursalClosed(ds, suc)) continue
        const hol = (d: string) => isSucursalClosed(d, suc)
        for (const sl of slugs) {
          take(genericAvailability(ds, suc, sl, availRules, hol))
          for (const p of profs) take(availabilityFor(ds, suc, sl, availRules, [], p, hol))
        }
      }
      return open && openMin < closeMin ? { openMin, closeMin } : null
    },
    [catalogSlugs, professionals, availRules, isSucursalClosed],
  )

  const dayMarkers = useCallback(
    (d: Date): { sucursal: string; color: string }[] => {
      if (sucursalFilter || columnsActive) return []
      const ds = toDateInput(d)
      return SUCURSALES.filter(
        (suc) => sucursalOpen(ds, suc).open && !isSucursalClosed(ds, suc),
      ).map((suc) => ({
        sucursal: suc,
        color: sucursalColor(suc),
      }))
    },
    [sucursalFilter, columnsActive, sucursalOpen, isSucursalClosed],
  )
  const sedeMarkers = useCallback(
    (d: Date): { sucursal: string; color: string }[] => {
      const ds = toDateInput(d)
      return SUCURSALES.filter(
        (suc) =>
          (!sucursalFilter || suc === sucursalFilter) &&
          sucursalOpen(ds, suc).open &&
          !isSucursalClosed(ds, suc),
      ).map((suc) => ({ sucursal: suc, color: sucursalColor(suc) }))
    },
    [sucursalFilter, sucursalOpen, isSucursalClosed],
  )

  const turnosByDaySucursal = useMemo(() => {
    const m = new Map<string, Map<string, CalendarEvent[]>>()
    for (const e of visibleEvents) {
      if (e.status === 'cancelado') continue
      const ds = toDateInput(e.start)
      const suc = e.sucursal || NONE_RESOURCE
      let inner = m.get(ds)
      if (!inner) {
        inner = new Map()
        m.set(ds, inner)
      }
      const arr = inner.get(suc)
      if (arr) arr.push(e)
      else inner.set(suc, [e])
    }
    return m
  }, [visibleEvents])

  const sucursalResources = useMemo(() => {
    const ds = toDateInput(date)
    const relevant = new Set<string>()
    for (const m of sedeMarkers(date)) relevant.add(m.sucursal)
    const dayMap = turnosByDaySucursal.get(ds)
    let hasNone = false
    if (dayMap) {
      for (const suc of dayMap.keys()) {
        if (suc === NONE_RESOURCE) hasNone = true
        else relevant.add(suc)
      }
    }
    const cols = SUCURSALES.filter((s) => relevant.has(s))
    const base = (cols.length ? cols : [...SUCURSALES]).map((s) => ({
      resourceId: s as string,
      resourceTitle: sucursalLabel(s),
    }))
    if (hasNone) base.push({ resourceId: NONE_RESOURCE, resourceTitle: t('agenda.noSucursal') })
    return base
  }, [date, sedeMarkers, turnosByDaySucursal, t])
  type DayCol = {
    resourceId: string
    resourceTitle: string
    sucursal: string
    sucColor: string
  }
  const computeDayColumns = useCallback(
    (day: Date): DayCol[] => {
      const ds = toDateInput(day)
      const dayMap = turnosByDaySucursal.get(ds)
      const sucs = new Set<string>()
      for (const m of sedeMarkers(day)) sucs.add(m.sucursal)
      if (dayMap) for (const s of dayMap.keys()) if (s !== NONE_RESOURCE) sucs.add(s)
      const orderedSucs = SUCURSALES.filter((s) => sucs.has(s))
      const cols: DayCol[] = []
      let hasUnassigned = false
      for (const suc of orderedSucs) {
        const profIds = new Set<string>()
        for (const slug of catalogSlugs) {
          for (const pid of professionalsFor(ds, suc, slug, availRules, (d) => isSucursalClosed(d, suc)))
            profIds.add(pid)
        }
        for (const tt of dayMap?.get(suc) ?? []) {
          if (tt.professionalId && professionals.some((p) => p.value === tt.professionalId))
            profIds.add(tt.professionalId)
          else hasUnassigned = true
        }
        const profList = professionals.filter((p) => profIds.has(p.value))
        if (profList.length === 0) {
          cols.push({
            resourceId: `su:${suc}`,
            resourceTitle: sucursalLabel(suc),
            sucursal: suc,
            sucColor: sucursalColor(suc),
          })
        } else {
          for (const p of profList) {
            cols.push({
              resourceId: `sp:${suc}:${p.value}`,
              resourceTitle: p.label,
              sucursal: suc,
              sucColor: sucursalColor(suc),
            })
          }
        }
      }
      const noneProfIds = new Set<string>()
      let noneUnassigned = false
      for (const tt of dayMap?.get(NONE_RESOURCE) ?? []) {
        if (tt.professionalId && professionals.some((p) => p.value === tt.professionalId))
          noneProfIds.add(tt.professionalId)
        else noneUnassigned = true
      }
      for (const p of professionals.filter((x) => noneProfIds.has(x.value))) {
        cols.push({ resourceId: `sp::${p.value}`, resourceTitle: p.label, sucursal: '', sucColor: '#94a3b8' })
      }
      if (hasUnassigned || noneUnassigned)
        cols.push({
          resourceId: NONE_RESOURCE,
          resourceTitle: t('agenda.noProfessional'),
          sucursal: '',
          sucColor: '#94a3b8',
        })
      return cols.length
        ? cols
        : [{ resourceId: NONE_RESOURCE, resourceTitle: t('turno.none'), sucursal: '', sucColor: '#94a3b8' }]
    },
    [sedeMarkers, turnosByDaySucursal, professionals, catalogSlugs, availRules, isSucursalClosed, t],
  )
  const dayHybridResources = useMemo<DayCol[]>(
    () => computeDayColumns(date),
    [computeDayColumns, date],
  )

  const hybridResourceIdFor = useCallback(
    (e: CalendarEvent, colIds: Set<string>) => {
      const suc = e.sucursal || ''
      if (e.professionalId && colIds.has(`sp:${suc}:${e.professionalId}`)) {
        return `sp:${suc}:${e.professionalId}`
      }
      if (colIds.has(`su:${suc}`)) return `su:${suc}`
      return NONE_RESOURCE
    },
    [],
  )

  const resources = columnMode === 'professional' ? dayHybridResources : sucursalResources
  const calendarEvents = useMemo(() => {
    if (columnMode === 'professional') {
      const colIds = new Set(dayHybridResources.map((r) => r.resourceId))
      return visibleEvents.map((e) => ({ ...e, resourceId: hybridResourceIdFor(e, colIds) }))
    }
    if (columnMode === 'sucursal')
      return visibleEvents.map((e) => ({ ...e, resourceId: e.sucursal || NONE_RESOURCE }))
    return visibleEvents
  }, [columnMode, visibleEvents, dayHybridResources, hybridResourceIdFor])

  const profIdOfResource = (rid: string) =>
    rid.startsWith('sp:') ? rid.slice(rid.indexOf(':', 3) + 1) : undefined
  const lunchFor = useCallback(
    (sucursal: string, professionalId: string | undefined, dateStr: string): LunchWindow | null =>
      resolveLunch(sucursal, professionalId, dateStr, lunchConfig, lunchOverrides),
    [lunchConfig, lunchOverrides],
  )
  const professionalDoesTreatment = useCallback(
    (pid: string, slug: string): boolean => resolveDoesTreatment(profTreatments.get(pid), slug),
    [profTreatments],
  )

  const rescheduleCtx = useMemo<RescheduleCtx>(
    () => ({
      rules: availRules,
      exclusions: availExclusions,
      lunchConfig,
      lunchOverrides,
      profTreatments,
      isSucursalClosed,
      events: events.map((e) => ({
        id: e.id,
        professionalId: e.professionalId,
        sucursal: e.sucursal,
        start: e.start,
        end: e.end,
        status: e.status,
      })),
    }),
    [availRules, availExclusions, lunchConfig, lunchOverrides, profTreatments, isSucursalClosed, events],
  )

  const applyMoveWithUndo = useCallback(
    async (
      turnoId: string,
      next: { start: Date; end: Date; sucursal: string | null; professionalId: string | null },
      forcedBy?: string | null,
      reason?: string | null,
      opts?: { navToDestDay?: boolean },
    ) => {
      const orig = events.find((e) => e.id === turnoId)
      if (!orig) return
      const isDarkNow =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      const base = {
        title: orig.title,
        status: orig.status,
        charged: orig.charged,
        patientId: orig.patientId,
        treatmentSlug: orig.treatmentSlug,
        observaciones: orig.observaciones,
        packId: orig.packId,
        depositAmount: orig.depositAmount,
        depositDate: orig.depositDate,
        depositReceived: orig.depositReceived,
        totalAmount: orig.totalAmount,
        laserSex: orig.laserSex,
        laserZones: orig.laserZones,
        allDay: false,
      }
      const entry: RescheduleEntry = {
        at: new Date().toISOString(),
        by: actorId,
        byName: forcedBy || actorName,
        fromStart: orig.start.toISOString(),
        fromEnd: orig.end.toISOString(),
        fromSucursal: orig.sucursal,
        fromProfessionalId: orig.professionalId,
        toStart: next.start.toISOString(),
        reason: reason?.trim() ? reason.trim() : null,
      }
      const err = await updateCalendarEvent(turnoId, {
        ...base,
        start: next.start,
        end: next.end,
        sucursal: next.sucursal,
        professionalId: next.professionalId,
        rescheduleReason: entry.reason ?? orig.rescheduleReason,
        rescheduleHistory: [...orig.rescheduleHistory, entry],
      })
      if (err) {
        void Swal.fire({ icon: 'error', title: t('reschedule.error'), text: err, width: '360px' })
        return
      }
      const parts = [`${t('turnoAudit.rescheduledTo')} ${ymdToDMY(toDateInput(next.start))} ${toTimeInput(next.start)}`]
      if (next.sucursal !== orig.sucursal)
        parts.push(`${t('turnoAudit.sucursal')}: ${next.sucursal ? sucursalLabel(next.sucursal) : t('turno.none')}`)
      if (next.professionalId !== orig.professionalId)
        parts.push(
          `${t('turnoAudit.professional')}: ${
            next.professionalId
              ? professionals.find((p) => p.value === next.professionalId)?.label || next.professionalId
              : t('turno.none')
          }`,
        )
      if (forcedBy) parts.push(t('turnoAudit.forcedNote'))
      void logTurnoAudit({
        calendarEventId: turnoId,
        patientId: orig.patientId,
        action: 'rescheduled',
        detail: parts.join(' · '),
        changedBy: actorId,
        changedByName: forcedBy || actorName,
      })
      reload()
      if (opts?.navToDestDay) {
        setDate(new Date(next.start))
        setView(Views.DAY)
        setColumnMode('professional')
        setFlashEventId(turnoId)
      }
      const res = await Swal.fire({
        toast: true,
        position: 'bottom-end',
        icon: 'success',
        title: t('reschedule.done'),
        showConfirmButton: true,
        confirmButtonText: t('reschedule.undo'),
        confirmButtonColor: '#5d87ff',
        timer: 6000,
        timerProgressBar: true,
        background: isDarkNow ? '#2a3547' : '#ffffff',
        color: isDarkNow ? '#ffffff' : '#2a3547',
      })
      if (res.isConfirmed) {
        await updateCalendarEvent(turnoId, {
          ...base,
          start: orig.start,
          end: orig.end,
          sucursal: orig.sucursal,
          professionalId: orig.professionalId,
          rescheduleReason: orig.rescheduleReason,
          rescheduleHistory: orig.rescheduleHistory,
        })
        reload()
      }
    },
    [events, reload, actorId, actorName, sucursalLabel, professionals, t],
  )

  const confirmReschedule = useCallback(
    async (next: { dateStr: string; startTime: string; endTime: string; sucursal: string; reason?: string }) => {
      const turno = rescheduleTurno
      setRescheduleTurno(null)
      if (!turno) return
      const orig = events.find((e) => e.id === turno.id)
      await applyMoveWithUndo(
        turno.id,
        {
          start: dateTime(next.dateStr, next.startTime),
          end: dateTime(next.dateStr, next.endTime),
          sucursal: next.sucursal,
          professionalId: orig?.professionalId ?? null,
        },
        null,
        next.reason,
      )
      setDate(new Date(`${next.dateStr}T00:00:00`))
    },
    [rescheduleTurno, events, applyMoveWithUndo],
  )

  const attemptMove = useCallback(
    async (
      turnoId: string,
      target: {
        dateStr?: string
        startMin?: number
        sucursal?: string | null
        professionalId?: string | null
      },
    ) => {
      if (isProfesional) return
      const orig = events.find((e) => e.id === turnoId)
      if (!orig) return
      const isAdmin = role === 'admin'
      const isDarkNow =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      const durationMin = Math.max(5, Math.round((orig.end.getTime() - orig.start.getTime()) / 60000))
      const dateStr = target.dateStr ?? toDateInput(orig.start)
      const startMin =
        target.startMin ?? orig.start.getHours() * 60 + orig.start.getMinutes()
      const sucursal = target.sucursal !== undefined ? target.sucursal : orig.sucursal
      const professionalId = target.professionalId !== undefined ? target.professionalId : orig.professionalId
      const sameSlot =
        dateStr === toDateInput(orig.start) &&
        startMin === orig.start.getHours() * 60 + orig.start.getMinutes() &&
        (sucursal ?? '') === (orig.sucursal ?? '') &&
        (professionalId ?? '') === (orig.professionalId ?? '')
      if (sameSlot) return
      const start = dateTime(dateStr, minToHHMM(startMin))
      const end = new Date(start.getTime() + durationMin * 60000)
      const check = validateMove(
        {
          dateStr,
          startMin,
          durationMin,
          sucursal: sucursal ?? '',
          professionalId: professionalId ?? undefined,
          treatmentSlug: orig.treatmentSlug ?? '',
          excludeId: turnoId,
        },
        rescheduleCtx,
        (ev) => events.find((x) => x.id === ev.id)?.patientName ?? t('turno.none'),
      )
      const commonSwal = {
        background: isDarkNow ? '#2a3547' : '#ffffff',
        color: isDarkNow ? '#ffffff' : '#2a3547',
        width: '400px',
        customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
      }
      const profLabel = professionalId
        ? professionals.find((p) => p.value === professionalId)?.label || ''
        : ''
      const sucLabel = sucursal ? sucursalLabel(sucursal) : t('turno.none')
      const summaryHtml =
        `<div style="text-align:left">` +
        `<div>${t('reschedule.from')}: ${ymdToDMY(toDateInput(orig.start))} · ${toTimeInput(orig.start)} · ${
          orig.professionalId
            ? professionals.find((p) => p.value === orig.professionalId)?.label || orig.professionalId
            : t('turno.none')
        } · ${orig.sucursal ? sucursalLabel(orig.sucursal) : t('turno.none')}</div>` +
        `<div style="font-weight:600;margin-top:.25em">${t('reschedule.toLabel')}: ${ymdToDMY(dateStr)} · ${minToHHMM(
          startMin,
        )} · ${profLabel || t('turno.none')} · ${sucLabel}</div></div>`

      if (check.ok) {
        const res = await Swal.fire({
          ...commonSwal,
          icon: 'question',
          iconColor: '#5d87ff',
          title: t('reschedule.confirmMoveTitle'),
          html: summaryHtml,
          showCancelButton: true,
          confirmButtonText: t('reschedule.confirm'),
          cancelButtonText: t('reschedule.cancel'),
          confirmButtonColor: '#5d87ff',
          cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
        })
        if (!res.isConfirmed) return
        await applyMoveWithUndo(turnoId, { start, end, sucursal, professionalId }, undefined, undefined, {
          navToDestDay: view === Views.MONTH,
        })
        return
      }

      const issues: string[] = []
      if (!check.performsTreatment) {
        const treatmentLabel = orig.treatmentSlug
          ? treatments.find((x) => x.value === orig.treatmentSlug)?.label || orig.treatmentSlug
          : ''
        issues.push(t('turno.incompatTreatment', { name: profLabel, treatment: treatmentLabel }))
      }
      if (!check.hasAvailability)
        issues.push(
          profLabel
            ? t('turno.noAvailWho', { name: profLabel, sucursal: sucLabel })
            : t('turno.noAvailBranch', { sucursal: sucLabel }),
        )
      else if (check.outsideHours)
        issues.push(
          check.window
            ? t('reschedule.outsideHours', {
                range: `${minToHHMM(check.window.openMin)} a ${minToHHMM(check.window.closeMin)}`,
              })
            : t('reschedule.incompatDuration'),
        )
      else if (!check.fitsWindow) issues.push(t('reschedule.incompatDuration'))
      if (check.lunchConflict) issues.push(t('reschedule.incompatLunch'))
      if (check.overlap)
        issues.push(t('reschedule.incompatOverlap', { name: check.overlap.name, range: check.overlap.range }))
      const listHtml = `<ul style="text-align:left;margin:0 0 .6em;padding-left:1.15em">${issues
        .map((i) => `<li style="margin:.15em 0">${i}</li>`)
        .join('')}</ul>`
      const capabilityIssue = !check.performsTreatment

      if (isAdmin) {
        const res = await Swal.fire({
          ...commonSwal,
          icon: 'warning',
          iconColor: '#ffae1f',
          title: t('turno.incompatTitle'),
          html: `${listHtml}<div>${t('turno.noAvailAdminTail')}</div>`,
          showConfirmButton: true,
          showDenyButton: true,
          showCancelButton: true,
          confirmButtonText: t('turno.noAvailAuthorize'),
          denyButtonText: t('turno.noAvailEditDispo'),
          cancelButtonText: t('reschedule.cancel'),
          confirmButtonColor: '#5d87ff',
          denyButtonColor: '#13deb9',
          cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
        })
        if (res.isDenied) {
          if (typeof window !== 'undefined') {
            const qs = new URLSearchParams({ tab: capabilityIssue ? 'profesionales' : 'disponibilidad' })
            if (professionalId) qs.set('prof', professionalId)
            if (!capabilityIssue) {
              if (sucursal) qs.set('suc', sucursal)
              qs.set('date', dateStr)
            }
            window.location.href = `/auto-gestion?${qs.toString()}`
          }
          return
        }
        if (!res.isConfirmed) return
        await applyMoveWithUndo(turnoId, { start, end, sucursal, professionalId }, actorName, undefined, {
          navToDestDay: view === Views.MONTH,
        })
      } else {
        await Swal.fire({
          ...commonSwal,
          icon: 'error',
          title: t('turno.incompatTitle'),
          html: `${listHtml}<div>${t('turno.noAvailStaffTail')}</div>`,
          confirmButtonText: t('turno.closedBlockedOk'),
          confirmButtonColor: '#5d87ff',
        })
      }
    },
    [
      events,
      role,
      isProfesional,
      rescheduleCtx,
      applyMoveWithUndo,
      professionals,
      treatments,
      sucursalLabel,
      actorName,
      view,
      t,
    ],
  )
  const reloadLunch = useCallback(() => {
    void fetchLunch().then(({ config, overrides }) => {
      setLunchConfig(config)
      setLunchOverrides(overrides)
    })
  }, [])
  const openLunchEditor = useCallback(
    async (col: DayCol) => {
      const isDark =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      const commonSwal = {
        background: isDark ? '#2a3547' : '#ffffff',
        color: isDark ? '#ffffff' : '#2a3547',
        width: '360px',
        customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
      }
      if (role !== 'admin') {
        await Swal.fire({ ...commonSwal, icon: 'info', title: t('turno.lunchTitle'), text: t('turno.lunchAdminOnly'), confirmButtonText: t('turno.closedBlockedOk'), confirmButtonColor: '#5d87ff' })
        return
      }
      const ds = toDateInput(date)
      const profId = profIdOfResource(col.resourceId)
      const cur = lunchFor(col.sucursal, profId, ds)
      const mm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
      const startCur = cur ? mm(cur.startMin) : '13:00'
      const endCur = cur ? mm(cur.endMin) : '14:00'
      const opts = (selected: string) => {
        let out = ''
        for (let m = 6 * 60; m <= 22 * 60; m += 15) {
          const v = mm(m)
          out += `<option value="${v}"${v === selected ? ' selected' : ''}>${v}</option>`
        }
        return out
      }
      const selCls =
        'rounded-md border border-[#e5eaef] dark:border-[#333f55] bg-transparent px-2 py-1.5 text-sm'
      const res = await Swal.fire({
        ...commonSwal,
        title: t('turno.lunchTitle'),
        html: `<div style="display:flex;gap:12px;justify-content:center;align-items:end">
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12px">${t('autoGestion.lunch.from')}<select id="cb-lunch-start" class="${selCls}">${opts(startCur)}</select></label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12px">${t('autoGestion.lunch.to')}<select id="cb-lunch-end" class="${selCls}">${opts(endCur)}</select></label>
          </div>`,
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: t('turno.lunchSave'),
        denyButtonText: t('turno.lunchRemoveDay'),
        cancelButtonText: t('agendaCal.cancel'),
        confirmButtonColor: '#5d87ff',
        denyButtonColor: '#fa896b',
        cancelButtonColor: isDark ? '#3f4a5d' : '#e5e7eb',
        preConfirm: () => {
          const toMin = (v: string) => {
            const [h, m] = v.split(':').map(Number)
            return h * 60 + m
          }
          const sEl = document.getElementById('cb-lunch-start') as HTMLSelectElement | null
          const eEl = document.getElementById('cb-lunch-end') as HTMLSelectElement | null
          const sMin = toMin(sEl?.value ?? startCur)
          const eMin = toMin(eEl?.value ?? endCur)
          if (eMin <= sMin) {
            Swal.showValidationMessage(t('autoGestion.lunch.badRange'))
            return false
          }
          return { sMin, eMin }
        },
      })
      if (res.isConfirmed && res.value) {
        await saveLunchOverride({
          sucursal: col.sucursal,
          professionalId: profId ?? null,
          day: ds,
          removed: false,
          startMin: res.value.sMin,
          endMin: res.value.eMin,
        })
        reloadLunch()
      } else if (res.isDenied) {
        await saveLunchOverride({
          sucursal: col.sucursal,
          professionalId: profId ?? null,
          day: ds,
          removed: true,
          startMin: null,
          endMin: null,
        })
        reloadLunch()
      }
    },
    [date, role, lunchFor, reloadLunch, t],
  )

  const dayColIdSet = useMemo(
    () => new Set(dayHybridResources.map((r) => r.resourceId)),
    [dayHybridResources],
  )
  const dayResourceIdFor = useCallback(
    (e: CalendarEvent) => hybridResourceIdFor(e, dayColIdSet),
    [hybridResourceIdFor, dayColIdSet],
  )
  const dayTurnos = useMemo(
    () =>
      visibleEvents.filter(
        (e) => !e.allDay && e.status !== 'cancelado' && toDateInput(e.start) === toDateInput(date),
      ),
    [visibleEvents, date],
  )
  const dayAvailWindow = useMemo(() => {
    const ds = toDateInput(date)
    let openMin = Number.POSITIVE_INFINITY
    let closeMin = Number.NEGATIVE_INFINITY
    for (const suc of SUCURSALES) {
      const w = sucursalOpen(ds, suc)
      if (w.open && w.openMin != null && w.closeMin != null) {
        openMin = Math.min(openMin, w.openMin)
        closeMin = Math.max(closeMin, w.closeMin)
      }
    }
    return openMin < closeMin ? { openMin, closeMin } : null
  }, [date, sucursalOpen])
  const dayAllDayTurnos = useMemo(
    () =>
      visibleEvents.filter(
        (e) => e.allDay && e.status !== 'cancelado' && toDateInput(e.start) === toDateInput(date),
      ),
    [visibleEvents, date],
  )

  const weekDays = useMemo(() => {
    const base = new Date(date)
    base.setHours(0, 0, 0, 0)
    const wd = base.getDay()
    const back = wd === 0 ? -1 : wd - 1
    const monday = new Date(base)
    monday.setDate(base.getDate() - back)
    return [0, 1, 2, 3, 4, 5].map((i) => {
      const d = new Date(monday)
      d.setDate(monday.getDate() + i)
      return d
    })
  }, [date])
  const weekTurnos = useMemo(() => {
    const startMs = weekDays[0].getTime()
    const end = new Date(weekDays[weekDays.length - 1])
    end.setHours(23, 59, 59, 999)
    const endMs = end.getTime()
    return visibleEvents.filter(
      (e) =>
        !e.allDay &&
        e.status !== 'cancelado' &&
        e.start.getTime() >= startMs &&
        e.start.getTime() <= endMs,
    )
  }, [visibleEvents, weekDays])

  const expiredCount = useMemo(
    () => visibleEvents.filter((e) => isExpiredReserva(e)).length,
    [visibleEvents],
  )


  const treatmentName = useCallback(
    (slug?: string | null) => {
      if (!slug) return ''
      return treatments.find((o) => o.value === slug)?.label ?? slug
    },
    [treatments],
  )
  const professionalName = useCallback(
    (id?: string | null) => {
      if (!id) return ''
      return professionals.find((o) => o.value === id)?.label ?? ''
    },
    [professionals],
  )

  const treatmentLegend = useMemo(() => {
    const seen = new Map<string, { label: string; color: string }>()
    for (const e of visibleEvents) {
      if (!e.treatmentSlug || seen.has(e.treatmentSlug)) continue
      const label = treatmentName(e.treatmentSlug)
      seen.set(e.treatmentSlug, {
        label,
        color: treatmentColorResolved(e.treatmentSlug, label),
      })
    }
    return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label))
  }, [visibleEvents, treatmentName, treatmentColorResolved])

  const statusLegend = useMemo(() => {
    const seen = new Map<string, { label: string; color: string }>()
    for (const e of visibleEvents) {
      if (e.status === 'cancelado' || seen.has(e.status)) continue
      seen.set(e.status, { label: statusLabelFor(e.status), color: statusColorFor(e.status) })
    }
    return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label))
  }, [visibleEvents, statusLabelFor, statusColorFor])

  const dayMarkersRef = useRef(dayMarkers)
  dayMarkersRef.current = dayMarkers
  const sedeMarkersRef = useRef(sedeMarkers)
  sedeMarkersRef.current = sedeMarkers
  const treatmentNameRef = useRef(treatmentName)
  treatmentNameRef.current = treatmentName
  const professionalNameRef = useRef(professionalName)
  professionalNameRef.current = professionalName
  const statusColorRef = useRef(statusColorFor)
  statusColorRef.current = statusColorFor
  const statusLabelRef = useRef(statusLabelFor)
  statusLabelRef.current = statusLabelFor
  const treatmentColorRef = useRef(treatmentColorResolved)
  treatmentColorRef.current = treatmentColorResolved
  const turnosByDaySucursalRef = useRef(turnosByDaySucursal)
  turnosByDaySucursalRef.current = turnosByDaySucursal
  const [dayPanelDate, setDayPanelDate] = useState<string | null>(null)
  const openDayPanelRef = useRef((ds: string) => setDayPanelDate(ds))
  const attemptMoveRef = useRef(attemptMove)
  attemptMoveRef.current = attemptMove
  const openTurnoRef = useRef<(e: CalendarEvent) => void>(() => {})
  const openDayFromMonthRef = useRef<(d: Date) => void>(() => {})

  const packSessionLabels = useMemo(() => {
    const byPack = new Map<string, CalendarEvent[]>()
    for (const e of events) {
      if (!e.packId || e.status === 'cancelado') continue
      const arr = byPack.get(e.packId) ?? []
      arr.push(e)
      byPack.set(e.packId, arr)
    }
    const labels = new Map<string, string>()
    for (const [pid, arr] of byPack) {
      arr.sort((a, b) => a.start.getTime() - b.start.getTime())
      const total = packTotals.get(pid)?.total ?? arr.length
      arr.forEach((e, i) => labels.set(e.id, `${i + 1}/${total}`))
    }
    return labels
  }, [events, packTotals])
  const packSessionLabelsRef = useRef(packSessionLabels)
  packSessionLabelsRef.current = packSessionLabels

  const laserZonesLabel = useCallback(
    (e: CalendarEvent): string => {
      if (e.laserSex && e.laserZones && e.laserZones.length > 0) {
        const zmap = new Map(laserConfig[e.laserSex].zones.map((z) => [z.key, z.label]))
        return e.laserZones.map((k) => zmap.get(k) ?? k).join(' + ')
      }
      if (e.bodyZones && e.bodyZones.length > 0) return e.bodyZones.join(' + ')
      return ''
    },
    [laserConfig],
  )
  const packLabelFor = useCallback(
    (e: CalendarEvent): string => (e.packId ? packTotals.get(e.packId)?.label ?? '' : ''),
    [packTotals],
  )
  const laserZonesLabelRef = useRef(laserZonesLabel)
  laserZonesLabelRef.current = laserZonesLabel
  const packLabelForRef = useRef(packLabelFor)
  packLabelForRef.current = packLabelFor
  const monthTipRef = useRef<CursorTooltipHandle>(null)

  const dayHeader = useCallback(
    ({ date, label }: { date: Date; label: string }) => {
      const markers = dayMarkersRef.current(date)
      return (
        <div className='flex flex-col items-center gap-0.5 py-0.5'>
          <span>{label}</span>
          {markers.length > 0 && (
            <span className='flex gap-1'>
              {markers.map((m) => (
                <span
                  key={m.sucursal}
                  title={sucursalLabel(m.sucursal)}
                  className='h-2 w-2 rounded-full'
                  style={{ backgroundColor: m.color }}
                />
              ))}
            </span>
          )}
        </div>
      )
    },
    [],
  )

  const weekHeaderComp = useCallback(
    ({ date: d, label }: { date: Date; label: string }) => {
      const markers = sedeMarkersRef.current(d)
      const ds = toDateInput(d)
      const dayMap = turnosByDaySucursalRef.current.get(ds)
      const profs = new Set<string>()
      if (dayMap)
        for (const arr of dayMap.values())
          for (const tt of arr) if (tt.professionalId) profs.add(tt.professionalId)
      return (
        <div className='cb-week-header'>
          <span className='cb-week-date'>{label}</span>
          {markers.length > 0 && (
            <span className='cb-week-meta'>
              <span className='cb-week-sucnames'>
                {markers.map((m) => sucursalLabel(m.sucursal)).join(' + ')}
                {profs.size > 0 ? ` · ${profs.size} prof.` : ''}
              </span>
              <span className='cb-week-dots'>
                {markers.map((m) => (
                  <span
                    key={m.sucursal}
                    title={sucursalLabel(m.sucursal)}
                    className='cb-week-dot'
                    style={{ backgroundColor: m.color }}
                  />
                ))}
              </span>
            </span>
          )}
        </div>
      )
    },
    [],
  )

  const resourceHeaderComp = useCallback(
    ({ label, resource }: { label: string; resource?: DayCol }) => {
      const sucOnly = resource?.resourceId?.startsWith('su:')
      return (
        <div className='cb-res-header'>
          {resource?.sucursal && (
            <span className='cb-res-suc' style={{ color: resource.sucColor }}>
              {sucursalLabel(resource.sucursal)}
            </span>
          )}
          {!sucOnly && <span className='cb-res-prof'>{label}</span>}
        </div>
      )
    },
    [],
  )

  const dayPropGetter = useCallback(
    (d: Date) => {
      if (isBlockedDay(d)) return { className: 'rbc-closed-day' }
      const w = shadeWindow(d)
      return w && !w.open ? { className: 'rbc-closed-day' } : {}
    },
    [isBlockedDay, shadeWindow],
  )

  const slotPropGetter = useCallback(
    (d: Date) => {
      if (isBlockedDay(d)) return { className: 'rbc-closed-slot' }
      const w = shadeWindow(d)
      if (!w) return {}
      if (!w.open) return { className: 'rbc-closed-slot' }
      const mins = d.getHours() * 60 + d.getMinutes()
      const before = w.openMin != null && mins < w.openMin
      const after = w.closeMin != null && mins >= w.closeMin
      if (before || after) return { className: 'rbc-closed-slot' }
      return sucursalFilter
        ? { style: { backgroundColor: hexToRgba(sucursalColor(sucursalFilter), 0.1) } }
        : {}
    },
    [isBlockedDay, shadeWindow, sucursalFilter],
  )

  const openAdd = useCallback(
    (
      start?: Date,
      end?: Date,
      allDay = false,
      sucursalDefault?: string,
      professionalDefault?: string,
    ) => {
      if (isProfesional) return
      const fromSlot = !!start
      const dayContext = !fromSlot && view === Views.DAY
      const startStr = start ? toDateInput(start) : dayContext ? toDateInput(date) : ''
      const endBase = end ?? start
      const endStr = endBase ? toDateInput(endBase) : startStr
      setDraft({
        id: null,
        patientId: null,
        patientName: null,
        treatmentSlug: '',
        professionalId: isProfesional ? myUserId ?? '' : professionalDefault ?? '',
        sucursal: sucursalDefault ?? '',
        status: 'pendiente',
        charged: false,
        allDay,
        startStr,
        endStr,
        startTime: start ? toTimeInput(start) : '',
        endTime: end ? toTimeInput(end) : '',
        observaciones: '',
        packId: null,
        depositAmount: '',
        depositDate: '',
        depositReceived: false,
        totalAmount: '',
        laserSex: null,
        laserZones: [],
        defaultMonth: toDateInput(date),
      })
    },
    [isProfesional, myUserId, view, date],
  )

  const openDayFromMonth = useCallback(
    async (d: Date) => {
      const ds = toDateInput(d)
      const fullyClosed = SUCURSALES.every((s) => isSucursalClosed(ds, s))
      if (fullyClosed) {
        const reason = closureReasonFor(ds, SUCURSALES[0] ?? '')
        const isDarkNow =
          typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
        const res = await Swal.fire({
          icon: 'warning',
          iconColor: '#fa896b',
          title: t('turno.closedDayTitle'),
          text: `${t('turno.closedDayBody')}${reason ? ` ${t('turno.closedReason', { reason })}` : ''}`,
          showCancelButton: true,
          confirmButtonText: t('turno.closedDayView'),
          cancelButtonText: t('agendaCal.cancel'),
          confirmButtonColor: '#5d87ff',
          cancelButtonColor: isDarkNow ? '#3f4a5d' : '#e5e7eb',
          background: isDarkNow ? '#2a3547' : '#ffffff',
          color: isDarkNow ? '#ffffff' : '#2a3547',
          width: '380px',
          customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
        })
        if (!res.isConfirmed) return
      }
      setDate(d)
      setColumnMode('professional')
      setView(Views.DAY)
    },
    [isSucursalClosed, closureReasonFor, t],
  )

  const handleView = useCallback(
    (next: View) => {
      if (next === Views.AGENDA && view !== Views.AGENDA) {
        preAgendaDateRef.current = date
        if (view === Views.MONTH) {
          const first = new Date(date.getFullYear(), date.getMonth(), 1)
          const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
          setDate(first)
          setAgendaLength(daysInMonth)
        } else if (view === Views.WEEK) {
          const base = new Date(date)
          base.setHours(0, 0, 0, 0)
          const wd = base.getDay()
          const back = wd === 0 ? -1 : wd - 1
          const monday = new Date(base)
          monday.setDate(base.getDate() - back)
          setDate(monday)
          setAgendaLength(30)
        } else {
          setAgendaLength(30)
        }
      } else if (view === Views.AGENDA && next !== Views.AGENDA && preAgendaDateRef.current) {
        setDate(preAgendaDateRef.current)
      }
      setView(next)
    },
    [view, date],
  )

  const onSelectSlot = useCallback(
    (slot: SlotInfo) => {
      const rid = (slot as { resourceId?: unknown }).resourceId
      const picked = rid != null && rid !== NONE_RESOURCE ? String(rid) : undefined
      let sucursalDefault: string | undefined
      let professionalDefault: string | undefined
      if (columnMode === 'sucursal') {
        sucursalDefault = picked
      } else if (columnMode === 'professional' && picked) {
        if (picked.startsWith('sp:')) {
          const idx = picked.indexOf(':', 3)
          sucursalDefault = picked.slice(3, idx)
          professionalDefault = picked.slice(idx + 1)
        } else if (picked.startsWith('su:')) {
          sucursalDefault = picked.slice(3)
        }
      }
      if (view === Views.MONTH) {
        openDayFromMonth(slot.start)
        return
      }
      openAdd(slot.start, slot.end, false, sucursalDefault, professionalDefault)
    },
    [openAdd, view, columnMode, openDayFromMonth],
  )

  const persistMove = useCallback(
    async (
      event: CalendarEvent,
      start: Date,
      end: Date,
      allDay: boolean,
      newSucursal?: string | null,
      newProfessional?: string | null,
    ) => {
      let s: Date
      let e: Date
      if (allDay) {
        const startStr = toDateInput(start)
        let endStr = toDateInput(new Date(end.getTime() - 1))
        if (endStr < startStr) endStr = startStr
        s = startOfDay(startStr)
        e = endOfDay(endStr)
      } else {
        s = start
        e = new Date(s.getFullYear(), s.getMonth(), s.getDate(), end.getHours(), end.getMinutes(), end.getSeconds())
        if (e.getTime() <= s.getTime()) {
          const durMs = Math.max(30 * 60_000, event.end.getTime() - event.start.getTime())
          e = new Date(s.getTime() + durMs)
        }
      }
      const sucursal = newSucursal !== undefined ? newSucursal : event.sucursal
      const professionalId =
        newProfessional !== undefined ? newProfessional : event.professionalId
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === event.id ? { ...ev, start: s, end: e, allDay, sucursal, professionalId } : ev,
        ),
      )
      await updateCalendarEvent(event.id, {
        title: event.title,
        start: s,
        end: e,
        allDay,
        status: event.status,
        charged: event.charged,
        patientId: event.patientId,
        professionalId,
        sucursal,
        treatmentSlug: event.treatmentSlug,
        observaciones: event.observaciones,
        packId: event.packId,
        depositAmount: event.depositAmount,
        depositDate: event.depositDate,
        depositReceived: event.depositReceived,
        totalAmount: event.totalAmount,
        laserSex: event.laserSex,
        laserZones: event.laserZones,
      })
      const changes = [`${t('turnoAudit.rescheduledTo')} ${ymdToDMY(toDateInput(s))}${allDay ? '' : ' ' + toTimeInput(s)}`]
      if (newSucursal !== undefined && newSucursal !== event.sucursal)
        changes.push(`${t('turnoAudit.sucursal')}: ${sucursal ? sucursalLabel(sucursal) : t('turno.none')}`)
      if (newProfessional !== undefined && newProfessional !== event.professionalId)
        changes.push(`${t('turnoAudit.professional')}: ${professionalName(professionalId)}`)
      void logTurnoAudit({
        calendarEventId: event.id,
        patientId: event.patientId,
        action: 'rescheduled',
        detail: changes.join(' · '),
        changedBy: actorId,
        changedByName: actorName,
      })
      reload()
    },
    [reload, t, professionalName, actorId, actorName],
  )

  const onEventDrop = useCallback<
    NonNullable<withDragAndDropProps<CalendarEvent>['onEventDrop']>
  >(
    async ({ event, start, end, isAllDay, resourceId }) => {
      const s = new Date(start)
      const e = new Date(end)
      const rid =
        resourceId != null ? (resourceId === NONE_RESOURCE ? null : String(resourceId)) : undefined

      if (columnsActive && columnMode === 'sucursal') {
        void persistMove(event, s, e, !!isAllDay, rid)
        return
      }
      if (columnsActive && columnMode === 'professional') {
        let newSuc: string | null | undefined
        let newProf: string | null | undefined
        if (rid == null) {
          newProf = null
        } else if (rid.startsWith('sp:')) {
          const idx = rid.indexOf(':', 3)
          newSuc = rid.slice(3, idx)
          newProf = rid.slice(idx + 1)
        } else if (rid.startsWith('su:')) {
          newSuc = rid.slice(3)
          newProf = null
        }
        void persistMove(event, s, e, !!isAllDay, newSuc, newProf)
        return
      }

      const slug = event.treatmentSlug
      if (slug && !isAllDay && availRules.length > 0) {
        const ds = toDateInput(s)
        const prof = event.professionalId ?? undefined
        const openSucs: string[] = SUCURSALES.filter(
          (suc) => availabilityFor(ds, suc, slug, availRules, availExclusions, prof).open,
        )
        if (event.sucursal && openSucs.includes(event.sucursal)) {
          void persistMove(event, s, e, !!isAllDay)
          return
        }
        if (openSucs.length === 1) {
          void persistMove(event, s, e, !!isAllDay, openSucs[0])
          return
        }
        if (openSucs.length > 1) {
          const res = await Swal.fire({
            title: t('agenda.pickSucursalTitle'),
            input: 'select',
            inputOptions: Object.fromEntries(openSucs.map((x) => [x, sucursalLabel(x)])),
            showCancelButton: true,
            confirmButtonText: t('autoGestion.availability.save'),
            cancelButtonText: t('autoGestion.availability.cancel'),
            confirmButtonColor: '#5d87ff',
            width: '360px',
            padding: '1rem',
            customClass: { title: '!text-base', htmlContainer: '!text-sm' },
          })
          if (res.isConfirmed && res.value) void persistMove(event, s, e, !!isAllDay, String(res.value))
          return
        }
        await Swal.fire({
          icon: 'warning',
          title: t('agenda.noAvailabilityTitle'),
          text: t('agenda.noAvailabilityBody'),
          confirmButtonColor: '#5d87ff',
          width: '360px',
          padding: '1rem',
          customClass: {
            title: '!text-base !pb-0',
            htmlContainer: '!text-sm !mt-1',
            icon: '!w-12 !h-12 !mt-2 !mb-1 [&_.swal2-icon-content]:!text-2xl',
            confirmButton: '!text-sm !px-4 !py-1.5',
            popup: '!rounded-lg',
          },
        })
        return
      }

      void persistMove(event, s, e, !!isAllDay)
    },
    [persistMove, columnsActive, columnMode, availRules, availExclusions, t],
  )

  const onEventResize = useCallback<
    NonNullable<withDragAndDropProps<CalendarEvent>['onEventResize']>
  >(({ event, start, end }) => void persistMove(event, new Date(start), new Date(end), event.allDay), [persistMove])

  const onSelectEvent = useCallback((ev: CalendarEvent) => {
    setDraft({
      id: ev.id,
      patientId: ev.patientId,
      patientName: ev.patientName ?? ev.title,
      treatmentSlug: ev.treatmentSlug ?? '',
      professionalId: ev.professionalId ?? '',
      sucursal: ev.sucursal ?? '',
      status: ev.status,
      charged: ev.charged,
      allDay: ev.allDay,
      startStr: toDateInput(ev.start),
      endStr: ev.allDay ? toDateInput(ev.end) : toDateInput(ev.start),
      startTime: toTimeInput(ev.start),
      endTime: toTimeInput(ev.end),
      observaciones: ev.observaciones ?? '',
      packId: ev.packId,
      depositAmount: ev.depositAmount != null ? String(ev.depositAmount) : '',
      depositDate: ev.depositDate ?? '',
      depositReceived: ev.depositReceived,
      depositStatus: ev.depositStatus,
      depositRejectionReason: ev.depositRejectionReason,
      totalAmount: ev.totalAmount != null ? String(ev.totalAmount) : '',
      rescheduleReason: ev.rescheduleReason,
      rescheduleHistory: ev.rescheduleHistory,
      treatments: ev.treatments,
      laserSex: ev.laserSex,
      laserZones: ev.laserZones,
      bodyZones: ev.bodyZones,
      firstSession: ev.firstSession,
    })
  }, [])
  openTurnoRef.current = onSelectEvent
  openDayFromMonthRef.current = openDayFromMonth

  const [flashEventId, setFlashEventId] = useState<string | null>(null)
  const searchParams = useSearchParams()
  const eventParam = searchParams.get('event')
  const dateParam = searchParams.get('date')
  const navigatedForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!eventParam || navigatedForRef.current === eventParam) return
    navigatedForRef.current = eventParam
    setView(Views.DAY)
    setColumnMode('professional')
    if (dateParam) setDate(new Date(`${dateParam}T00:00:00`))
  }, [eventParam, dateParam])
  const flashedForRef = useRef<string | null>(null)
  useEffect(() => {
    if (!eventParam || events.length === 0 || flashedForRef.current === eventParam) return
    const ev = events.find((e) => e.id === eventParam)
    if (!ev) return
    flashedForRef.current = eventParam
    setDate(new Date(ev.start))
    setFlashEventId(ev.id)
  }, [events, eventParam])

  const restoredReturnRef = useRef(false)
  useEffect(() => {
    if (restoredReturnRef.current) return
    restoredReturnRef.current = true
    let raw: string | null = null
    try {
      raw = sessionStorage.getItem(RETURN_TURNO_KEY)
      if (raw) sessionStorage.removeItem(RETURN_TURNO_KEY)
    } catch {
      return
    }
    if (!raw) return
    try {
      const parsed = JSON.parse(raw) as { draft: Draft; view?: string; date?: string }
      if (!parsed?.draft) return
      if (parsed.date) setDate(new Date(`${parsed.date}T00:00:00`))
      if (parsed.view === Views.DAY || parsed.view === Views.WEEK) setColumnMode('professional')
      if (parsed.view) setView(parsed.view as View)
      setDraft(parsed.draft)
    } catch {
    }
  }, [])

  const messages = useMemo(
    () => ({
      today: t('agendaCal.today'),
      previous: t('agendaCal.back'),
      next: t('agendaCal.next'),
      month: t('agendaCal.month'),
      week: t('agendaCal.week'),
      day: t('agendaCal.day'),
      agenda: t('agendaCal.agenda'),
      date: t('agendaCal.colDate'),
      time: t('agendaCal.colTime'),
      event: t('agendaCal.colEvent'),
      noEventsInRange: t('agendaCal.noEvents'),
      showMore: (count: number) => t('agendaCal.showMore', { count: String(count) }),
    }),
    [t],
  )

  const scrollToTime = useMemo(() => {
    const d = new Date()
    d.setHours(8, 0, 0, 0)
    return d
  }, [])
  const dayMin = useMemo(() => {
    const d = new Date()
    d.setHours(7, 0, 0, 0)
    return d
  }, [])
  const dayMax = useMemo(() => {
    const d = new Date()
    d.setHours(21, 0, 0, 0)
    return d
  }, [])

  const openAddRef = useRef(openAdd)
  openAddRef.current = openAdd
  const toolbarComp = useCallback(
    (props: ToolbarProps<CalendarEvent, object>) => (
      <Toolbar
        label={props.label}
        view={props.view}
        onView={props.onView}
        onNavigate={props.onNavigate}
        onAdd={() => openAddRef.current()}
        canAdd={!isProfesional}
        t={t}
      />
    ),
    [t, isProfesional],
  )
  const eventComp = useCallback(
    ({ event }: { event: CalendarEvent }) => {
      const proSuc = [professionalNameRef.current(event.professionalId), event.sucursal ? sucursalLabel(event.sucursal) : '']
        .filter(Boolean)
        .join(' · ')
      return (
        <div
          className={`flex flex-col leading-tight min-w-0 h-full overflow-hidden justify-center py-0.5 pl-3 ${event.charged ? 'pr-8' : 'pr-2'}`}>
            <span className='truncate font-medium'>
              {isExpiredReserva(event) && <span title={t('agendaCal.expiredMark')}>⏳ </span>}
              {event.title}
            </span>
            {event.treatmentSlug && (
              <span className='truncate opacity-90 text-[11px] flex items-center gap-1'>
                {treatmentNameRef.current(event.treatmentSlug)}
                {packSessionLabelsRef.current.get(event.id) && (
                  <span className='shrink-0 rounded bg-white/25 px-1 text-[10px] font-medium leading-tight'>
                    {t('turno.pack.sessionShort', { n: packSessionLabelsRef.current.get(event.id) as string })}
                  </span>
                )}
              </span>
            )}
            {proSuc && <span className='truncate opacity-75 text-[11px]'>{proSuc}</span>}
        </div>
      )
    },
    [t],
  )
  const dateCellWrapper = useCallback((props: { children: ReactElement; value: Date }) => {
    const el = props.children as ReactElement<{
      style?: CSSProperties
      children?: ReactNode
      title?: string
      onDragOver?: (ev: ReactDragEvent) => void
      onDrop?: (ev: ReactDragEvent) => void
    }>
    const ds = toDateInput(props.value)
    const cellClass = (el.props as { className?: string }).className ?? ''
    const isOffRange = cellClass.includes('rbc-off-range')
    const isToday = ds === toDateInput(new Date())
    const dayNumBadge = (
      <button
        type='button'
        className={`cb-month-daynum${isOffRange ? ' cb-month-daynum-off' : ''}${
          isToday ? ' cb-month-daynum-today' : ''
        }`}
        onMouseDown={(ev) => ev.stopPropagation()}
        onClick={(ev) => {
          ev.stopPropagation()
          openDayFromMonthRef.current(props.value)
        }}>
        {props.value.getDate()}
      </button>
    )
    const dayMap = turnosByDaySucursalRef.current.get(ds)
    const openSucs = new Set(sedeMarkersRef.current(props.value).map((m) => m.sucursal))
    const bandSucs = SUCURSALES.filter((s) => openSucs.has(s) || dayMap?.has(s))
    const hasNone = (dayMap?.get(NONE_RESOURCE)?.length ?? 0) > 0
    const bandKeys = hasNone ? [...bandSucs, NONE_RESOURCE] : bandSucs
    const dropProps = {
      onDragOver: (ev: ReactDragEvent) => {
        ev.preventDefault()
        ev.dataTransfer.dropEffect = 'move'
      },
      onDrop: (ev: ReactDragEvent) => {
        ev.preventDefault()
        const id = ev.dataTransfer.getData('text/plain')
        if (id) void attemptMoveRef.current(id, { dateStr: ds })
      },
      onClick: () => openDayFromMonthRef.current(props.value),
    }
    if (bandKeys.length === 0) {
      return cloneElement(
        el,
        dropProps,
        <div className='cb-month-bands cb-month-bands-empty'>{dayNumBadge}</div>,
      )
    }
    const cap = bandKeys.length === 1 ? 9 : bandKeys.length === 2 ? 5 : 3
    const overlay = (
      <div className='cb-month-bands'>
        {dayNumBadge}
        {bandKeys.map((key) => {
          const isNone = key === NONE_RESOURCE
          const turnos = dayMap?.get(key) ?? []
          const shown = turnos.slice(0, cap)
          const extra = turnos.length - shown.length
          return (
            <div
              key={key}
              className='cb-month-band'
              style={{
                background: !isNone && openSucs.has(key) ? hexToRgba(sucursalColor(key), 0.16) : 'transparent',
              }}>
              <div className='cb-month-circles'>
                {shown.map((tt) => (
                  <span
                    key={tt.id}
                    className='cb-month-dot'
                    draggable
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData('text/plain', tt.id)
                      ev.dataTransfer.effectAllowed = 'move'
                      monthTipRef.current?.hide()
                    }}
                    onMouseDown={(ev) => ev.stopPropagation()}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      openTurnoRef.current(tt)
                    }}
                    onDragOver={(ev) => {
                      ev.preventDefault()
                      ev.dataTransfer.dropEffect = 'move'
                    }}
                    onDrop={(ev) => {
                      ev.preventDefault()
                      ev.stopPropagation()
                      const id = ev.dataTransfer.getData('text/plain')
                      if (id) void attemptMoveRef.current(id, { dateStr: ds })
                    }}
                    onMouseEnter={(ev) =>
                      monthTipRef.current?.show(
                        [
                          toTimeInput(tt.start),
                          tt.patientName || tt.title,
                          treatmentNameRef.current(tt.treatmentSlug),
                          laserZonesLabelRef.current(tt),
                          packLabelForRef.current(tt),
                          tt.professionalId ? professionalNameRef.current(tt.professionalId) : '',
                          tt.sucursal ? sucursalLabel(tt.sucursal) : t('agenda.noSucursal'),
                          statusLabelRef.current(tt.status),
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        ev,
                      )
                    }
                    onMouseMove={(ev) =>
                      monthTipRef.current?.show(
                        [
                          toTimeInput(tt.start),
                          tt.patientName || tt.title,
                          treatmentNameRef.current(tt.treatmentSlug),
                          laserZonesLabelRef.current(tt),
                          packLabelForRef.current(tt),
                          tt.professionalId ? professionalNameRef.current(tt.professionalId) : '',
                          tt.sucursal ? sucursalLabel(tt.sucursal) : t('agenda.noSucursal'),
                          statusLabelRef.current(tt.status),
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        ev,
                      )
                    }
                    onMouseLeave={() => monthTipRef.current?.hide()}
                    style={{
                      backgroundColor: statusColorRef.current(tt.status),
                      pointerEvents: 'auto',
                      cursor: 'grab',
                    }}
                  />
                ))}
              </div>
              {extra > 0 && (
                <button
                  type='button'
                  className='cb-month-more'
                  title={t('agenda.moreTurnos', { n: String(extra) })}
                  onMouseDown={(ev) => ev.stopPropagation()}
                  onClick={(ev) => {
                    ev.stopPropagation()
                    openDayPanelRef.current(ds)
                  }}>
                  +{extra}
                </button>
              )}
            </div>
          )
        })}
      </div>
    )
    return cloneElement(el, { ...dropProps }, overlay)
  }, [])
  const agendaDateComp = useCallback(({ day, label }: { day: Date; label: string }) => {
    const markers = sedeMarkersRef.current(day)
    const bg = stripesBackground(markers)
    return (
      <div
        className='cb-agenda-date'
        style={bg ? { background: bg } : undefined}
        title={markers.map((m) => sucursalLabel(m.sucursal)).join(' · ') || undefined}>
        {label}
      </div>
    )
  }, [])
  const agendaEventComp = useCallback(
    ({ event }: { event: CalendarEvent }) => {
      const parts = [
        treatmentNameRef.current(event.treatmentSlug),
        professionalNameRef.current(event.professionalId),
        event.sucursal ? sucursalLabel(event.sucursal) : '',
      ].filter(Boolean)
      return (
        <span className={`flex items-center gap-2 w-full ${event.charged ? 'pr-14' : ''}`}>
          <span className='min-w-0 truncate'>
            <span className='font-bold'>{event.title}</span>
            {parts.length > 0 && <span className='text-link dark:text-darklink'> · {parts.join(' · ')}</span>}
            {packSessionLabelsRef.current.get(event.id) && (
              <span className='ml-1.5 rounded bg-secondary/15 text-secondary px-1 text-[11px] font-medium'>
                {t('turno.pack.sessionShort', { n: packSessionLabelsRef.current.get(event.id) as string })}
              </span>
            )}
          </span>
          {event.charged && (
            <span
              className='cb-list-cobro'
              style={{ backgroundColor: '#16a34a' }}
              title={t('agenda.charged')}>
              $
            </span>
          )}
        </span>
      )
    },
    [t],
  )
  const calendarComponents = useMemo(
    () => ({
      toolbar: toolbarComp,
      event: eventComp,
      dateCellWrapper,
      week: { header: weekHeaderComp } as never,
      day: { header: dayHeader, resourceHeader: resourceHeaderComp as never },
      agenda: { event: agendaEventComp, date: agendaDateComp as unknown as () => ReactElement },
    }),
    [
      toolbarComp,
      eventComp,
      dateCellWrapper,
      dayHeader,
      weekHeaderComp,
      resourceHeaderComp,
      agendaEventComp,
      agendaDateComp,
    ],
  )

  if (loading) {
    return (
      <div className='rounded-lg border border-border dark:border-darkborder bg-card p-6 flex justify-center py-20'>
        <Icon icon='tabler:loader-2' height={30} width={30} className='text-primary animate-spin' />
      </div>
    )
  }

  return (
    <div className='rounded-lg border border-border dark:border-darkborder bg-card p-4 sm:p-6'>
      {loadError && (
        <p className='mb-3 text-xs text-error flex items-center gap-1.5'>
          <Icon icon='solar:cloud-cross-line-duotone' height={15} width={15} />
          {t('agendaCal.loadError')}
        </p>
      )}

      {expiredCount > 0 && (
        <div className='mb-3 flex items-start gap-2 rounded-md border border-warning/30 bg-lightwarning/50 dark:bg-lightwarning/20 px-3 py-2'>
          <Icon icon='solar:hourglass-line-duotone' height={16} width={16} className='text-warning shrink-0 mt-0.5' />
          <p className='text-xs text-dark dark:text-white'>
            {t('agendaCal.expiredReservas', { count: String(expiredCount) })}
          </p>
        </div>
      )}

      <div className='mb-4 flex items-center gap-x-5 gap-y-2 flex-wrap'>
        <div className='flex items-center gap-2'>
          <Icon icon='solar:user-rounded-line-duotone' height={16} width={16} className='text-link dark:text-darklink' />
          <span className='text-xs font-medium text-link dark:text-darklink'>{t('turno.professional')}:</span>
          {isProfesional ? (
            <span className='text-sm font-medium text-primary'>{t('agendaCal.myAgenda')}</span>
          ) : (
            <MultiSelect
              options={professionals}
              selected={professionalFilterIds}
              onChange={setProfessionalFilterIds}
              allLabel={t('agendaCal.allProfessionals')}
            />
          )}
        </div>
        <div className='flex items-center gap-2'>
          <Icon icon='solar:map-point-line-duotone' height={16} width={16} className='text-link dark:text-darklink' />
          <span className='text-xs font-medium text-link dark:text-darklink'>{t('turno.sucursal')}:</span>
          <select
            value={sucursalFilter}
            onChange={(e) => setSucursalFilter(e.target.value)}
            className='pl-2.5 pr-9 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary transition-colors'>
            <option value=''>{t('agendaCal.allSucursales')}</option>
            {SUCURSALES.map((s) => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
        <div className='flex items-center gap-2'>
          <Icon icon='solar:magic-stick-3-line-duotone' height={16} width={16} className='text-link dark:text-darklink' />
          <span className='text-xs font-medium text-link dark:text-darklink'>{t('turno.treatment')}:</span>
          <MultiSelect
            options={treatments}
            selected={treatmentFilterSlugs}
            onChange={setTreatmentFilterSlugs}
            allLabel={t('agendaCal.allTreatments')}
          />
        </div>
        {(view === Views.DAY || view === Views.WEEK) && (
          <div className='flex items-center gap-2'>
            <Icon icon='solar:clock-square-line-duotone' height={16} width={16} className='text-link dark:text-darklink' />
            <span className='text-xs font-medium text-link dark:text-darklink'>{t('agenda.scale')}:</span>
            <select
              value={scaleMin}
              onChange={(e) => setScaleMin(parseInt(e.target.value, 10))}
              className='pl-2.5 pr-9 py-1.5 rounded-md border border-border dark:border-darkborder bg-background text-sm text-dark dark:text-white focus:outline-none focus:border-primary transition-colors'>
              {[5, 10, 15, 20, 30, 60].map((m) => (
                <option key={m} value={m}>{m} min</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className='flex items-center gap-2 flex-wrap mb-3'>
        {!sucursalFilter && (
          <LegendDropdown
            label={t('agenda.availabilityLegend')}
            items={[
              ...SUCURSALES.map((s) => ({ label: sucursalLabel(s), color: sucursalColor(s), shape: 'dot' as const })),
              { label: t('agenda.exceptionLegend'), color: '', shape: 'ring' as const },
            ]}
          />
        )}
        {view !== Views.MONTH && (
          <LegendDropdown
            label={t('agenda.treatmentLegend')}
            items={treatmentLegend.map((tl) => ({ label: tl.label, color: tl.color, shape: 'bar' as const }))}
          />
        )}
        <LegendDropdown
          label={view === Views.MONTH ? t('agenda.statusLegend') : t('agenda.statusLegendBg')}
          items={statusLegend.map((sl) => ({ label: sl.label, color: sl.color, shape: 'dot' as const }))}
        />
      </div>

      <div
        ref={monthScrollRef}
        className={view === Views.MONTH ? 'overflow-x-auto cb-hscroll' : undefined}>
      <DnDCalendar
        localizer={localizer}
        formats={calendarFormats as never}
        className={view === Views.WEEK || view === Views.DAY ? 'cb-hidegrid' : undefined}
        events={calendarEvents}
        startAccessor='start'
        endAccessor='end'
        view={view}
        onView={handleView}
        date={date}
        onNavigate={setDate}
        length={agendaLength}
        onDrillDown={(d: Date) => openDayFromMonth(d)}
        scrollToTime={scrollToTime}
        views={{ month: true, week: WorkWeekView, day: true, agenda: true } as never}
        min={dayMin}
        max={dayMax}
        {...(columnsActive && {
          resources,
          resourceIdAccessor: (item: object) =>
            (item as { resourceId?: string }).resourceId ?? NONE_RESOURCE,
          resourceTitleAccessor: (item: object) =>
            (item as { resourceTitle?: string }).resourceTitle ?? '',
        })}
        selectable={view !== Views.MONTH}
        popup
        resizable
        step={scaleMin}
        timeslots={Math.max(1, Math.round(60 / scaleMin))}
        onEventDrop={onEventDrop}
        onEventResize={onEventResize}
        onSelectSlot={onSelectSlot}
        onSelectEvent={onSelectEvent}
        dayPropGetter={dayPropGetter}
        slotPropGetter={slotPropGetter}
        messages={messages}
        style={
          {
            height:
              view === Views.MONTH ? 680 : view === Views.AGENDA ? 720 : 'auto',
            ['--rbc-group-h' as string]: `${Math.max(1, Math.round(60 / scaleMin)) * 50}px`,
          } as CSSProperties
        }
        eventPropGetter={(event: CalendarEvent) => ({
          className: event.charged ? 'cb-charged' : undefined,
          style: {
            backgroundColor: isDarkMode
              ? darkCardBg(statusColorFor(event.status))
              : lightenHex(statusColorFor(event.status)),
            color: isDarkMode ? '#e6ebf2' : '#1f2937',
            border: 'none',
            ['--cb-treat' as string]: treatmentColorResolved(
              event.treatmentSlug,
              treatmentName(event.treatmentSlug),
            ),
            ['--cb-pay' as string]: darkenHex(statusColorFor(event.status)),
          } as CSSProperties,
        })}
        components={calendarComponents}
      />
      </div>

      {view === Views.WEEK && (
        <div className='mt-3'>
          <WeekSchedule
            days={weekDays}
            focusDate={date}
            columnsForDay={computeDayColumns}
            resourceIdFor={hybridResourceIdFor}
            lunchFor={(day, col) => lunchFor(col.sucursal, profIdOfResource(col.resourceId), toDateInput(day))}
            turnos={weekTurnos}
            onOpenTurno={onSelectEvent}
            onOpenDay={openDayFromMonth}
            onCreate={(start, end, sucursal, professionalId) =>
              openAdd(start, end, false, sucursal, professionalId)
            }
            treatmentColor={treatmentColorResolved}
            treatmentName={treatmentName}
            cardBg={(status) =>
              isDarkMode ? darkCardBg(statusColorFor(status)) : lightenHex(statusColorFor(status))
            }
            cardText={() => (isDarkMode ? '#e6ebf2' : '#141a21')}
            sucursalLabel={sucursalLabel}
            sucursalColor={sucursalColor}
            locale={locale}
            lunchLabel={t('agenda.lunch')}
            newLabel={t('agendaCal.new')}
            emptyLabel={t('agenda.noProfessional')}
            scaleMin={scaleMin}
            onMoveTurno={(id, target) => void attemptMove(id, target)}
            laserZonesText={laserZonesLabel}
            packText={packLabelFor}
          />
        </div>
      )}

      {view === Views.DAY && (
        <div className='mt-3'>
          <DaySchedule
            date={date}
            columns={dayHybridResources}
            turnos={dayTurnos}
            allDayTurnos={dayAllDayTurnos}
            noTimeLabel={t('agenda.noTimeEvents')}
            resourceIdFor={dayResourceIdFor}
            flashEventId={flashEventId}
            onFlashDone={() => setFlashEventId(null)}
            onOpenTurno={onSelectEvent}
            onCreate={(start, end, sucursal, professionalId) =>
              openAdd(start, end, false, sucursal, professionalId)
            }
            treatmentColor={treatmentColorResolved}
            treatmentName={treatmentName}
            cardBg={(status) =>
              isDarkMode ? darkCardBg(statusColorFor(status)) : lightenHex(statusColorFor(status))
            }
            cardText={() => (isDarkMode ? '#e6ebf2' : '#141a21')}
            sucursalLabel={sucursalLabel}
            locale={locale}
            emptyLabel={t('agenda.noProfessional')}
            newLabel={t('agendaCal.new')}
            lunchLabel={t('agenda.lunch')}
            scaleMin={scaleMin}
            availStartMin={dayAvailWindow?.openMin ?? null}
            availEndMin={dayAvailWindow?.closeMin ?? null}
            earlierLabel={t('agenda.showEarlier')}
            laterLabel={t('agenda.showLater')}
            resetHoursLabel={t('agenda.resetHours')}
            lunchFor={(col) => lunchFor(col.sucursal, profIdOfResource(col.resourceId), toDateInput(date))}
            onEditLunch={openLunchEditor}
            onMoveTurno={(id, target) => void attemptMove(id, target)}
            laserZonesText={laserZonesLabel}
            packText={packLabelFor}
          />
        </div>
      )}

      {draft && (
        <EventDialog
          draft={draft}
          treatments={treatments}
          professionals={professionals}
          rules={availRules}
          exclusions={availExclusions}
          catalogSlugs={catalogSlugs}
          treatmentDurations={treatmentDurations}
          treatmentPrices={treatmentPrices}
          laserConfig={laserConfig}
          laserPriceConfig={laserPriceConfig}
          lunchFor={lunchFor}
          professionalDoesTreatment={professionalDoesTreatment}
          allEvents={events}
          dialogAvailWindow={dialogAvailWindow}
          isSucursalClosed={isSucursalClosed}
          closureReasonFor={closureReasonFor}
          isAdmin={role === 'admin'}
          canEditFull={role === 'admin' || role === 'operador'}
          canDelete={role === 'admin' || role === 'operador'}
          actorId={actorId}
          actorName={actorName}
          statusOptions={statusOptions}
          statusLabelFor={statusLabelFor}
          statusColorFor={statusColorFor}
          treatmentColor={treatmentColorResolved}
          backDate={toDateInput(date)}
          backView={view}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null)
            reload()
          }}
          onReschedule={(turno) => {
            setDraft(null)
            setRescheduleTurno(turno)
          }}
          onCloseSession={(pf) => {
            setDraft(null)
            setEvolucionPrefill(pf)
          }}
          t={t}
        />
      )}

      {rescheduleTurno && (
        <RescheduleDialog
          turno={rescheduleTurno}
          durationMin={Math.max(
            5,
            Math.round((rescheduleTurno.end.getTime() - rescheduleTurno.start.getTime()) / 60000),
          )}
          ctx={rescheduleCtx}
          sucursalLabel={sucursalLabel}
          treatmentLabel={
            treatments.find((x) => x.value === rescheduleTurno.treatmentSlug)?.label ||
            rescheduleTurno.treatmentSlug ||
            t('turno.none')
          }
          professionalLabel={
            (rescheduleTurno.professionalId &&
              professionals.find((p) => p.value === rescheduleTurno.professionalId)?.label) ||
            t('turno.none')
          }
          onClose={() => setRescheduleTurno(null)}
          onConfirm={confirmReschedule}
          onViewDay={(ds) => {
            setRescheduleTurno(null)
            setDate(new Date(`${ds}T00:00:00`))
            setColumnMode('professional')
            setView(Views.DAY)
          }}
          t={t}
          locale={locale}
        />
      )}

      {dayPanelDate && (() => {
        const dayMap = turnosByDaySucursal.get(dayPanelDate)
        const list = dayMap ? [...dayMap.values()].flat().sort((a, b) => a.start.getTime() - b.start.getTime()) : []
        return (
          <div
            className='fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4'
            onClick={() => setDayPanelDate(null)}>
            <div
              className='w-full max-w-md max-h-[85vh] overflow-y-auto rounded-lg bg-card shadow-xl'
              onClick={(e) => e.stopPropagation()}>
              <div className='flex items-center justify-between border-b border-border dark:border-darkborder px-4 py-3'>
                <h3 className='text-base font-semibold text-dark dark:text-white'>
                  {moment(new Date(`${dayPanelDate}T00:00:00`)).format('DD MMM YYYY')} · {list.length}
                </h3>
                <button
                  type='button'
                  onClick={() => setDayPanelDate(null)}
                  className='text-link dark:text-darklink hover:text-primary'>
                  <Icon icon='tabler:x' height={18} width={18} />
                </button>
              </div>
              <div className='divide-y divide-border dark:divide-darkborder'>
                {list.map((tt) => (
                  <button
                    key={tt.id}
                    type='button'
                    onClick={() => {
                      setDayPanelDate(null)
                      onSelectEvent(tt)
                    }}
                    className='w-full text-left px-4 py-2.5 hover:bg-lightprimary/40 transition-colors flex items-start gap-2'>
                    <span
                      className='mt-1 h-2.5 w-2.5 rounded-full shrink-0'
                      style={{ backgroundColor: statusColorFor(tt.status) }}
                    />
                    <span className='min-w-0'>
                      <span className='block text-sm font-medium text-dark dark:text-white'>
                        {toTimeInput(tt.start)} · {tt.patientName || tt.title}
                      </span>
                      <span className='block text-xs text-link dark:text-darklink truncate'>
                        {[
                          treatmentName(tt.treatmentSlug),
                          tt.professionalId ? professionalName(tt.professionalId) : '',
                          tt.sucursal ? sucursalLabel(tt.sucursal) : t('agenda.noSucursal'),
                          statusLabelFor(tt.status),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )
      })()}

      {evolucionPrefill && (
        <EvolucionForm
          open
          onClose={() => setEvolucionPrefill(null)}
          onSaved={() => reload()}
          patientId={evolucionPrefill.patientId}
          evolucion={null}
          prefill={{
            ...(evolucionPrefill.treatmentSlug && { treatmentSlug: evolucionPrefill.treatmentSlug }),
            ...(evolucionPrefill.professionalId && { professionalId: evolucionPrefill.professionalId }),
            calendarEventId: evolucionPrefill.calendarEventId,
            sessionDate: evolucionPrefill.sessionDate,
          }}
        />
      )}
      <CursorTooltip ref={monthTipRef} />
    </div>
  )
}

export default CalendarView
