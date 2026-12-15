/** Utilitários de formatação e normalização de texto. */

export function uid(prefix = 'id'): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}_${rnd}`
}

/** Remove acentos e baixa a caixa — usado em buscas e mapeamento de EPG. */
export function normText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Forma compacta para comparar nomes de canais entre M3U e EPG. */
export function channelKeyFromName(name: string): string {
  return normText(name).replace(/\s+/g, '')
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '--:--'
  const s = Math.floor(totalSeconds % 60)
  const m = Math.floor((totalSeconds / 60) % 60)
  const h = Math.floor(totalSeconds / 3600)
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`
}

export function formatTime(ts: number, locale = 'pt-BR'): string {
  return new Date(ts).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
}

export function formatDate(ts: number, locale = 'pt-BR'): string {
  return new Date(ts).toLocaleDateString(locale, { day: '2-digit', month: 'short' })
}

export function formatDateTime(ts: number, locale = 'pt-BR'): string {
  return new Date(ts).toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatRelative(ts: number, locale = 'pt-BR'): string {
  const diff = Date.now() - ts
  const min = Math.round(diff / 60000)
  if (min < 1) return locale === 'en' ? 'just now' : locale === 'es' ? 'ahora' : 'agora'
  if (min < 60) return locale === 'en' ? `${min} min ago` : locale === 'es' ? `hace ${min} min` : `há ${min} min`
  const hours = Math.round(min / 60)
  if (hours < 24) return locale === 'en' ? `${hours} h ago` : locale === 'es' ? `hace ${hours} h` : `há ${hours} h`
  const days = Math.round(hours / 24)
  if (days < 30) return locale === 'en' ? `${days} d ago` : locale === 'es' ? `hace ${days} d` : `há ${days} d`
  return formatDate(ts, locale)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function formatExpiry(epochSeconds?: number): string | null {
  if (!epochSeconds || epochSeconds <= 0) return null
  return formatDate(epochSeconds * 1000)
}

/** Palavras-chave usadas no filtro/pin de conteúdo adulto. */
const ADULT_WORDS = [
  'adult',
  'adulto',
  'xxx',
  'porn',
  'erotic',
  'erotico',
  'erótico',
  'sex',
  'sexy',
  '18+',
  'hot',
  'brazzers',
  'playboy',
  'hentai',
  'sensual',
  'onlyfans',
]

export function isAdultText(value: string | undefined | null): boolean {
  if (!value) return false
  const n = ` ${normText(value)} `
  return ADULT_WORDS.some((w) => n.includes(` ${w} `) || n.includes(w))
}

/** Extrai ano de um título ou de um campo de metadados. */
export function parseYear(value?: string | number | null): number | undefined {
  if (typeof value === 'number' && value > 1900 && value < 2200) return value
  if (!value) return undefined
  const m = String(value).match(/\b(19\d{2}|20\d{2})\b/)
  return m ? Number(m[1]) : undefined
}

export function prettyGroup(group?: string): string {
  if (!group) return 'Sem categoria'
  return group
    .replace(/[_|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase())
    .trim()
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
