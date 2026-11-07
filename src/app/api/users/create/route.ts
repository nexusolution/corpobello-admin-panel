import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const runtime = 'nodejs'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY

const ROLES = ['admin', 'operador', 'profesional'] as const

export async function POST(req: Request) {
  if (!URL || !ANON || !SERVICE) {
    return NextResponse.json(
      { error: 'server-not-configured' },
      { status: 500 },
    )
  }

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const callerClient = createClient(URL, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const {
    data: { user: caller },
  } = await callerClient.auth.getUser()
  if (!caller) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const admin = createClient(URL, SERVICE, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: callerRow } = await admin
    .from('app_users')
    .select('role')
    .eq('id', caller.id)
    .single()
  if (callerRow?.role !== 'admin') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: {
    email?: string
    password?: string
    displayName?: string
    role?: string
    sucursal?: string | null
  }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'bad-request' }, { status: 400 })
  }
  const email = (body.email ?? '').trim().toLowerCase()
  const password = body.password ?? ''
  const displayName = (body.displayName ?? '').trim()
  const role = body.role ?? ''
  const sucursal = ['caballito', 'merlo', 'moreno'].includes(body.sucursal ?? '')
    ? (body.sucursal as string)
    : null
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 6 ||
    displayName.length === 0 ||
    !ROLES.includes(role as (typeof ROLES)[number])
  ) {
    return NextResponse.json({ error: 'invalid-input' }, { status: 400 })
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (createErr || !created.user) {
    return NextResponse.json(
      { error: createErr?.message ?? 'auth-create-failed' },
      { status: 400 },
    )
  }

  const { error: insertErr } = await admin.from('app_users').insert({
    id: created.user.id,
    email,
    display_name: displayName,
    role,
    sucursal,
  })
  if (insertErr) {
    await admin.auth.admin.deleteUser(created.user.id)
    return NextResponse.json({ error: insertErr.message }, { status: 400 })
  }

  return NextResponse.json({ id: created.user.id, email, displayName, role })
}
