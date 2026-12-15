import { Clock, Heart, Play } from 'lucide-react'
import type { ReactNode } from 'react'
import { NavCard } from './NavCard'

interface PosterCardProps {
  title: string
  subtitle?: string
  artwork?: string
  progress?: number
  badge?: string
  favorite?: boolean
  onToggleFavorite?: () => void
  onActivate: () => void
  priority?: boolean
  kindLabel?: string
}

/** Pôster 2:3 usado em Filmes, Séries, Favoritos e Início. */
export function PosterCard({
  title,
  subtitle,
  artwork,
  progress,
  badge,
  favorite,
  onToggleFavorite,
  onActivate,
  priority,
  kindLabel,
}: PosterCardProps) {
  return (
    <NavCard
      onActivate={onActivate}
      label={`${kindLabel ? `${kindLabel}: ` : ''}${title}`}
      priority={priority}
      className="nav-card group relative w-full shrink-0 cursor-pointer overflow-hidden rounded-xl bg-ink-800 text-left focus:outline-none"
    >
      <div className="nav-shell relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-ink-600/70 transition">
        {artwork ? (
          <img
            src={artwork}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            onError={(event) => {
              ;(event.currentTarget as HTMLImageElement).style.display = 'none'
            }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-ink-700 to-ink-900">
            <span className="px-3 text-center text-2xl font-bold tracking-wide text-white/30">{initials(title)}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/10 to-transparent opacity-90" />

        {badge ? (
          <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white/85 backdrop-blur">
            {badge}
          </span>
        ) : null}

        {onToggleFavorite ? (
          <button
            type="button"
            data-nav
            aria-label={favorite ? 'Remover dos favoritos' : 'Favoritar'}
            onClick={(event) => {
              event.stopPropagation()
              onToggleFavorite()
            }}
            onKeyDown={(event) => event.stopPropagation()}
            className={[
              'absolute right-2 top-2 rounded-full p-1.5 backdrop-blur transition',
              favorite ? 'bg-danger/90 text-white' : 'bg-black/50 text-white/70 hover:bg-black/80 hover:text-white',
            ].join(' ')}
          >
            <Heart size={14} fill={favorite ? 'currentColor' : 'none'} />
          </button>
        ) : null}

        <div className="absolute inset-x-0 bottom-0 p-3">
          <p className="line-clamp-2 text-sm font-semibold leading-tight text-white drop-shadow">{title}</p>
          {subtitle ? <p className="mt-0.5 truncate text-[11px] text-white/60">{subtitle}</p> : null}
        </div>

        {typeof progress === 'number' && progress > 0 ? (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
            <div className="h-full bg-accent" style={{ width: `${Math.min(100, Math.max(2, progress * 100))}%` }} />
          </div>
        ) : null}

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          <span className="rounded-full bg-accent/90 p-3 text-ink-950 shadow-glow">
            <Play size={18} fill="currentColor" />
          </span>
        </div>
      </div>
    </NavCard>
  )
}

function initials(value: string): string {
  return value
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

interface ChannelTileProps {
  name: string
  logo?: string
  number?: string
  nowTitle?: string
  favorite?: boolean
  onToggleFavorite?: () => void
  onActivate: () => void
  priority?: boolean
  progress?: ReactNode
  catchup?: boolean
}

/** Cartão horizontal de canal usado em TV ao vivo e na Início. */
export function ChannelTile({
  name,
  logo,
  number,
  nowTitle,
  favorite,
  onToggleFavorite,
  onActivate,
  priority,
  catchup,
}: ChannelTileProps) {
  return (
    <NavCard
      onActivate={onActivate}
      priority={priority}
      label={name}
      className="nav-card group flex w-full shrink-0 cursor-pointer items-center gap-3 rounded-xl border border-ink-600/60 bg-ink-800/70 p-2.5 text-left transition hover:border-accent/40"
    >
      <div className="nav-shell flex min-w-0 flex-1 items-center gap-3 rounded-lg">
        <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink-700">
          {logo ? (
            <img
              src={logo}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain p-1"
              onError={(event) => {
                ;(event.currentTarget as HTMLImageElement).style.display = 'none'
              }}
            />
          ) : (
            <span className="text-lg font-bold text-white/35">{initials(name)}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {number ? <span className="text-[10px] font-semibold tabular-nums text-accent/80">{number}</span> : null}
            <p className="truncate text-sm font-semibold text-white">{name}</p>
          </div>
          <p className="truncate text-[11px] text-muted">{nowTitle || ' '}</p>
        </div>
        {catchup ? (
          <span className="shrink-0 rounded-md bg-white/5 p-1 text-white/40" title="Catch-up">
            <Clock size={13} />
          </span>
        ) : null}
      </div>
      {onToggleFavorite ? (
        <button
          type="button"
          data-nav
          aria-label={favorite ? 'Remover dos favoritos' : 'Favoritar'}
          onClick={(event) => {
            event.stopPropagation()
            onToggleFavorite()
          }}
          onKeyDown={(event) => event.stopPropagation()}
          className={[
            'shrink-0 rounded-full p-1.5 transition',
            favorite ? 'text-danger' : 'text-white/25 hover:text-white/70',
          ].join(' ')}
        >
          <Heart size={15} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      ) : null}
    </NavCard>
  )
}
