import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

export const SUCURSALES = ['caballito', 'merlo', 'moreno'] as const
export type Sucursal = (typeof SUCURSALES)[number]

export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

export type DayHours = {
  weekday: number
  isOpen: boolean
  open: string
  close: string
}

function defaultDay(weekday: number): DayHours {
  if (weekday === 0) return { weekday, isOpen: false, open: '09:00', close: '19:00' }
  if (weekday === 6) return { weekday, isOpen: true, open: '09:00', close: '14:00' }
  return { weekday, isOpen: true, open: '09:00', close: '19:00' }
}

function toHHMM(t: string | null): string {
  return t ? t.slice(0, 5) : ''
}

type Row = {
  weekday: number
  is_open: boolean
  open_time: string | null
  close_time: string | null
}

export async function fetchSucursalHours(sucursal: Sucursal): Promise<DayHours[]> {
  const byDay = new Map<number, DayHours>()
  if (isSupabaseConfigured()) {
    const { data } = await getSupabase()
      .from('sucursal_hours')
      .select('weekday, is_open, open_time, close_time')
      .eq('sucursal', sucursal)
    for (const r of (data as Row[] | null) ?? []) {
      byDay.set(r.weekday, {
        weekday: r.weekday,
        isOpen: r.is_open,
        open: toHHMM(r.open_time) || '09:00',
        close: toHHMM(r.close_time) || '19:00',
      })
    }
  }
  return WEEKDAY_ORDER.map((wd) => byDay.get(wd) ?? defaultDay(wd))
}

export async function saveSucursalHours(
  sucursal: Sucursal,
  days: DayHours[],
): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const now = new Date().toISOString()
  const payload = days.map((d) => ({
    sucursal,
    weekday: d.weekday,
    is_open: d.isOpen,
    open_time: d.isOpen ? d.open : null,
    close_time: d.isOpen ? d.close : null,
    updated_at: now,
  }))
  const { error } = await getSupabase()
    .from('sucursal_hours')
    .upsert(payload, { onConflict: 'sucursal,weekday' })
  return error ? error.message : null
}
