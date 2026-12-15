import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

/** Campo com rótulo, dica e erro. */
export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string
  hint?: string
  error?: string
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <label className="block" htmlFor={htmlFor}>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-muted">{hint}</span>
      ) : null}
    </label>
  )
}

const fieldClass =
  'w-full rounded-xl border border-ink-600 bg-ink-950/70 px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 outline-none transition focus:border-accent/70 focus:ring-2 focus:ring-accent/25'

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${fieldClass} ${props.className ?? ''}`} />
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${fieldClass} min-h-[110px] font-mono text-xs ${props.className ?? ''}`} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${fieldClass} appearance-none ${props.className ?? ''}`} />
}

/** Interruptor estilo Smart TV. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">{label}</p>
        {description ? <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p> : null}
      </div>
      <button
        type="button"
        data-nav
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={[
          'relative h-7 w-12 shrink-0 rounded-full border transition',
          checked ? 'border-accent/60 bg-accent/80' : 'border-ink-600 bg-ink-700',
          disabled ? 'opacity-50' : '',
        ].join(' ')}
      >
        <span
          className={[
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
            checked ? 'left-6' : 'left-0.5',
          ].join(' ')}
        />
      </button>
    </div>
  )
}

/** Cartão de seção nas configurações. */
export function SettingsCard({
  title,
  description,
  children,
  icon,
}: {
  title: string
  description?: string
  children: ReactNode
  icon?: ReactNode
}) {
  return (
    <section className="surface-soft rounded-2xl p-5">
      <header className="mb-3 flex items-start gap-3">
        {icon ? <div className="mt-0.5 rounded-xl bg-accent/10 p-2 text-accent">{icon}</div> : null}
        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
        </div>
      </header>
      <div className="space-y-1">{children}</div>
    </section>
  )
}
