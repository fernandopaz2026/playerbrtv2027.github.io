import {
  CalendarClock,
  Clapperboard,
  Film,
  Heart,
  History,
  Home,
  Plus,
  RefreshCw,
  Settings,
  Tv,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useLibrary } from '../../store/library'
import { isResumable } from '../../lib/history'
import { useT } from '../../i18n/useT'
import type { TKey } from '../../i18n'

const items: Array<{ to: string; labelKey: TKey; icon: typeof Home; end?: boolean }> = [
  { to: '/', labelKey: 'nav.home', icon: Home, end: true },
  { to: '/live', labelKey: 'nav.live', icon: Tv },
  { to: '/movies', labelKey: 'nav.movies', icon: Film },
  { to: '/series', labelKey: 'nav.series', icon: Clapperboard },
  { to: '/favorites', labelKey: 'nav.favorites', icon: Heart },
  { to: '/continue', labelKey: 'nav.continue', icon: History },
  { to: '/epg', labelKey: 'nav.epg', icon: CalendarClock },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings },
]

export function Sidebar({ onAddPlaylist }: { onAddPlaylist: () => void }) {
  const { playlists, syncing, syncAll, settings } = useLibrary()
  const t = useT()
  const syncingAll = syncing.length > 0

  return (
    <aside className="relative z-20 flex h-full w-[84px] shrink-0 flex-col border-r border-ink-600/60 bg-ink-900/70 px-2 py-4 backdrop-blur-xl lg:w-[236px] lg:px-3">
      <div className="mb-6 flex items-center gap-2.5 px-1.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-ink-950 shadow-glow">
          <Tv size={18} />
        </div>
        <div className="hidden min-w-0 lg:block">
          <p className="truncate text-sm font-bold tracking-tight text-white">{t('app.name')}</p>
          <p className="truncate text-[10px] uppercase tracking-widest text-muted">{t('app.tagline')}</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto no-scrollbar">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              data-nav
              title={t(item.labelKey)}
              className={({ isActive }) =>
                [
                  'group relative flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-accent/12 text-white shadow-[inset_0_0_0_1px_rgb(var(--c-accent)/0.35)]'
                    : 'text-muted hover:bg-ink-800 hover:text-white',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={[
                      'absolute left-0 top-1/2 h-6 -translate-y-1/2 rounded-r-full bg-accent transition-all',
                      isActive ? 'w-[3px] opacity-100' : 'w-0 opacity-0',
                    ].join(' ')}
                  />
                  <Icon size={19} className={isActive ? 'text-accent' : ''} />
                  <span className="hidden truncate lg:block">{t(item.labelKey)}</span>
                  {item.to === '/continue' ? <ContinueBadge /> : null}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="mt-3 space-y-2 border-t border-ink-600/60 pt-3">
        <button
          type="button"
          data-nav
          onClick={onAddPlaylist}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent/10 px-2.5 py-2.5 text-xs font-semibold text-accent transition hover:bg-accent/20"
          title={t('nav.addPlaylist')}
        >
          <Plus size={16} />
          <span className="hidden lg:inline">{t('nav.addPlaylist')}</span>
        </button>

        {playlists.length > 0 ? (
          <button
            type="button"
            data-nav
            onClick={() => void syncAll()}
            disabled={syncingAll}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-[11px] text-muted transition hover:bg-ink-800 hover:text-white disabled:opacity-50"
            title={t('playlist.refreshAll')}
          >
            <RefreshCw size={14} className={syncingAll ? 'animate-spin' : ''} />
            <span className="hidden lg:inline">
              {syncingAll ? t('common.loading') : t('playlist.refreshAll')}
            </span>
          </button>
        ) : null}

        <p className="hidden px-1 text-[10px] leading-relaxed text-white/25 lg:block">
          {settings.showKeyHints ? t('settings.keyboardDesc') : ''}
        </p>
      </div>
    </aside>
  )
}

function ContinueBadge() {
  const { history } = useLibrary()
  const count = history.filter(isResumable).length
  if (!count) return null
  return (
    <span className="ml-auto hidden rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold text-accent lg:inline">
      {count}
    </span>
  )
}
