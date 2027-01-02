import { expect, test } from 'vitest'
import { mockUsers } from '../../mocks/users.ts'
import { visibleProjects } from './api.ts'
import { getProjectStore } from './projectStore.ts'

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const ids = (id: number) => visibleProjects(user(id)).map((project) => project.id)

// spectra-scenario: project-files / 檔案管理只顯示使用者看得到的專案 / 示範資料下各使用者在專案檔案區看到的專案卡
test('示範資料下各使用者看得到的專案', () => {
  // 使用者、看得到 Q4 行銷活動、看得到辦公室搬遷；已封存的 Q3 財報整理誰都看不到
  const rows: [number, boolean, boolean][] = [
    [1, true, true],
    [11, true, false],
    [10, true, false],
    [3, false, true],
  ]
  for (const [id, q4, office] of rows) {
    expect(ids(id).includes('q4-campaign'), `使用者 ${id} 的 Q4 行銷活動`).toBe(q4)
    expect(ids(id).includes('office-move'), `使用者 ${id} 的辦公室搬遷`).toBe(office)
    expect(ids(id).includes('q3-report'), `使用者 ${id} 的 Q3 財報整理`).toBe(false)
  }
})

// spectra-scenario: project-files / 成員只看到自己的專案
test('黃怡君只看到自己是成員的三個專案', () => {
  expect(visibleProjects(user(3)).map((project) => project.name)).toEqual(['新人到職流程', '辦公室搬遷', '員工旅遊規劃'])
})

test('管理員看到全部未封存的專案', () => {
  expect(ids(1).length).toBe(13)
})

// spectra-scenario: project-files / 封存後檔案不再顯示
// spectra-scenario: project-files / 復原後檔案回來
test('封存後從清單消失，復原後回來', () => {
  const store = getProjectStore()
  expect(store.archive(user(11), 'q4-campaign').ok).toBe(true)
  expect(ids(10).includes('q4-campaign')).toBe(false)
  expect(ids(1).includes('q4-campaign')).toBe(false)
  expect(store.restore(user(1), 'q4-campaign').ok).toBe(true)
  expect(ids(10).includes('q4-campaign')).toBe(true)
})
