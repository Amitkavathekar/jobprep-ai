import { useCallback } from 'react'
import { translate, type Locale, type MsgKey } from './core'

export {
  LOCALES,
  LOCALE_NAME,
  LOCALE_CHIP,
  dirOf,
  figure,
  isLocale,
  isLocaleLoaded,
  loadLocale,
  persianPack,
  translate,
  type Locale,
  type MsgKey,
} from './core'

export function useT() {
  const locale: Locale = 'en'
  return useCallback(
    (key: MsgKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [],
  )
}

export function useLocale(): Locale {
  return 'en'
}

export function t(key: MsgKey, vars?: Record<string, string | number>): string {
  return translate('en', key, vars)
}
