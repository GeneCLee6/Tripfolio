import { useMemo, useSyncExternalStore } from 'react'
import {
  detectLocale,
  getLocale,
  isLocale,
  setLocale as setCoreLocale,
  subscribeLocale,
  t,
  tp,
  type Locale,
  type MessageKey,
  type MessageParams,
  type PluralKey,
} from '../../shared/i18n/core.ts'

// The browser side of i18n (e10-t02): first-visit detection, the stored choice, <html lang>, and the
// React hooks. t() itself is in shared/i18n/core.ts; the catalogs are registered by the entry
// (shared/i18n/t.ts for the app, share/catalog.ts for the share page).

const STORAGE_KEY = 'tripfolio.locale'

function readStored(storageKey: string): Locale | null {
  try {
    const stored = localStorage.getItem(storageKey)
    return isLocale(stored) ? stored : null
  } catch {
    return null
  }
}

/**
 * `?lang=en` or `?lang=zh-TW` in the address: forces that language and is saved as the choice, so
 * a link (the owner's portfolio) can open the site in a given language
 */
function fromUrl(): Locale | null {
  try {
    const wanted = new URLSearchParams(globalThis.location?.search ?? '').get('lang')
    return isLocale(wanted) ? wanted : null
  } catch {
    return null
  }
}

function save(storageKey: string, locale: Locale): void {
  try {
    localStorage.setItem(storageKey, locale)
  } catch {
    // Storage disabled: the choice lasts for this page only
  }
}

function applyToDocument(locale: Locale): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = locale
}

/**
 * Picks the locale before the first render: `?lang=` in the address (saved as the choice), else the
 * stored choice, else on a first visit the browser's top language (non-Chinese gets English). Keeps
 * <html lang> in step afterwards. `storageKey` lets the share page remember its language separately (DESIGN.md §5.8).
 */
export function initLocale(storageKey: string = STORAGE_KEY): Locale {
  const forced = fromUrl()
  if (forced) save(storageKey, forced)
  const locale = forced ?? readStored(storageKey) ?? detectLocale(globalThis.navigator?.languages)
  setCoreLocale(locale)
  applyToDocument(locale)
  subscribeLocale(applyToDocument)
  return locale
}

/** Switches the interface language and remembers it */
export function setLocale(locale: Locale, storageKey: string = STORAGE_KEY): void {
  save(storageKey, locale)
  setCoreLocale(locale)
}

const subscribe = (listener: () => void) => subscribeLocale(listener)

/** The current locale and its setter; the component re-renders when the language changes */
export function useLocale(): [Locale, (locale: Locale) => void] {
  const locale = useSyncExternalStore(subscribe, getLocale, getLocale)
  return [locale, setLocale]
}

export interface Translate {
  (key: MessageKey, params?: MessageParams): string
  /** Count messages: `t.plural('count.stops', 3)` */
  plural: (key: PluralKey, count: number, params?: MessageParams) => string
  locale: Locale
}

/** t() bound to the current locale; components that use it re-render on a language switch */
export function useT(): Translate {
  const [locale] = useLocale()
  return useMemo(
    () =>
      Object.assign((key: MessageKey, params?: MessageParams) => t(key, params, locale), {
        plural: (key: PluralKey, count: number, params?: MessageParams) =>
          tp(key, count, params, locale),
        locale,
      }),
    [locale],
  )
}
