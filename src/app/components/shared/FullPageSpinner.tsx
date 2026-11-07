import { Icon } from '@iconify/react'

export function FullPageSpinner() {
  return (
    <div
      className='min-h-screen w-full flex items-center justify-center bg-background'
      aria-busy='true'
      aria-live='polite'>
      <Icon
        icon='tabler:loader-2'
        height={40}
        width={40}
        className='text-primary animate-spin'
      />
    </div>
  )
}

export default FullPageSpinner
