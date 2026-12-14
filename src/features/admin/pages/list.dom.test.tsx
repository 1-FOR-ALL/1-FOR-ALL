// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { USERS_KEY } from '../data/storage'
import { choose, click, location, mainText, mountAdmin, row, rowNames, type } from '../test/mountAdmin'

const search = async (text: string) => {
  await type(document.querySelector<HTMLInputElement>('input[aria-label="搜尋人員"]')!, text)
  await click([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '搜尋')!)
}
const contentTab = (label: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === label)!
const page = (number: number) =>
  document.querySelector<HTMLButtonElement>(`nav[aria-label="分頁"] button[aria-current="page"]`)?.textContent === String(number)

describe('Person list filtering and search', () => {
  it('first visit lists the 16 seed people across 2 pages, starting with 張雅婷', async () => {
    await mountAdmin('/admin/users')
    expect(mainText()).toContain('示範資料：這裡的修改只在後臺生效')
    expect(mainText()).toContain('共 16 人')
    expect(rowNames()).toHaveLength(10)
    const first = row('張雅婷')
    expect(first.textContent).toContain('張雅婷（你）')
    expect([...first.querySelectorAll('td')].slice(1, 5).map((cell) => cell.textContent)).toEqual([
      '管理員',
      '—',
      '系統管理員',
      'yating.chang@company.com',
    ])
    await click(document.querySelector('[aria-label="下一頁"]')!)
    expect(rowNames()).toEqual(['楊淑芬', '許家豪', '謝欣怡', '郭俊傑', '洪詩涵', '曾柏翰'])
  })

  it('falls back to the seed when storage holds corrupt data', async () => {
    localStorage.setItem(USERS_KEY, 'not json')
    await mountAdmin('/admin/users', { keepStorage: true })
    expect(mainText()).toContain('共 16 人')
  })

  it('filters by role and department', async () => {
    await mountAdmin('/admin/users')
    await choose('角色', '員工')
    await choose('部門', '業務部')
    expect(rowNames()).toEqual(['王小明', '林冠宇'])
    expect(mainText()).toContain('共 2 人')
  })

  it.each([
    ['xiaoming', ['王小明']],
    ['業務', ['陳志豪', '王小明', '林冠宇']],
    ['  張雅婷 ', ['張雅婷（你）']],
    ['XIAOMING', ['王小明']],
  ])('search %j', async (text, expected) => {
    await mountAdmin('/admin/users')
    await search(text)
    expect(rowNames()).toEqual(expected)
  })

  it('shows the no-result state and clears the search', async () => {
    await mountAdmin('/admin/users')
    await search('zzz')
    expect(mainText()).toContain('查無符合「zzz」的人員')
    await click([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '清除搜尋')!)
    expect(document.querySelector<HTMLInputElement>('input[aria-label="搜尋人員"]')!.value).toBe('')
    expect(mainText()).toContain('共 16 人')
  })

  it('shows the empty disabled tab and the filters-with-no-result state', async () => {
    const mounted = await mountAdmin('/admin/users')
    await click(contentTab('已停用'))
    expect(location(mounted)).toBe('/admin/users?status=disabled')
    expect(mainText()).toContain('目前沒有已停用的人員')
    await click(contentTab('啟用中'))
    await choose('角色', '管理員')
    await choose('部門', '業務部')
    expect(mainText()).toContain('沒有符合篩選條件的人員')
  })

  it('keeps role, department and search when switching tabs, and goes back to page 1', async () => {
    const mounted = await mountAdmin('/admin/users')
    await click(document.querySelector('[aria-label="下一頁"]')!)
    expect(page(2)).toBe(true)
    await click(contentTab('已停用'))
    await click(contentTab('啟用中'))
    expect(page(1)).toBe(true)

    await choose('部門', '業務部')
    await search('業務專員')
    await click(contentTab('已停用'))
    expect(location(mounted)).toBe('/admin/users?status=disabled')
    expect(document.querySelector('[aria-label="部門"]')?.textContent).toContain('業務部')
    expect(document.querySelector<HTMLInputElement>('input[aria-label="搜尋人員"]')!.value).toBe('業務專員')
    await click(contentTab('啟用中'))
    expect(rowNames()).toEqual(['王小明', '林冠宇'])
  })

  it('opens the add page from 新增人員', async () => {
    const mounted = await mountAdmin('/admin/users')
    await click([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '新增人員')!)
    expect(location(mounted)).toBe('/admin/users/new')
  })
})
