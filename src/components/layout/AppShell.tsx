import { useCallback, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { useKeyboardNav } from '../../hooks/useKeyboardNav'
import { useLibrary } from '../../store/library'
import { AddPlaylistModal } from '../playlists/AddPlaylistModal'
import { ToastHost } from '../ui/ToastHost'
import { Sidebar } from './Sidebar'

export interface ShellContext {
  openAddPlaylist: () => void
}

/**
 * Estrutura da aplicação: barra lateral fixa + área de conteúdo rolável.
 * `Esc` volta uma tela (quando não há modal/player aberto).
 */
export function AppShell() {
  const [addOpen, setAddOpen] = useState(false)
  const navigate = useNavigate()
  const { ready } = useLibrary()

  const handleEscape = useCallback(() => {
    navigate(-1)
  }, [navigate])

  useKeyboardNav({ onEscape: handleEscape, enabled: ready })

  return (
    <div className="relative z-10 flex h-full w-full overflow-hidden">
      <Sidebar onAddPlaylist={() => setAddOpen(true)} />
      <main className="relative flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8">
          {ready ? <Outlet context={{ openAddPlaylist: () => setAddOpen(true) } satisfies ShellContext} /> : <BootScreen />}
        </div>
      </main>

      <AddPlaylistModal open={addOpen} onClose={() => setAddOpen(false)} />
      <ToastHost />
    </div>
  )
}

function BootScreen() {
  return (
    <div className="flex h-[70vh] flex-col items-center justify-center gap-4">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-ink-600 border-t-accent" />
      <p className="text-sm text-muted">Carregando seus dados locais…</p>
    </div>
  )
}
