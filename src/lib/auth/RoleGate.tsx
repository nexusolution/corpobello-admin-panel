'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

import { useCurrentUser, type UserRole } from '@/lib/auth/useCurrentUser'

export function RoleGate({
  allow,
  children,
}: {
  allow: readonly UserRole[]
  children: React.ReactNode
}) {
  const router = useRouter()
  const { role, loading } = useCurrentUser()
  const allowed = !!role && allow.includes(role)

  useEffect(() => {
    if (!loading && !allowed) router.replace('/')
  }, [loading, allowed, router])

  if (loading || !allowed) return null

  return <>{children}</>
}

export default RoleGate
