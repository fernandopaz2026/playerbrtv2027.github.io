import type { ReactNode } from 'react'

interface IconButtonProps {
  label: string
  icon: ReactNode
  onClick: () => void
  big?: boolean
  active?: boolean
  className?: string
}

/** Botão circular de ícone, com data-nav para navegação por teclado. */
export function IconButton({ label, icon, onClick, big, active, className = '' }: IconButtonProps) {
  return (
    <button
      type="button"
      data-nav
      title={label}
      aria-label={label}
      onClick={onClick}
      className={[
        'inline-flex items-center justify-center rounded-full text-white/85 transition',
        'hover:bg-white/12 hover:text-white focus-visible:ring-2 focus-visible:ring-accent',
        big ? 'h-12 w-12 bg-white/10' : 'h-9 w-9',
        active ? 'bg-accent/25 text-accent' : '',
        className,
      ].join(' ')}
    >
      {icon}
    </button>
  )
}
