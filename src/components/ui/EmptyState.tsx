import type { ReactNode } from 'react'

export function EmptyState({
  icon,
  title,
  text,
  action,
  compact,
}: {
  icon: ReactNode
  title: string
  text?: string
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-600/80 bg-ink-900/40 text-center',
        compact ? 'gap-2 p-6' : 'gap-3 p-10',
      ].join(' ')}
    >
      <div className="rounded-2xl bg-ink-800 p-3 text-accent">{icon}</div>
      <h3 className="text-base font-semibold text-white">{title}</h3>
      {text ? <p className="max-w-md text-sm leading-relaxed text-muted">{text}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}
