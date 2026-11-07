import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

export interface FaqOverrideRow {
  slug: string
  entryId: string
  shortLabel: string | null
  question: string | null
  answerText: string | null
  active: boolean
}

export function faqKey(slug: string, entryId: string): string {
  return `${slug}::${entryId}`
}

export async function fetchFaqOverrides(): Promise<{
  data: Map<string, FaqOverrideRow>
  error: string | null
}> {
  const map = new Map<string, FaqOverrideRow>()
  if (!isSupabaseConfigured()) return { data: map, error: null }
  const { data, error } = await getSupabase()
    .from('faq_overrides')
    .select('slug, entry_id, short_label, question, answer_text, active')
  if (error) return { data: map, error: error.message }
  for (const r of data as {
    slug: string
    entry_id: string
    short_label: string | null
    question: string | null
    answer_text: string | null
    active: boolean | null
  }[]) {
    map.set(faqKey(r.slug, r.entry_id), {
      slug: r.slug,
      entryId: r.entry_id,
      shortLabel: r.short_label,
      question: r.question,
      answerText: r.answer_text,
      active: r.active !== false,
    })
  }
  return { data: map, error: null }
}

export async function upsertFaqOverride(input: {
  slug: string
  entryId: string
  displayName: string
  shortLabel: string | null
  question: string | null
  answerText: string | null
  active: boolean
}): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { error } = await getSupabase().from('faq_overrides').upsert(
    {
      slug: input.slug,
      entry_id: input.entryId,
      display_name: input.displayName,
      short_label: input.shortLabel,
      question: input.question,
      answer_text: input.answerText,
      active: input.active,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'slug,entry_id' },
  )
  return error ? error.message : null
}

export async function resetFaqOverride(
  slug: string,
  entryId: string,
): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { error } = await getSupabase()
    .from('faq_overrides')
    .delete()
    .eq('slug', slug)
    .eq('entry_id', entryId)
  return error ? error.message : null
}

export function joinBubbles(bubbles: string[]): string {
  return bubbles.join('\n---\n')
}
