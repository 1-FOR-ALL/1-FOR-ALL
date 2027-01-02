import { describe, expect, it } from 'vitest'
import type { UserDraft } from '../data/types'
import {
  closeTab,
  EMPTY_TABS,
  openTab,
  parseTabsState,
  serializeTabsState,
  setTabDraft,
  tabIdFromPath,
  tabPath,
  type AdminTabsState,
} from './openTabs'

const draft: UserDraft = { name: '周子涵', email: '', role: '', department: '', jobTitle: '', phone: '', employeeNo: '' }
const ids = (state: AdminTabsState) => state.tabs.map((tab) => tab.id)

describe('Closable top bar tabs with drafts: tab state', () => {
  it('maps paths to pages', () => {
    expect(tabIdFromPath('/admin/users')).toBe('list')
    expect(tabIdFromPath('/admin/users/')).toBe('list')
    expect(tabIdFromPath('/admin/users/new')).toBe('new')
    expect(tabIdFromPath('/admin/users/9')).toBe('edit:9')
    expect(tabIdFromPath('/admin/users/abc')).toBeNull()
    expect(tabIdFromPath('/admin/users/09')).toBeNull()
    expect(tabIdFromPath('/admin')).toBeNull()
    expect(tabPath('new')).toBe('/admin/users/new')
    expect(tabPath('edit:9')).toBe('/admin/users/9')
  })

  it('follows the tab opening rules: one add tab, one tab per person, in opening order', () => {
    let state = openTab(EMPTY_TABS, 'new')
    state = openTab(state, 'new')
    expect(ids(state)).toEqual(['new'])
    state = openTab(state, 'edit:9')
    state = openTab(state, 'edit:10')
    state = openTab(state, 'edit:9')
    expect(ids(state)).toEqual(['new', 'edit:9', 'edit:10'])
  })

  it('closes a tab and keeps the order of the others', () => {
    const state = ['new', 'edit:9', 'edit:10'].reduce((acc, id) => openTab(acc, id as 'new'), EMPTY_TABS)
    expect(ids(closeTab(state, 'edit:9'))).toEqual(['new', 'edit:10'])
    expect(closeTab(state, 'edit:3')).toBe(state)
  })

  it('stores a draft only on an open tab', () => {
    const state = openTab(EMPTY_TABS, 'new')
    const next = setTabDraft(state, 'new', draft, true)
    expect(next.tabs[0]).toEqual({ id: 'new', draft, dirty: true })
    expect(setTabDraft(closeTab(next, 'new'), 'new', draft, true).tabs).toEqual([])
  })

  it('round-trips through JSON and falls back to no tabs on invalid data', () => {
    const state = setTabDraft(openTab(openTab(EMPTY_TABS, 'new'), 'edit:9'), 'new', draft, true)
    expect(parseTabsState(serializeTabsState(state, 1), 1)).toEqual(state)
    for (const raw of [
      null,
      'not json',
      JSON.stringify({ version: 2, tabs: [] }),
      JSON.stringify({ version: 1, tabs: [{ id: 'edit:abc', dirty: false }] }),
      JSON.stringify({ version: 1, tabs: [{ id: 'new' }] }),
      JSON.stringify({ version: 1, tabs: [{ id: 'new', dirty: true, draft: { name: 1 } }] }),
      JSON.stringify({
        version: 1,
        tabs: [
          { id: 'new', dirty: false },
          { id: 'new', dirty: false },
        ],
      }),
    ]) {
      expect(parseTabsState(raw && raw.startsWith('{') ? JSON.stringify({ ...JSON.parse(raw), owner: 1 }) : raw, 1)).toEqual(EMPTY_TABS)
    }
  })

  it('keeps drafts saved before 員工編號 existed and fills employeeNo with an empty string', () => {
    const oldDraft: Omit<UserDraft, 'employeeNo'> = { name: '周子涵', email: '', role: '', department: '', jobTitle: '', phone: '' }
    const raw = JSON.stringify({ version: 1, owner: 1, tabs: [{ id: 'new', dirty: true, draft: oldDraft, base: oldDraft }] })
    const parsed = parseTabsState(raw, 1)
    expect(parsed.tabs).toHaveLength(1)
    expect(parsed.tabs[0].draft).toEqual({ ...oldDraft, employeeNo: '' })
    expect(parsed.tabs[0].base).toEqual({ ...oldDraft, employeeNo: '' })
  })

  it('rejects a draft whose employeeNo is not a string', () => {
    const raw = JSON.stringify({ version: 1, owner: 1, tabs: [{ id: 'new', dirty: true, draft: { ...draft, employeeNo: 5 } }] })
    expect(parseTabsState(raw, 1)).toEqual(EMPTY_TABS)
  })

  // spectra-scenario: admin-user-accounts / Another user signs in in the same browser tab
  it('stored tabs belong to the user who opened them; tabs without a user belong to no one', () => {
    const state = setTabDraft(openTab(EMPTY_TABS, 'edit:9', 'u9'), 'edit:9', draft, true)
    expect(parseTabsState(serializeTabsState(state, 1), 2)).toEqual(EMPTY_TABS)
    expect(parseTabsState(JSON.stringify(state), 1)).toEqual(EMPTY_TABS)
    expect(parseTabsState(JSON.stringify({ ...state, owner: '1' }), 1)).toEqual(EMPTY_TABS)
  })
})
