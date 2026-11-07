'use client'

import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import Header from './layout/header/Header'
import Sidebar from './layout/sidebar/Sidebar'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'
import { FullPageSpinner } from '@/app/components/shared/FullPageSpinner'

export default function Layout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const router = useRouter()
  const pathname = usePathname()
  const isAgenda = pathname === '/agenda' || (pathname?.startsWith('/agenda/') ?? false)
  const [collapsed, setCollapsed] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [authChecked, setAuthChecked] = useState(false)

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      router.replace('/auth/login')
      return
    }
    const supabase = getSupabase()
    let active = true

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return
      if (session) setAuthChecked(true)
      else router.replace('/auth/login')
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      if (!session) router.replace('/auth/login')
    })

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [router])

  if (!authChecked) return <FullPageSpinner />

  return (
    <div className='flex w-full min-h-screen'>
      <div
        className={`page-wrapper flex w-full min-w-0 ${
          collapsed ? 'sidebar-collapsed' : ''
        }`}>
        <div
          className='xl:block hidden relative z-50'
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}>
          <Sidebar isCollapse={collapsed && !hovered} />
        </div>
        <div className='body-wrapper w-full min-w-0 bg-background'>
          <Header onToggleSidebar={() => setCollapsed((c) => !c)} />
          <div className={`w-full px-6 pb-30 ${isAgenda ? 'pt-0' : 'pt-30'}`}>{children}</div>
        </div>
      </div>
    </div>
  )
}
