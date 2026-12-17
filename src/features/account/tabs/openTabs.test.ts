import { describe, expect, it } from 'vitest'
import { EMPTY_TABS, closeTab, parseOpenTabs, sectionOf, sectionTarget, tabsOf, visitTab, type AccountTabsState } from './openTabs'
import { buildAccountTabs } from './topBarTabs'

const open = (...paths: string[]) => paths.reduce<AccountTabsState>((state, path) => visitTab(state, path), EMPTY_TABS)
const summary = (state: AccountTabsState, activeKey: string | null) =>
  buildAccountTabs(state, activeKey).map((tab) => `${tab.label}${tab.closable ? ' (closable)' : ''}${tab.selected ? ' *' : ''}`)

describe('Account top bar tabs', () => {
  it.each([
    ['/account', ['帳號資訊 *']],
    ['/account/profile', ['帳號資訊', '個人資訊 (closable) *']],
    ['/account/profile/edit', ['帳號資訊', '個人資訊 (closable) *']],
    ['/account/security', ['帳號資訊', '密碼與隱私 (closable) *']],
    ['/account/security/password', ['帳號資訊', '密碼與隱私 (closable) *']],
  ])('%s', (path, expected) => {
    expect(summary(open(path), sectionOf(path))).toEqual(expected)
  })

  it('Open both sections: tabs follow opening order', () => {
    const state = open('/account/profile', '/account', '/account/security')
    expect(summary(state, 'security')).toEqual(['帳號資訊', '個人資訊 (closable)', '密碼與隱私 (closable) *'])
  })

  it('Section tab remembers its page', () => {
    const state = open('/account/profile/edit', '/account')
    expect(buildAccountTabs(state, null)[1].path).toBe('/account/profile/edit')
  })

  it('Card reuses an open section tab', () => {
    const state = open('/account/profile/edit', '/account')
    expect(sectionTarget(state, 'profile')).toBe('/account/profile/edit')
    expect(sectionTarget(state, 'security')).toBe('/account/security')
    expect(visitTab(state, '/account/profile/edit').tabs).toHaveLength(1)
  })

  it('Reload keeps tabs: state round-trips through JSON', () => {
    const state = open('/account/profile', '/account/security/password')
    expect(parseOpenTabs(JSON.stringify(state))).toEqual(state)
    expect(parseOpenTabs('{"tabs":[{"key":"security","path":"/account/profile"}]}')).toBeNull()
    expect(parseOpenTabs('nope')).toBeNull()
  })

  it('tabs remember their owner; another user starts empty', () => {
    const owned = visitTab(tabsOf(EMPTY_TABS, 9), '/account/profile/edit')
    expect(owned).toEqual({ userId: 9, tabs: [{ key: 'profile', path: '/account/profile/edit' }] })
    expect(parseOpenTabs(JSON.stringify(owned))).toEqual(owned)
    expect(tabsOf(owned, 9)).toBe(owned)
    expect(tabsOf(owned, 1)).toEqual({ userId: 1, tabs: [] })
    // 舊版存的資料沒有 userId：不屬於任何人
    expect(parseOpenTabs('{"tabs":[{"key":"profile","path":"/account/profile"}]}')?.userId).toBeNull()
  })

  it('home and unknown paths are not sections', () => {
    expect(sectionOf('/account')).toBeNull()
    expect(sectionOf('/account/unknown')).toBeNull()
    expect(sectionOf('/account/profiles')).toBeNull()
    expect(sectionOf('/account/profile/')).toBe('profile')
  })
})

describe('Closing a section tab', () => {
  const state = open('/account/profile/edit', '/account/security')

  it('Close the selected tab goes to the tab on its left', () => {
    expect(closeTab(state, 'security', 'security')).toEqual({
      state: { userId: null, tabs: [state.tabs[0]] },
      navigateTo: '/account/profile/edit',
    })
  })

  it('closing the only selected tab goes to account home', () => {
    expect(closeTab(open('/account/security'), 'security', 'security').navigateTo).toBe('/account')
  })

  it('closing another tab keeps the current page', () => {
    expect(closeTab(state, 'profile', 'security')).toEqual({ state: { userId: null, tabs: [state.tabs[1]] }, navigateTo: null })
  })
})
