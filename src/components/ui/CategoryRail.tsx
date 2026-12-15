/**
 * Coluna de categorias (estilo Smart TV).
 *
 * É a "separação" visual que organiza o conteúdo: lista fixa à esquerda, com
 * o nome da lista no topo, a opção "todos" e as categorias do provedor — cada
 * uma com a sua contagem. A categoria ativa ganha borda e barra de destaque,
 * então dá para saber de relance onde você está.
 */
import type { ReactNode } from 'react'

export interface RailGroup {
  name: string
  count: number
}

export interface CategoryRailProps {
  /** Rótulo pequeno no topo (ex.: "Categorias", "Suas listas"). */
  title: string
  /** Linha maior abaixo do rótulo (nome da lista/playlist). */
  subtitle?: string
  items: RailGroup[]
  active: string | null
  onSelect: (name: string | null) => void
  allLabel: string
  allCount: number
  /** Conteúdo extra entre o topo e a lista (ex.: seletor de lista). */
  extra?: ReactNode
  className?: string
}

export function CategoryRail({
  title,
  subtitle,
  items,
  active,
  onSelect,
  allLabel,
  allCount,
  extra,
  className = '',
}: CategoryRailProps) {
  return (
    <aside
      className={[
        'flex min-h-0 w-full flex-col rounded-2xl border border-ink-600/60 bg-ink-900/60',
        className,
      ].join(' ')}
    >
      <div className="shrink-0 px-4 pb-2 pt-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/30">{title}</p>
        {subtitle ? <p className="mt-1 truncate text-sm font-semibold text-white/85">{subtitle}</p> : null}
        {extra ? <div className="mt-3">{extra}</div> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <RailRow label={allLabel} count={allCount} active={active === null} onClick={() => onSelect(null)} />
        <div className="my-2 h-px bg-ink-600/60" />
        {items.map((item) => (
          <RailRow
            key={item.name}
            label={item.name}
            count={item.count}
            active={item.name === active}
            onClick={() => onSelect(item.name)}
          />
        ))}
      </div>
    </aside>
  )
}

export function RailRow({
  label,
  count,
  active,
  onClick,
}: {
  label: string
  count?: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-nav
      onClick={onClick}
      className={[
        'mb-1 flex w-full items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition',
        active
          ? 'border-accent/50 bg-ink-700 text-white shadow-[inset_3px_0_0_0_rgb(var(--c-accent))]'
          : 'border-transparent text-white/60 hover:bg-ink-800 hover:text-white',
      ].join(' ')}
    >
      <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug">{label}</span>
      {typeof count === 'number' ? (
        <span
          className={[
            'shrink-0 pt-0.5 text-[11px] tabular-nums',
            active ? 'text-accent-soft' : 'text-white/25',
          ].join(' ')}
        >
          {count}
        </span>
      ) : null}
    </button>
  )
}

/** Pílula de categoria usada nas telas estreitas (mobile). */
export function CategoryChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string
  count?: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-nav
      onClick={onClick}
      className={[
        'shrink-0 rounded-full border px-3 py-1.5 text-xs transition',
        active
          ? 'border-accent/60 bg-accent/15 font-semibold text-accent'
          : 'border-ink-600 text-muted hover:border-ink-600 hover:bg-ink-800 hover:text-white',
      ].join(' ')}
    >
      {label}
      {typeof count === 'number' ? <span className="ml-1 text-white/25">{count}</span> : null}
    </button>
  )
}
