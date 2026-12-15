import type { KeyboardEvent, ReactNode } from 'react'

interface NavCardProps {
  onActivate: () => void
  children: ReactNode
  className?: string
  label?: string
  /** Marca o primeiro item focado da tela. */
  priority?: boolean
  as?: 'div' | 'li'
  disabled?: boolean
}

/**
 * Cartão clicável acessível por teclado.
 *
 * Usa div + role="button" (e não <button>) porque dentro do cartão existem
 * outros botões (favorito, menu) — botão dentro de botão é inválido.
 */
export function NavCard({ onActivate, children, className = '', label, priority, as = 'div', disabled }: NavCardProps) {
  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      if (!disabled) onActivate()
    }
  }

  const Tag = as as 'div'

  return (
    <Tag
      data-nav={disabled ? undefined : true}
      data-nav-priority={priority ? 'first' : undefined}
      role={disabled ? undefined : 'button'}
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      onClick={() => {
        if (!disabled) onActivate()
      }}
      onKeyDown={handleKey}
      className={className}
    >
      {children}
    </Tag>
  )
}
