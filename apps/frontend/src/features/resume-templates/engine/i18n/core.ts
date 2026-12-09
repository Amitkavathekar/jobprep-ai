import { en, type MsgKey } from './en'
import { fill } from './fill'

export type { MsgKey }

export type Locale = 'en' | 'fa'

export const LOCALES: readonly Locale[] = ['en', 'fa'] as const

export const LOCALE_NAME: Record<Locale, string> = { en: 'English', fa: 'فارسی' }
export const LOCALE_CHIP: Record<Locale, string> = { en: 'فا', fa: 'EN' }

export function isLocale(v: unknown): v is Locale {
  return v === 'en' || v === 'fa'
}

export function dirOf(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'fa' ? 'rtl' : 'ltr'
}

const ENGLISH: Partial<Record<MsgKey, string>> = { ...en }

export function registerEnglish(words: Partial<Record<MsgKey, string>>): void {
  Object.assign(ENGLISH, words)
}

export function loadLocale(_locale: Locale): Promise<void> {
  return Promise.resolve()
}

export function isLocaleLoaded(locale: Locale): boolean {
  return locale === 'en'
}

export function labelKey(_locale: Locale, _text: string): MsgKey | undefined {
  return undefined
}

export function persianPack(): null {
  return null
}

export function figure(_locale: Locale, value: string | number): string | number {
  return value
}

export function translate(locale: Locale, key: MsgKey, vars?: Record<string, string | number>): string {
  const text = ENGLISH[key] ?? key
  if (!vars) return text
  return fill(text, vars)
}
