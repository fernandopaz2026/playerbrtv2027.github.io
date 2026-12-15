import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  /** Desativa o fechamento por clique no fundo (formulários em andamento). */
  locked?: boolean
}

/**
 * Diálogo acessível: Esc fecha, clique no fundo fecha, foco entra no painel
 * e a navegação por setas fica restrita ao modal (data-nav-scope).
 */
export function Modal({ open, onClose, title, subtitle, children, footer, wide, locked }: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      const first = panelRef.current?.querySelector<HTMLElement>('[data-nav]')
      first?.focus()
    }, 60)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !locked) {
        event.preventDefault()
        onClose()
      }
    }
    const onAppEscape = () => {
      if (!locked) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('app:escape', onAppEscape)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('app:escape', onAppEscape)
    }
  }, [locked, onClose, open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-fade-in"
        onClick={() => {
          if (!locked) onClose()
        }}
      />
      <div
        ref={panelRef}
        data-nav-scope
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={[
          'relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-3xl border border-ink-600/80 bg-ink-900/95 p-6 shadow-panel animate-scale-in',
          wide ? 'max-w-3xl' : 'max-w-lg',
        ].join(' ')}
      >
        {title ? (
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
              {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
            </div>
            <button
              type="button"
              data-nav
              onClick={onClose}
              aria-label="Fechar"
              className="rounded-full p-2 text-muted transition hover:bg-ink-700 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>
        ) : null}
        {children}
        {footer ? <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  )
}
