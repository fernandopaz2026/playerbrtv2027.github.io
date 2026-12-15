import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useLibrary } from '../../store/library'

const icons = {
  info: Info,
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
}

const tones = {
  info: 'border-accent/30 bg-accent/10 text-accent',
  success: 'border-second/30 bg-second/10 text-second',
  error: 'border-danger/30 bg-danger/10 text-danger',
  warning: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
}

/** Avisos temporários no canto inferior esquerdo (não cobrem o mini player). */
export function ToastHost() {
  const { toasts, dismissToast } = useLibrary()
  if (!toasts.length) return null
  return (
    <div className="pointer-events-none fixed bottom-5 left-5 z-[95] flex w-[min(92vw,420px)] flex-col gap-2">
      {toasts.map((toast) => {
        const Icon = icons[toast.kind]
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-panel animate-slide-up ${tones[toast.kind]}`}
            role="status"
          >
            <Icon size={17} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-snug text-white">{toast.message}</p>
              {toast.detail ? <p className="mt-0.5 text-xs leading-relaxed text-white/60">{toast.detail}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Fechar aviso"
              className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
