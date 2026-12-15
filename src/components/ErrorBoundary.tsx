import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Última linha de defesa: se uma tela quebrar, o app mostra uma mensagem
 * legível em vez de uma página em branco.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro na interface', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full min-h-screen items-center justify-center bg-ink-950 p-6">
          <div className="max-w-lg rounded-2xl border border-ink-600 bg-ink-900 p-6 text-center">
            <h1 className="text-lg font-semibold text-white">Algo deu errado nesta tela</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Seus dados locais continuam salvos. Recarregue o aplicativo para continuar.
            </p>
            <pre className="mt-4 max-h-40 overflow-auto rounded-lg bg-black/40 p-3 text-left text-[11px] leading-relaxed text-danger/90">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-ink-950"
            >
              Recarregar
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
