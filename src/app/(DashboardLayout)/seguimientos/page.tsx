'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Swal from 'sweetalert2'
import { Icon } from '@iconify/react'

import { HeroBanner } from '@/app/components/shared/HeroBanner'
import { RoleGate } from '@/lib/auth/RoleGate'
import {
  fetchFollowups,
  followupBucket,
  markFollowupDone,
  reprogramFollowup,
  clearFollowup,
  type Evolucion,
  type FollowupBucket,
} from '@/lib/data/evoluciones'
import { useTranslation } from '@/lib/i18n/context'
import type { TranslationKey } from '@/lib/i18n/dictionaries'

type TFn = (key: TranslationKey, params?: Record<string, string>) => string

const PAGE_SIZE = 15

// Tabs over the follow-up worklist. "abiertos" (overdue + soon + scheduled) is
// the default working set; the clinic resolves those. Done + all are available
// for review.
type TabKey = 'abiertos' | 'vencido' | 'proximo' | 'programado' | 'hecho' | 'todos'
const TABS: TabKey[] = ['abiertos', 'vencido', 'proximo', 'programado', 'hecho', 'todos']
const TAB_KEY: Record<TabKey, TranslationKey> = {
  abiertos: 'followups.tab.open',
  vencido: 'followups.tab.overdue',
  proximo: 'followups.tab.soon',
  programado: 'followups.tab.scheduled',
  hecho: 'followups.tab.done',
  todos: 'followups.tab.all',
}

// No dashes (client rule): slug hyphens become spaces.
function prettySlug(slug: string | null): string {
  if (!slug) return ''
  const spaced = slug.replace(/-/g, ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function fmtDate(value: string | null, locale: string, withTime = false): string {
  if (!value) return ''
  // Date-only ('YYYY-MM-DD') must not shift by timezone, so anchor at local noon.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(locale === 'en' ? 'en-US' : 'es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  })
}

// Days until the follow-up date, from local today (negative = overdue).
function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((d.getTime() - today.getTime()) / 86_400_000)
}

function whatsappHref(phone: string | null): string | null {
  if (!phone) return null
  // WhatsApp Web (browser session), matching the rest of the panel (Andrés #6).
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 8 ? `https://web.whatsapp.com/send?phone=${digits}` : null
}

function todayInput(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const BUCKET_BADGE: Record<FollowupBucket, string> = {
  vencido: 'bg-lighterror text-error',
  proximo: 'bg-lightwarning text-warning',
  programado: 'bg-lightprimary text-primary',
  hecho: 'bg-lightsuccess text-success',
}
const BUCKET_KEY: Record<FollowupBucket, TranslationKey> = {
  vencido: 'followups.badge.overdue',
  proximo: 'followups.badge.soon',
  programado: 'followups.badge.scheduled',
  hecho: 'followups.badge.done',
}

function swalBase() {
  const dark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark')
  return {
    background: dark ? '#2a3547' : '#ffffff',
    color: dark ? '#ffffff' : '#2a3547',
    confirmButtonColor: '#5d87ff',
    customClass: { popup: '!rounded-lg', title: '!text-base', htmlContainer: '!text-sm' },
  }
}

function pageRange(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const out: (number | '…')[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) out.push('…')
  for (let i = start; i <= end; i++) out.push(i)
  if (end < total - 1) out.push('…')
  out.push(total)
  return out
}

function StatTile({
  value,
  label,
  icon,
  tint,
  active,
  onClick,
}: {
  value: number
  label: string
  icon: string
  tint: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className={`text-left rounded-lg border bg-card p-4 transition-colors ${
        active
          ? 'border-primary ring-2 ring-primary/30'
          : 'border-border dark:border-darkborder hover:border-primary/50'
      }`}>
      <div className='flex items-start justify-between'>
        <div>
          <p className='text-2xl font-semibold text-dark dark:text-white'>{value}</p>
          <p className='text-xs text-link dark:text-darklink mt-1'>{label}</p>
        </div>
        <span className={`size-9 rounded-md flex items-center justify-center ${tint}`}>
          <Icon icon={icon} height={18} width={18} />
        </span>
      </div>
    </button>
  )
}

function Row({
  ev,
  t,
  locale,
  busy,
  onDone,
  onReprogram,
  onCancel,
}: {
  ev: Evolucion
  t: TFn
  locale: string
  busy: boolean
  onDone: (ev: Evolucion) => void
  onReprogram: (ev: Evolucion) => void
  onCancel: (ev: Evolucion) => void
}) {
  const bucket = followupBucket(ev)
  const done = bucket === 'hecho'
  const href = whatsappHref(ev.patientPhone)
  const dleft = daysUntil(ev.nextFollowup)
  const fichaHref = `/pacientes/${ev.patientId}?tab=ficha&ev=${ev.id}&from=seguimientos`

  return (
    <div className='flex items-start gap-3 py-3 flex-wrap border-b border-border dark:border-darkborder last:border-0'>
      <div className='min-w-0 flex-1'>
        <p className='text-sm font-medium text-dark dark:text-white truncate'>
          {ev.patientName || t('followups.noPatient')}
        </p>
        <p className='text-xs text-link dark:text-darklink truncate'>
          {ev.treatmentSlug ? prettySlug(ev.treatmentSlug) : t('followups.session')}
          {' · '}
          {t('followups.sessionOn', { d: fmtDate(ev.sessionDate, locale) })}
          {ev.professionalName ? ` · ${ev.professionalName}` : ''}
        </p>
        {done && ev.followupNote && (
          <p className='text-xs text-link dark:text-darklink mt-1 italic truncate'>
            <Icon
              icon='solar:chat-square-check-line-duotone'
              height={12}
              width={12}
              className='inline mr-1 align-[-1px]'
            />
            {ev.followupNote}
          </p>
        )}
      </div>

      <div className='w-40 shrink-0'>
        {bucket && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${BUCKET_BADGE[bucket]}`}>
            <Icon icon='solar:calendar-line-duotone' height={12} width={12} />
            {t(BUCKET_KEY[bucket])}
          </span>
        )}
        <p className='text-xs text-link dark:text-darklink mt-1'>
          {fmtDate(ev.nextFollowup, locale)}
          {!done && dleft !== null && (
            <span className='ml-1'>
              {dleft < 0
                ? t('followups.overdueBy', { n: String(Math.abs(dleft)) })
                : dleft === 0
                  ? t('followups.today')
                  : t('followups.inDays', { n: String(dleft) })}
            </span>
          )}
        </p>
      </div>

      <div className='shrink-0 flex items-center gap-1.5 flex-wrap'>
        {href && (
          <a
            href={href}
            target='_blank'
            rel='noopener noreferrer'
            title={t('followups.contact')}
            className='inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-success text-white text-xs font-medium hover:brightness-95 transition'>
            <Icon icon='tabler:brand-whatsapp' height={15} width={15} />
            {t('followups.contact')}
          </a>
        )}
        {!done ? (
          <button
            type='button'
            onClick={() => onDone(ev)}
            disabled={busy}
            className='inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-lightsuccess text-success text-xs font-medium hover:bg-success hover:text-white disabled:opacity-40 transition'>
            <Icon icon='solar:check-circle-line-duotone' height={15} width={15} />
            {t('followups.markDone')}
          </button>
        ) : (
          <span className='inline-flex items-center gap-1 px-2 py-1 text-xs text-success'>
            <Icon icon='solar:check-circle-bold' height={15} width={15} />
            {ev.followupCompletedAt ? fmtDate(ev.followupCompletedAt, locale, true) : ''}
          </span>
        )}
        <button
          type='button'
          onClick={() => onReprogram(ev)}
          disabled={busy}
          title={t('followups.reprogram')}
          className='inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border dark:border-darkborder text-xs font-medium text-link dark:text-darklink hover:bg-muted/40 disabled:opacity-40 transition'>
          <Icon icon='solar:calendar-add-line-duotone' height={15} width={15} />
          {done ? t('followups.reopen') : t('followups.reprogram')}
        </button>
        {!done && (
          <button
            type='button'
            onClick={() => onCancel(ev)}
            disabled={busy}
            title={t('followups.cancel')}
            className='inline-flex items-center justify-center size-8 rounded-md border border-border dark:border-darkborder text-link dark:text-darklink hover:text-error hover:border-error disabled:opacity-40 transition'>
            <Icon icon='solar:close-circle-line-duotone' height={15} width={15} />
          </button>
        )}
        <Link
          href={fichaHref}
          className='inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-primary hover:underline whitespace-nowrap'>
          {t('followups.openFicha')}
          <Icon icon='tabler:arrow-up-right' height={13} width={13} />
        </Link>
      </div>
    </div>
  )
}

export default function SeguimientosPage() {
  const { t, locale } = useTranslation() as { t: TFn; locale: string }
  const [rows, setRows] = useState<Evolucion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<TabKey>('abiertos')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void fetchFollowups().then(({ data, error }) => {
      if (!active) return
      setRows(data)
      setError(error)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  const stats = useMemo(() => {
    const s = { overdue: 0, soon: 0, scheduled: 0, done: 0 }
    for (const r of rows) {
      const b = followupBucket(r)
      if (b === 'vencido') s.overdue++
      else if (b === 'proximo') s.soon++
      else if (b === 'programado') s.scheduled++
      else if (b === 'hecho') s.done++
    }
    return s
  }, [rows])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      const b = followupBucket(r)
      const inTab =
        tab === 'todos'
          ? true
          : tab === 'abiertos'
            ? b === 'vencido' || b === 'proximo' || b === 'programado'
            : b === tab
      if (!inTab) return false
      if (!q) return true
      return (
        (r.patientName ?? '').toLowerCase().includes(q) ||
        (r.professionalName ?? '').toLowerCase().includes(q) ||
        (r.treatmentSlug ?? '').toLowerCase().includes(q)
      )
    })
  }, [rows, tab, query])

  useEffect(() => setPage(1), [filtered.length, query, tab])
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // Re-read a single row's fields after a write (keeps the list in sync without a
  // full refetch). We just patch locally.
  function patchRow(id: string, patch: Partial<Evolucion>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  async function handleDone(ev: Evolucion) {
    const sb = swalBase()
    const res = await Swal.fire({
      ...sb,
      title: t('followups.done.title'),
      input: 'textarea',
      inputLabel: t('followups.done.noteLabel'),
      inputPlaceholder: t('followups.done.notePlaceholder'),
      inputValue: ev.followupNote ?? '',
      showCancelButton: true,
      confirmButtonText: t('followups.done.confirm'),
      cancelButtonText: t('common.cancel'),
      width: '420px',
    })
    if (!res.isConfirmed) return
    const note = typeof res.value === 'string' ? res.value.trim() : ''
    setBusyId(ev.id)
    const { error } = await markFollowupDone(ev.id, note || null)
    setBusyId(null)
    if (error) {
      void Swal.fire({ ...sb, icon: 'error', title: t('common.error'), text: error })
      return
    }
    patchRow(ev.id, {
      followupCompletedAt: new Date().toISOString(),
      followupNote: note || null,
    })
  }

  async function handleReprogram(ev: Evolucion) {
    const sb = swalBase()
    const res = await Swal.fire({
      ...sb,
      title: t('followups.reprogram.title'),
      input: 'date',
      inputLabel: t('followups.reprogram.dateLabel'),
      inputValue: ev.nextFollowup ?? todayInput(),
      showCancelButton: true,
      confirmButtonText: t('followups.reprogram.confirm'),
      cancelButtonText: t('common.cancel'),
      width: '360px',
      inputValidator: (v) => (!v ? t('followups.reprogram.required') : null),
    })
    if (!res.isConfirmed || !res.value) return
    const date = String(res.value)
    setBusyId(ev.id)
    const { error } = await reprogramFollowup(ev.id, date)
    setBusyId(null)
    if (error) {
      void Swal.fire({ ...sb, icon: 'error', title: t('common.error'), text: error })
      return
    }
    patchRow(ev.id, { nextFollowup: date, followupCompletedAt: null, followupNote: ev.followupNote })
  }

  async function handleCancel(ev: Evolucion) {
    const sb = swalBase()
    const res = await Swal.fire({
      ...sb,
      icon: 'warning',
      iconColor: '#fa896b',
      title: t('followups.cancel.title'),
      text: t('followups.cancel.body'),
      showCancelButton: true,
      confirmButtonText: t('followups.cancel.confirm'),
      cancelButtonText: t('common.cancel'),
      confirmButtonColor: '#fa896b',
      width: '360px',
    })
    if (!res.isConfirmed) return
    setBusyId(ev.id)
    const { error } = await clearFollowup(ev.id)
    setBusyId(null)
    if (error) {
      void Swal.fire({ ...sb, icon: 'error', title: t('common.error'), text: error })
      return
    }
    // Clearing the date removes it from every follow-up bucket → drop it locally.
    setRows((prev) => prev.filter((r) => r.id !== ev.id))
  }

  return (
    <RoleGate allow={['admin', 'operador', 'profesional']}>
      <div className='space-y-6'>
        <HeroBanner
          titleKey='followups.title'
          currentKey='followups.breadcrumb.current'
          subtitleKey='followups.subtitle'
          icon='solar:calendar-search-line-duotone'
        />

        <div className='grid grid-cols-2 lg:grid-cols-4 gap-4'>
          <StatTile
            value={stats.overdue}
            label={t('followups.stat.overdue')}
            icon='solar:danger-triangle-line-duotone'
            tint='bg-lighterror text-error'
            active={tab === 'vencido'}
            onClick={() => setTab('vencido')}
          />
          <StatTile
            value={stats.soon}
            label={t('followups.stat.soon')}
            icon='solar:clock-circle-line-duotone'
            tint='bg-lightwarning text-warning'
            active={tab === 'proximo'}
            onClick={() => setTab('proximo')}
          />
          <StatTile
            value={stats.scheduled}
            label={t('followups.stat.scheduled')}
            icon='solar:calendar-line-duotone'
            tint='bg-lightprimary text-primary'
            active={tab === 'programado'}
            onClick={() => setTab('programado')}
          />
          <StatTile
            value={stats.done}
            label={t('followups.stat.done')}
            icon='solar:check-circle-line-duotone'
            tint='bg-lightsuccess text-success'
            active={tab === 'hecho'}
            onClick={() => setTab('hecho')}
          />
        </div>

        <div className='rounded-lg border border-border dark:border-darkborder bg-card p-5 sm:p-6'>
          {loading ? (
            <div className='py-14 flex justify-center'>
              <Icon icon='tabler:loader-2' height={28} width={28} className='text-primary animate-spin' />
            </div>
          ) : error ? (
            <div className='py-14 flex flex-col items-center gap-2 text-center'>
              <Icon icon='solar:cloud-cross-line-duotone' height={28} width={28} className='text-error' />
              <p className='text-sm text-link dark:text-darklink'>{t('followups.error')}</p>
            </div>
          ) : rows.length === 0 ? (
            <div className='py-14 flex flex-col items-center gap-2 text-center'>
              <div className='size-14 rounded-full bg-lightprimary/60 flex items-center justify-center'>
                <Icon icon='solar:calendar-search-line-duotone' height={26} width={26} className='text-primary' />
              </div>
              <p className='text-base font-semibold text-dark dark:text-white'>{t('followups.empty.title')}</p>
              <p className='text-sm text-link dark:text-darklink max-w-[380px]'>{t('followups.empty.body')}</p>
            </div>
          ) : (
            <>
              {/* Tabs + search */}
              <div className='flex items-center gap-3 mb-4 flex-wrap'>
                <div className='flex items-center gap-1.5 flex-wrap'>
                  {TABS.map((k) => (
                    <button
                      key={k}
                      type='button'
                      onClick={() => setTab(k)}
                      className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                        tab === k
                          ? 'bg-primary text-white'
                          : 'border border-border dark:border-darkborder text-dark dark:text-white hover:bg-lightprimary/40'
                      }`}>
                      {t(TAB_KEY[k])}
                    </button>
                  ))}
                </div>
                <div className='relative flex-1 min-w-[200px]'>
                  <Icon icon='solar:magnifer-line-duotone' height={15} width={15} className='absolute left-3 top-1/2 -translate-y-1/2 text-link dark:text-darklink' />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('followups.searchPlaceholder')}
                    className='w-full rounded-md border border-border dark:border-darkborder bg-background pl-9 pr-3 py-2 text-sm text-dark dark:text-white focus:outline-none focus:border-primary'
                  />
                </div>
              </div>

              <p className='text-sm text-link dark:text-darklink mb-1'>
                {t('followups.count', { n: String(filtered.length) })}
              </p>

              {filtered.length === 0 ? (
                <p className='py-8 text-center text-sm text-link dark:text-darklink italic'>
                  {t('followups.noMatches')}
                </p>
              ) : (
                <div>
                  {pageItems.map((ev) => (
                    <Row
                      key={ev.id}
                      ev={ev}
                      t={t}
                      locale={locale}
                      busy={busyId === ev.id}
                      onDone={handleDone}
                      onReprogram={handleReprogram}
                      onCancel={handleCancel}
                    />
                  ))}
                </div>
              )}

              {totalPages > 1 && (
                <div className='mt-4 flex items-center justify-center gap-1'>
                  {pageRange(page, totalPages).map((p, i) =>
                    p === '…' ? (
                      <span key={`e${i}`} className='px-2 text-link dark:text-darklink'>…</span>
                    ) : (
                      <button
                        key={p}
                        onClick={() => setPage(p)}
                        className={`h-8 min-w-8 px-2 rounded-md text-sm font-medium transition-colors ${
                          p === page
                            ? 'bg-primary text-white'
                            : 'text-dark dark:text-white hover:bg-lightprimary'
                        }`}>
                        {p}
                      </button>
                    ),
                  )}
                </div>
              )}
            </>
          )}

          <p className='text-xs text-link dark:text-darklink mt-5 flex items-start gap-1.5'>
            <Icon icon='solar:info-circle-line-duotone' height={14} width={14} className='mt-0.5 shrink-0' />
            {t('followups.note')}
          </p>
        </div>
      </div>
    </RoleGate>
  )
}
