import type { HistoryEntry } from '../types'

/**
 * Um item aparece em "Continuar assistindo" quando tem posição salva
 * suficiente para valer a retomada e ainda não chegou ao fim.
 */
export function isResumable(entry: HistoryEntry): boolean {
  if (entry.kind !== 'movie' && entry.kind !== 'episode') return false
  if (!entry.streamUrl) return false
  if (entry.position < 10) return false
  if (entry.duration > 0 && entry.position > entry.duration - 8) return false
  return true
}

/** Progresso 0..1 do histórico. */
export function historyProgress(entry: HistoryEntry): number {
  if (!entry.duration) return 0
  return Math.min(1, Math.max(0, entry.position / entry.duration))
}
