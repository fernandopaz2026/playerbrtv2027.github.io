import { History, Play, RotateCcw, Trash2, Tv } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { formatDuration } from '../lib/format'
import { isResumable } from '../lib/history'
import { historyToMedia } from '../lib/streams'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'

export function ContinueWatching() {
  const { history, removeHistory, clearHistoryAll } = useLibrary()
  const { play } = usePlayer()
  const t = useT()
  const navigate = useNavigate()

  const items = useMemo(() => history.filter(isResumable), [history])

  const lastChannel = history.find((entry) => entry.kind === 'channel')

  return (
    <div>
      <PageHeader
        title={t('continue.title')}
        subtitle={`${items.length} ${t('common.results')}`}
        actions={
          history.length ? (
            <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => void clearHistoryAll()}>
              <Trash2 size={14} /> {t('settings.clearHistory')}
            </button>
          ) : null
        }
      />

      {!items.length ? (
        <EmptyState
          icon={<History size={20} />}
          title={t('continue.empty')}
          text={t('continue.emptyText')}
          action={
            <div className="flex gap-2">
              <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => navigate('/movies')}>
                {t('nav.movies')}
              </button>
              <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => navigate('/series')}>
                {t('nav.series')}
              </button>
            </div>
          }
        />
      ) : (
        <div className="space-y-2.5">
          {lastChannel ? (
            <button
              type="button"
              data-nav
              onClick={() => play(historyToMedia(lastChannel))}
              className="flex w-full items-center gap-3 rounded-xl border border-accent/25 bg-accent/5 p-3 text-left transition hover:border-accent/50"
            >
              <span className="rounded-lg bg-accent/15 p-2 text-accent">
                <Tv size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] uppercase tracking-wider text-accent">{t('continue.lastChannel')}</span>
                <span className="block truncate text-sm font-medium text-white">{lastChannel.title}</span>
              </span>
              <Play size={16} className="text-accent" />
            </button>
          ) : null}

          {items.map((entry) => {
            const progress = entry.duration ? Math.min(1, entry.position / entry.duration) : 0
            const remaining = entry.duration ? Math.max(0, entry.duration - entry.position) : 0
            return (
              <div
                key={entry.key}
                className="flex flex-col gap-3 rounded-xl border border-ink-600/60 bg-ink-900/50 p-3 sm:flex-row sm:items-center"
              >
                <div className="relative h-24 w-full shrink-0 overflow-hidden rounded-lg bg-ink-800 sm:h-20 sm:w-36">
                  {entry.artwork ? (
                    <img src={entry.artwork} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-white/20">
                      <History size={20} />
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
                    <div className="h-full bg-accent" style={{ width: `${Math.max(2, progress * 100)}%` }} />
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{entry.title}</p>
                  <p className="truncate text-xs text-muted">{entry.subtitle}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    {t('continue.progress', { percent: Math.round(progress * 100) })}
                    {remaining ? ` · ${t('continue.remaining', { time: formatDuration(remaining) })}` : ''}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    data-nav
                    className="btn btn-primary text-xs"
                    onClick={() => play(historyToMedia(entry), { position: entry.position })}
                  >
                    <Play size={14} fill="currentColor" /> {t('continue.resume')}
                  </button>
                  <button
                    type="button"
                    data-nav
                    className="btn btn-ghost text-xs"
                    onClick={() => play(historyToMedia(entry), { position: 0 })}
                  >
                    <RotateCcw size={14} /> {t('continue.restart')}
                  </button>
                  <button
                    type="button"
                    data-nav
                    aria-label={t('continue.remove')}
                    title={t('continue.remove')}
                    className="btn btn-ghost text-xs text-danger/80"
                    onClick={() => void removeHistory(entry.key)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
