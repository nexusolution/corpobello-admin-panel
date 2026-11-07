'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

import { useCurrentUser } from '@/lib/auth/useCurrentUser'

export function AdminGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { role, loading } = useCurrentUser()

  useEffect(() => {
    if (!loading && role !== 'admin') router.replace('/')
  }, [loading, role, router])

  if (loading || role !== 'admin') return null

  return <>{children}</>
}

export default AdminGate
