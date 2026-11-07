import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import type { TattooRulesJson, LaserRulesJson } from '@/lib/data/quoting-defaults'

type Engine = 'tattoo' | 'laser'

export type RuleLabels = Record<string, string>
export type TattooRulesConfig = TattooRulesJson & { labels?: RuleLabels }
export type LaserRulesConfig = LaserRulesJson & { labels?: RuleLabels }

export async function fetchQuotingConfig<T>(
  engine: Engine,
): Promise<{ config: T | null; error: string | null }> {
  if (!isSupabaseConfigured()) return { config: null, error: null }
  const { data, error } = await getSupabase()
    .from('quoting_config')
    .select('config')
    .eq('engine', engine)
    .maybeSingle()
  if (error) return { config: null, error: error.message }
  return { config: (data?.config as T) ?? null, error: null }
}

export async function saveTattooConfig(
  config: TattooRulesConfig,
): Promise<string | null> {
  return saveQuotingConfig('tattoo', config)
}

export async function saveLaserConfig(
  config: LaserRulesConfig,
): Promise<string | null> {
  return saveQuotingConfig('laser', config)
}

async function saveQuotingConfig(
  engine: Engine,
  config: TattooRulesConfig | LaserRulesConfig,
): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { error } = await getSupabase().from('quoting_config').upsert(
    { engine, config, updated_at: new Date().toISOString() },
    { onConflict: 'engine' },
  )
  return error ? error.message : null
}
