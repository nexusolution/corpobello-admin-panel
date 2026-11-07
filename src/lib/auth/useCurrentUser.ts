'use client'

import { useEffect, useSyncExternalStore } from 'react'

import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

export type UserRole = 'admin' | 'operador' | 'profesional'

const ALL_ROLES: readonly UserRole[] = ['admin', 'operador', 'profesional']
function isUserRole(v: unknown): v is UserRole {
  return typeof v === 'string' && (ALL_ROLES as readonly string[]).includes(v)
}

const ACTIVE_ROLE_KEY = 'cb.activeRole'

export interface CurrentUser {
  name: string
  email: string
  userId: string | null
  role: UserRole
  roles: UserRole[]
  avatar: string | null
  loading: boolean
}

interface AppUserRow {
  display_name: string | null
  role: UserRole | null
  roles: string[] | null
  avatar_url: string | null
}

const EMPTY: CurrentUser = {
  name: '',
  email: '',
  userId: null,
  role: 'operador',
  roles: [],
  avatar: null,
  loading: false,
}
let state: CurrentUser = { ...EMPTY, loading: true }
let started = false
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}
function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
function getSnapshot(): CurrentUser {
  return state
}
function setState(next: CurrentUser) {
  state = next
  emit()
}

function resolveRoles(row: AppUserRow | null): UserRole[] {
  const fromArray = (row?.roles ?? []).filter(isUserRole)
  if (fromArray.length > 0) return Array.from(new Set(fromArray))
  if (isUserRole(row?.role)) return [row.role]
  return ['operador']
}

function storageKey(userId: string): string {
  return `${ACTIVE_ROLE_KEY}.${userId}`
}

function initialActiveRole(userId: string, roles: UserRole[]): UserRole {
  if (roles.length <= 1) return roles[0] ?? 'operador'
  try {
    const saved = window.localStorage.getItem(storageKey(userId))
    if (isUserRole(saved) && roles.includes(saved)) return saved
  } catch {
  }
  return roles[0] ?? 'operador'
}

async function load() {
  if (!isSupabaseConfigured()) {
    setState({ ...EMPTY })
    return
  }
  const supabase = getSupabase()
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser()
  if (!authUser) {
    setState({ ...EMPTY })
    return
  }
  const { data } = await supabase
    .from('app_users')
    .select('display_name, role, roles, avatar_url')
    .eq('id', authUser.id)
    .single<AppUserRow>()

  const email = authUser.email ?? ''
  const roles = resolveRoles(data)
  setState({
    name: data?.display_name ?? email.split('@')[0] ?? '',
    email,
    userId: authUser.id,
    role: initialActiveRole(authUser.id, roles),
    roles,
    avatar: data?.avatar_url ?? null,
    loading: false,
  })
}

export function updateCurrentAvatar(url: string | null) {
  setState({ ...state, avatar: url })
}

export function setActiveRole(next: UserRole) {
  if (!state.roles.includes(next) || state.role === next) return
  if (state.userId) {
    try {
      window.localStorage.setItem(storageKey(state.userId), next)
    } catch {
    }
  }
  setState({ ...state, role: next })
}

export function markLoading() {
  setState({ ...EMPTY, loading: true })
}

function ensureStarted() {
  if (started) return
  started = true
  if (!isSupabaseConfigured()) {
    setState({ ...EMPTY })
    return
  }
  getSupabase().auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      setState({ ...EMPTY })
      return
    }
    const newId = session?.user?.id ?? null
    if (newId && newId === state.userId) return
    setState({ ...EMPTY, loading: true })
    void load()
  })
  void load()
}

export function useCurrentUser(): CurrentUser {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  useEffect(() => {
    ensureStarted()
  }, [])
  return snapshot
}
