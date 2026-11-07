'use client'

import { forwardRef, useImperativeHandle, useState } from 'react'

export type CursorTooltipHandle = {
  show: (text: string, e: { clientX: number; clientY: number }) => void
  hide: () => void
}

export const CursorTooltip = forwardRef<CursorTooltipHandle>(function CursorTooltip(_props, ref) {
  const [state, setState] = useState<{ text: string; x: number; y: number } | null>(null)

  useImperativeHandle(
    ref,
    () => ({
      show: (text, e) => {
        if (!text) return
        const vw = typeof window !== 'undefined' ? window.innerWidth : 9999
        const vh = typeof window !== 'undefined' ? window.innerHeight : 9999
        const x = Math.max(8, Math.min(e.clientX + 14, vw - 300))
        const y = Math.max(8, Math.min(e.clientY + 18, vh - 60))
        setState({ text, x, y })
      },
      hide: () => setState(null),
    }),
    [],
  )

  if (!state) return null
  return (
    <div
      className='pointer-events-none fixed z-[9999] max-w-[280px] rounded-md bg-[#2a3547] px-2.5 py-1.5 text-xs font-medium leading-snug text-white shadow-lg ring-1 ring-black/10'
      style={{ left: state.x, top: state.y }}>
      {state.text}
    </div>
  )
})
