import { afterEach, describe, expect, it, vi } from 'vitest'
import { getLocale, setLocale as setCoreLocale } from '../../shared/i18n/core.ts'
import { initLocale } from '../../src/lib/i18n.ts'

// The first language: ?lang= in the address (saved as the choice), else the stored choice, else
// the browser's top language. Node has no location or storage, so both are stubbed.

function stubBrowser(search: string, stored: Record<string, string> = {}, languages = ['en-AU']) {
  const store = new Map(Object.entries(stored))
  vi.stubGlobal('location', { search })
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  })
  vi.stubGlobal('navigator', { languages })
  return store
}

afterEach(() => {
  vi.unstubAllGlobals()
  setCoreLocale('zh-TW')
})

describe('initLocale()', () => {
  it('takes ?lang= from the address and saves it as the choice', () => {
    const store = stubBrowser('?lang=en', { 'tripfolio.locale': 'zh-TW' }, ['zh-TW'])
    expect(initLocale()).toBe('en')
    expect(getLocale()).toBe('en')
    expect(store.get('tripfolio.locale')).toBe('en')
  })

  it('ignores an unknown ?lang= and falls back to the stored choice', () => {
    stubBrowser('?lang=fr', { 'tripfolio.locale': 'zh-TW' })
    expect(initLocale()).toBe('zh-TW')
  })

  it('follows the browser’s top language on a first visit', () => {
    stubBrowser('', {}, ['zh-HK', 'en'])
    expect(initLocale()).toBe('zh-TW')
    stubBrowser('', {}, ['en-AU', 'zh-TW'])
    expect(initLocale()).toBe('en')
  })
})
