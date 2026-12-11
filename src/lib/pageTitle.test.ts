import { describe, expect, it } from 'vitest'
import { navItems } from '../config/navItems'
import { getTabAccent } from './navigation'
import { getPageTitle } from './pageTitle'

describe('Standalone page title and tab accent', () => {
  it.each([
    ['/account', '帳號資訊'],
    ['/account/', '帳號資訊'],
    ['/files', '檔案管理'],
    ['/account/security', '找不到頁面'],
    ['/unknown', '找不到頁面'],
  ])('%s 的頁面名稱是 %s', (path, title) => {
    expect(getPageTitle(path)).toBe(title)
  })

  it('帳號資訊的頁籤色系是 teal', () => {
    expect(getTabAccent(navItems, '/account')).toBe('teal')
  })
})
