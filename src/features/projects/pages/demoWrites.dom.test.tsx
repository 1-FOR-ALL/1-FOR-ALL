// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, expect, it } from 'vitest'
import { byLabel, byText, click, dialog, pageText, type, visible } from '../../files/test/mountApp'
import { parseSnapshot } from '../projectStore'
import { mountProjects, unmountProjects } from '../test/mountProjects'

/*
 * 示範模式（沒有設定後端網址）的寫入：頁面改成呼叫 projectActions() 之後，
 * 新增、封存、復原、永久刪除、移除成員仍然寫進瀏覽器的 eip.projects.v1（測試裡由記憶體扮演），行為和原本相同。
 * 改設定與邀請成員在 settingsTab.dom.test.tsx、scenarios.dom.test.tsx。
 */

afterEach(() => unmountProjects())

const MANAGER = 8 // 陳志豪
const ADMIN = 1 // 張雅婷
const wait = (ms: number) => act(async () => new Promise<void>((resolve) => setTimeout(resolve, ms)))

it('新增專案：送出時先顯示建立中，完成後專案存進清單，建立者是擁有者', async () => {
  const app = await mountProjects('/projects', MANAGER)
  const before = app.projects.getAll().length
  await click(byText('＋ 新增專案'))
  await type(visible<HTMLInputElement>('input[placeholder="輸入專案名稱"]')[0], '春季展會')
  const [start, end] = [...dialog()!.querySelectorAll<HTMLInputElement>('input[type="date"]')]
  await type(start, '2027-03-01')
  await type(end, '2027-03-31')
  await click(byText('建立'))
  // 示範模式的等待期間不能關閉對話框
  expect(byText('建立中…').hasAttribute('disabled')).toBe(true)
  expect(byText('取消', dialog()!).hasAttribute('disabled')).toBe(true)
  expect(app.projects.getAll()).toHaveLength(before)

  await wait(500)
  expect(dialog()?.getAttribute('aria-label')).toBe('✓ 專案已建立')
  const created = app.projects.getAll().find((project) => project.name === '春季展會')!
  expect(created).toMatchObject({ department: 'sales', startDate: '2027-03-01', endDate: '2027-03-31', createdBy: MANAGER })
  expect(created.members).toEqual([{ userId: MANAGER, role: 'owner' }])
})

it('封存、復原、永久刪除都寫進存檔', async () => {
  const first = await mountProjects('/projects/website-refresh/settings', MANAGER)
  const find = () => first.projects.getAll().find((project) => project.id === 'website-refresh')
  await click(byText('封存專案'))
  await click(byText('封存', dialog()!))
  expect(first.router.state.location.pathname).toBe('/projects')
  expect(find()).toMatchObject({ archivedBy: MANAGER })
  expect(find()!.archivedAt).not.toBeNull()

  await mountProjects('/projects/history', ADMIN, { keep: first })
  await click(byLabel('復原「官網改版」'))
  await click(byText('復原', dialog()!))
  expect(dialog()?.getAttribute('aria-label')).toBe('✓ 專案已復原')
  expect(find()).toMatchObject({ archivedAt: null, archivedBy: null })
  await click(byText('確定'))

  await click(byLabel('刪除「舊官網維護」'))
  await click(byText('永久刪除', dialog()!))
  expect(dialog()?.getAttribute('aria-label')).toBe('✓ 專案已刪除')
  expect(first.projects.getAll().some((project) => project.id === 'old-website')).toBe(false)
})

it('移除成員：確認後成員從專案拿掉，存檔跟著更新', async () => {
  let saved: string | null = null
  const first = await mountProjects('/projects', MANAGER)
  const { createProjectStore } = await import('../projectStore')
  const projects = createProjectStore({ available: () => true, read: () => saved, write: (value) => ((saved = value), true) })
  await mountProjects('/projects/website-refresh/members', MANAGER, { keep: { ...first, projects } })
  const before = projects.getAll().find((project) => project.id === 'website-refresh')!.members.length

  await click(byText('移除'))
  expect(dialog()!.textContent).toContain('將無法再存取此專案')
  await click(byText('確定移除'))
  expect(dialog()).toBeNull()
  expect(pageText()).not.toContain('未知使用者')
  expect(parseSnapshot(saved)!.find((project) => project.id === 'website-refresh')!.members).toHaveLength(before - 1)
})
