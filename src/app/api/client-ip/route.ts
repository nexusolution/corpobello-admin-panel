import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

export function GET(req: Request) {
  const fwd = req.headers.get('x-forwarded-for')
  const ip =
    (fwd ? fwd.split(',')[0]?.trim() : '') ||
    req.headers.get('x-real-ip') ||
    ''
  return NextResponse.json({ ip })
}
