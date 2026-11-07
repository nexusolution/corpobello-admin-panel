import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

export async function parseXlsx(file: File): Promise<string[][]> {
  const XLSX = await import('xlsx')
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const first = wb.SheetNames[0]
  if (!first) return []
  const sheet = wb.Sheets[first]
  if (!sheet) return []
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
  }) as unknown[][]
  return rows
    .map((r) => r.map((c) => (c == null ? '' : String(c))))
    .filter((r) => r.some((v) => v.trim().length > 0))
}

function detectDelimiter(firstLine: string): ',' | ';' | '\t' {
  const counts: Record<string, number> = {
    ',': (firstLine.match(/,/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
    '\t': (firstLine.match(/\t/g) || []).length,
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
  return (best && best[1] > 0 ? best[0] : ',') as ',' | ';' | '\t'
}

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delim = detectDelimiter(firstLine)

  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]
    if (inQuotes) {
      if (c === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else inQuotes = false
      } else field += c
    } else if (c === '"') {
      inQuotes = true
    } else if (c === delim) {
      row.push(field)
      field = ''
    } else if (c === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (c === '\r') {
    } else {
      field += c
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((v) => v.trim().length > 0))
}

export type TargetField =
  | 'firstName'
  | 'lastName'
  | 'phone'
  | 'email'
  | 'dni'
  | 'sucursal'

export const TARGET_FIELDS: TargetField[] = [
  'firstName',
  'lastName',
  'phone',
  'email',
  'dni',
  'sucursal',
]

const HEADER_HINTS: Record<TargetField, string[]> = {
  firstName: ['nombre', 'first', 'name'],
  lastName: ['apellido', 'last', 'surname'],
  phone: ['tel', 'phone', 'celular', 'whatsapp', 'movil', 'móvil'],
  email: ['email', 'mail', 'correo'],
  dni: ['dni', 'documento', 'cuil', 'cuit'],
  sucursal: ['sucursal', 'branch', 'sede'],
}

export function guessMapping(headers: string[]): Record<TargetField, number> {
  const norm = headers.map((h) => h.trim().toLowerCase())
  const out = {} as Record<TargetField, number>
  for (const field of TARGET_FIELDS) {
    out[field] = norm.findIndex((h) => HEADER_HINTS[field].some((k) => h.includes(k)))
  }
  return out
}

export function digitsOf(phone: string): string {
  return (phone || '').replace(/\D/g, '')
}

export function normalizeArMobile(digits: string): string {
  let d = digits
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('549')) return d
  if (d.startsWith('54')) return '549' + d.slice(2)
  return d
}

function normalizeSucursal(v: string): string | null {
  const s = (v || '').trim().toLowerCase()
  return s === 'caballito' || s === 'merlo' || s === 'moreno' ? s : null
}

export type ParsedPatient = {
  fullName: string
  phone: string
  phoneDigits: string
  email: string
  dni: string
  sucursal: string | null
  status: 'new' | 'duplicate' | 'invalid'
}

export function buildRecords(
  dataRows: string[][],
  mapping: Record<TargetField, number>,
  existingPhoneDigits: Set<string>,
  normalizeAr = true,
): ParsedPatient[] {
  const seen = new Set<string>()
  const at = (row: string[], idx: number) => (idx >= 0 ? (row[idx] ?? '').trim() : '')

  return dataRows.map((row) => {
    const first = at(row, mapping.firstName)
    const last = at(row, mapping.lastName)
    const fullName = [first, last].filter(Boolean).join(' ').trim()
    const phone = at(row, mapping.phone)
    const rawDigits = digitsOf(phone)
    const phoneDigits = normalizeAr ? normalizeArMobile(rawDigits) : rawDigits
    const email = at(row, mapping.email)
    const dni = at(row, mapping.dni)
    const sucursal = normalizeSucursal(at(row, mapping.sucursal))

    let status: ParsedPatient['status'] = 'new'
    if (!fullName || phoneDigits.length < 7) {
      status = 'invalid'
    } else if (existingPhoneDigits.has(phoneDigits) || seen.has(phoneDigits)) {
      status = 'duplicate'
    } else {
      seen.add(phoneDigits)
    }

    return { fullName, phone, phoneDigits, email, dni, sucursal, status }
  })
}

export async function fetchExistingPhoneDigits(): Promise<Set<string>> {
  const set = new Set<string>()
  if (!isSupabaseConfigured()) return set
  const { data, error } = await getSupabase()
    .from('patients')
    .select('whatsapp_phone')
  if (error || !data) return set
  for (const r of data as { whatsapp_phone: string | null }[]) {
    const d = digitsOf(r.whatsapp_phone ?? '')
    if (d) set.add(d)
  }
  return set
}

const INSERT_BATCH_SIZE = 500

export async function importPatients(
  records: ParsedPatient[],
): Promise<{ inserted: number; error: string | null }> {
  const toInsert = records.filter((r) => r.status === 'new')
  if (toInsert.length === 0) return { inserted: 0, error: null }
  if (!isSupabaseConfigured()) return { inserted: 0, error: 'not-configured' }

  const payload = toInsert.map((r) => ({
    full_name: r.fullName,
    whatsapp_phone: r.phoneDigits || null,
    email: r.email || null,
    dni: r.dni.trim() || null,
    sucursal: r.sucursal,
    status: 'nuevo',
  }))

  const supabase = getSupabase()
  let inserted = 0
  for (let i = 0; i < payload.length; i += INSERT_BATCH_SIZE) {
    const chunk = payload.slice(i, i + INSERT_BATCH_SIZE)
    const { error } = await supabase.from('patients').insert(chunk)
    if (error) return { inserted, error: error.message }
    inserted += chunk.length
  }
  return { inserted, error: null }
}
