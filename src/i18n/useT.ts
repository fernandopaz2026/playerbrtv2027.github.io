import { useCallback } from 'react'
import { useLibrary } from '../store/library'
import { translate, type TKey } from './index'

/** Hook de tradução: usa o idioma salvo nas configurações. */
export function useT() {
  const { settings } = useLibrary()
  return useCallback(
    (key: TKey, vars?: Record<string, string | number>) => translate(settings.language, key, vars),
    [settings.language],
  )
}

export type Translate = ReturnType<typeof useT>
export type { TKey }
