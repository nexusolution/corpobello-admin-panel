'use client'

import DashboardGreeting from './DashboardGreeting'
import TopCards from './TopCards'
import { WelcomeBanner } from './WelcomeBanner'
import QuickAccess from './QuickAccess'
import AgendaDay from './AgendaDay'
import TasksAttention from './TasksAttention'
import { OperadorDashboard } from './OperadorDashboard'
import { ProfesionalDashboard } from './ProfesionalDashboard'
import { useCurrentUser } from '@/lib/auth/useCurrentUser'

function DashboardSkeleton() {
  return (
    <div className='grid grid-cols-12 gap-6 animate-pulse'>
      <div className='col-span-12 h-16 rounded-lg bg-muted/50 dark:bg-darkmuted/40' />
      <div className='col-span-12 h-24 rounded-lg bg-muted/50 dark:bg-darkmuted/40' />
      <div className='col-span-12 lg:col-span-8 h-64 rounded-lg bg-muted/50 dark:bg-darkmuted/40' />
      <div className='col-span-12 lg:col-span-4 h-64 rounded-lg bg-muted/50 dark:bg-darkmuted/40' />
    </div>
  )
}

export function RoleDashboard() {
  const { role, loading } = useCurrentUser()

  if (loading) return <DashboardSkeleton />

  if (role === 'profesional') {
    return <ProfesionalDashboard />
  }

  if (role === 'operador') {
    return <OperadorDashboard />
  }

  return (
    <div className='grid grid-cols-12 gap-6'>
      <div className='col-span-12'>
        <DashboardGreeting />
      </div>
      <div className='col-span-12'>
        <TopCards />
      </div>
      <WelcomeBanner />
      <div className='col-span-12 md:col-span-6 lg:col-span-4'>
        <QuickAccess />
      </div>
      <div className='col-span-12 lg:col-span-6'>
        <AgendaDay />
      </div>
      <div className='col-span-12 lg:col-span-6'>
        <TasksAttention />
      </div>
    </div>
  )
}

export default RoleDashboard
