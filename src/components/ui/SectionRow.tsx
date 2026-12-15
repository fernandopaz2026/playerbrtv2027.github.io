import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef, type ReactNode } from 'react'

/** Seção horizontal com título e rolagem (mouse, teclado e controle). */
export function SectionRow({
  title,
  action,
  children,
  emptyHint,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  emptyHint?: string
}) {
  const scroller = useRef<HTMLDivElement | null>(null)

  const scrollBy = (direction: 1 | -1) => {
    const element = scroller.current
    if (!element) return
    element.scrollBy({ left: direction * Math.max(320, element.clientWidth * 0.8), behavior: 'smooth' })
  }

  return (
    <section className="animate-fade-in">
      <header className="mb-3 flex items-end justify-between gap-4 px-1">
        <h2 className="text-base font-semibold tracking-tight text-white">{title}</h2>
        <div className="flex items-center gap-2">
          {action}
          <div className="hidden gap-1 md:flex">
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              aria-label="Rolar para a esquerda"
              className="rounded-full border border-ink-600 p-1.5 text-muted transition hover:border-accent/50 hover:text-white"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              aria-label="Rolar para a direita"
              className="rounded-full border border-ink-600 p-1.5 text-muted transition hover:border-accent/50 hover:text-white"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </header>
      {emptyHint ? (
        <p className="px-1 pb-2 text-sm text-muted">{emptyHint}</p>
      ) : (
        <div ref={scroller} className="hscroll no-scrollbar flex gap-3 overflow-x-auto pb-2 pl-1 pr-1">
          {children}
        </div>
      )}
    </section>
  )
}
