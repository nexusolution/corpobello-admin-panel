'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Icon } from '@iconify/react'

import CardBox from '../shared/CardBox'
import { fetchFollowupCounts, type FollowupCounts } from '@/lib/data/evoluciones'
import { useTranslation } from '@/lib/i18n/context'

// Inicio widget for clinical follow-ups (Etapa 3 #14/#15). Shows how many
// próximos controles are overdue / soon / open and deep-links into /seguimientos.
// Distinct from commercial lead recovery — this is attended patients, not leads.
const FollowupsWidget = () => {
  const { t } = useTranslation()
  const [counts, setCounts] = useState<FollowupCounts | null>(null)

  useEffect(() => {
    let active = true
    void fetchFollowupCounts().then((c) => {
      if (active) setCounts(c)
    })
    return () => {
      active = false
    }
  }, [])

  const loading = counts === null
  const overdue = counts?.overdue ?? 0
  const soon = counts?.soon ?? 0
  const open = counts?.open ?? 0

  return (
    <CardBox className='h-full w-full'>
      <div className='flex items-center justify-between mb-4 gap-3 flex-wrap'>
        <div className='flex items-center gap-2'>
          <span className='size-8 rounded-md flex items-center justify-center bg-lightprimary text-primary'>
            <Icon icon='solar:calendar-search-line-duotone' height={18} width={18} />
          </span>
          <h5 className='card-title'>{t('followups.widget.title')}</h5>
          {overdue > 0 && (
            <span className='inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-lighterror text-error text-xs font-semibold'>
              {overdue}
            </span>
          )}
        </div>
        <Link
          href='/seguimientos'
          className='inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline'>
          {t('followups.widget.view')}
          <Icon icon='tabler:arrow-up-right' height={14} width={14} />
        </Link>
      </div>

      {loading ? (
        <div className='py-8 flex justify-center'>
          <Icon icon='tabler:loader-2' height={22} width={22} className='text-primary animate-spin' />
        </div>
      ) : open === 0 ? (
        <div className='py-8 flex flex-col items-center gap-2 text-center'>
          <div className='size-11 rounded-full bg-lightsuccess/60 flex items-center justify-center'>
            <Icon icon='solar:check-circle-line-duotone' height={22} width={22} className='text-success' />
          </div>
          <p className='text-sm text-link dark:text-darklink'>{t('followups.widget.none')}</p>
        </div>
      ) : (
        <div className='grid grid-cols-3 gap-3'>
          <Tile value={overdue} label={t('followups.widget.overdue')} tint='bg-lighterror text-error' />
          <Tile value={soon} label={t('followups.widget.soon')} tint='bg-lightwarning text-warning' />
          <Tile value={open} label={t('followups.widget.open')} tint='bg-lightprimary text-primary' />
        </div>
      )}
    </CardBox>
  )
}

function Tile({ value, label, tint }: { value: number; label: string; tint: string }) {
  return (
    <div className='rounded-lg border border-border dark:border-darkborder p-3 text-center'>
      <div className={`inline-flex items-center justify-center h-8 min-w-8 px-2 rounded ${tint} text-base font-bold mb-1`}>
        {value}
      </div>
      <div className='text-xs text-link dark:text-darklink leading-tight'>{label}</div>
    </div>
  )
}

export default FollowupsWidget
