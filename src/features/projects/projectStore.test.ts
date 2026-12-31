import { expect, test } from 'vitest'
import { mockUsers } from '../../mocks/users.ts'
import { departmentProjects, getProjects, projectName, projectPath } from './api.ts'
import { createProjectStore as createRawStore, getProjectStore, parseSnapshot, SAVE_FAILED, type ProjectStorage } from './projectStore.ts'
import { createSeedProjects } from './seed.ts'
import type { ProjectChange } from './store.ts'
import type { Project, ProjectFormErrors, ProjectFormValues } from './types.ts'

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const admin = user(1)
const salesManager = user(8)
const hrManager = user(2)
const ids = (projects: readonly Project[]) => projects.map((project) => project.id)
const values = (name: string): ProjectFormValues => ({
  name,
  department: 'sales',
  description: '',
  startDate: '2027-03-01',
  endDate: '2027-03-31',
})

/** 寫入結果的寬鬆型別：這些測試直接讀成功或失敗兩邊的欄位（從 node:test 搬過來，斷言不變） */
type Loose = { ok: boolean; projects: Project[]; project: Project; error: string; fields: ProjectFormErrors }
const loose =
  <A extends unknown[]>(fn: (...args: A) => ProjectChange) =>
  (...args: A) =>
    fn(...args) as unknown as Loose

type FakeStorage = ProjectStorage & { state: { value: string | null; blocked: boolean; full: boolean; writes: number } }

/** 和 createProjectStore 相同，只是寫入結果用寬鬆型別 */
function createProjectStore(storage: ProjectStorage) {
  const store = createRawStore(storage)
  return {
    ...store,
    create: loose(store.create),
    update: loose(store.update),
    archive: loose(store.archive),
    restore: loose(store.restore),
    remove: loose(store.remove),
    addMembers: loose(store.addMembers),
    removeMember: loose(store.removeMember),
  }
}

/** 假的 localStorage：可以切換成封鎖（讀寫都丟 SecurityError）或寫入失敗（setItem 丟 QuotaExceededError） */
function fakeStorage(initial: string | null = null): FakeStorage {
  const state: FakeStorage['state'] = { value: initial, blocked: false, full: false, writes: 0 }
  return {
    state,
    available: () => !state.blocked,
    read: () => (state.blocked ? null : state.value),
    write(value: string) {
      if (state.blocked || state.full) return false
      state.value = value
      state.writes += 1
      return true
    },
  }
}

const stored = (storage: FakeStorage) => parseSnapshot(storage.state.value)!

// spectra-scenario: project-directory / 第一次造訪載入種子資料
test('種子資料：包含 #17、#19 的 12 個 id，每個專案正好一位擁有者，成員都存在', () => {
  const seed = createSeedProjects()
  expect(seed.length).toBe(15)
  for (const id of [
    'website-refresh',
    'sales-materials',
    'onboarding',
    'year-end',
    'campaign',
    'system-upgrade',
    'q4-campaign',
    'eip-revamp',
    'budget-2027',
    'alpha-launch',
    'cs-system',
    'office-move',
  ]) {
    expect(ids(seed).includes(id), id).toBeTruthy()
  }
  for (const project of seed) {
    expect(project.members.filter((member) => member.role === 'owner').length, project.id).toBe(1)
    expect(
      project.members.every((member) => user(member.userId)?.role !== 'admin' && user(member.userId)),
      project.id,
    ).toBeTruthy()
    expect(new Set(project.members.map((member) => member.userId)).size, project.id).toBe(project.members.length)
  }
  expect(
    seed.find((project) => project.id === 'website-refresh')!.members.some((member) => member.userId === 12),
    '有跨部門成員',
  ).toBeTruthy()
  // 種子資料本身要能通過存檔的格式檢查
  expect(parseSnapshot(JSON.stringify({ version: 1, projects: seed }))?.length).toBe(15)
  const store = createProjectStore(fakeStorage())
  expect(store.getAll().length).toBe(15)
  // 未封存的示範專案：進行中的結束日在 2027 年中以後，已結束的在明顯的過去
  const ends = seed.filter((project) => project.archivedAt === null).map((project) => project.endDate)
  expect(
    ends.every((end) => end >= '2027-06-30' || end <= '2026-09-30'),
    ends.join(),
  ).toBeTruthy()
})

// spectra-scenario: project-directory / 查專案名稱
// spectra-scenario: project-directory / 其他模組看不到已封存的專案
// spectra-scenario: project-directory / 其他模組看不到已封存的專案 / 用種子資料查部門專案
test('唯讀介面只包含未封存的專案', () => {
  expect(projectName('website-refresh')).toBe('官網改版')
  expect(ids(departmentProjects('sales'))).toEqual(['website-refresh', 'sales-materials'])
  expect(ids(departmentProjects('it'))).toEqual(['system-upgrade', 'eip-revamp', 'cs-system'])
  expect(projectName(null)).toBe(null)
  expect(projectName('no-such-id')).toBe(null)
  expect(projectPath('onboarding')).toBe('/projects/onboarding')
  expect(projectName('old-website')).toBe(null)
  expect(getProjects().length).toBe(13)
  expect(!ids(getProjects()).includes('q3-report')).toBeTruthy()
})

// spectra-scenario: project-directory / 存檔損毀時改用種子資料
test('存檔損毀或格式不符時用種子資料，而且不覆寫原值', () => {
  const [first] = createSeedProjects()
  const broken = (extra: Partial<Project>) => JSON.stringify({ version: 1, projects: [{ ...first, ...extra }] })
  for (const raw of [
    'not json',
    '{"version":2,"projects":[]}',
    '{"version":1,"projects":[{"id":"x"}]}',
    broken({ startDate: '2026-02-31' }),
    broken({ startDate: '2027-01-01', endDate: '2026-12-01' }),
  ]) {
    const storage = fakeStorage(raw)
    const store = createProjectStore(storage)
    expect(store.getAll().length).toBe(15)
    expect(storage.state.value).toBe(raw)
    expect(storage.state.writes).toBe(0)
  }
  // 下一次成功寫入才取代壞掉的值
  const storage = fakeStorage('not json')
  const store = createProjectStore(storage)
  expect(store.create(salesManager, values('春季展會'), []).ok).toBe(true)
  expect(stored(storage).length).toBe(16)
})

// spectra-scenario: project-directory / 封鎖儲存時保留先前的記憶體變更
// spectra-scenario: project-directory / 封鎖儲存時入口網站仍可使用
test('封鎖儲存：修改只存在記憶體，後面的修改不會蓋掉前面的', () => {
  const storage = fakeStorage()
  storage.state.blocked = true
  const store = createProjectStore(storage)
  const created = store.create(salesManager, values('測試專案'), [9])
  expect(created.ok).toBe(true)
  expect(store.update(salesManager, created.project.id, values('測試專案二')).ok).toBe(true)
  expect(store.archive(salesManager, 'sales-materials').ok).toBe(true)
  const names = store.getActive().map((project) => project.name)
  expect(names.includes('測試專案二')).toBeTruthy()
  expect(!names.includes('測試專案')).toBeTruthy()
  expect(names.includes('官網改版')).toBeTruthy()
  expect(!names.includes('銷售資料整理')).toBeTruthy()
  expect(storage.state.writes).toBe(0)
})

// spectra-scenario: project-directory / 舊分頁不會蓋掉其他分頁的專案
test('兩個分頁：舊分頁的修改套用在最新存檔上', () => {
  const storage = fakeStorage()
  const tabA = createProjectStore(storage)
  const tabB = createProjectStore(storage)
  const created = tabA.create(salesManager, values('P'), [])
  expect(created.ok).toBe(true)
  // B 沒有收到 storage 事件，記憶體裡還是舊清單
  expect(!ids(tabB.getAll()).includes(created.project.id)).toBeTruthy()
  expect(tabB.update(salesManager, 'website-refresh', { ...values('官網改版 2.0') }).ok).toBe(true)
  const saved = stored(storage)
  expect(ids(saved).includes(created.project.id)).toBeTruthy()
  expect(saved.find((project) => project.id === 'website-refresh')!.name).toBe('官網改版 2.0')
  expect(ids(tabB.getAll()).includes(created.project.id), 'B 的記憶體也跟上了').toBeTruthy()
})

// 回歸測試（PR #33 審查意見）：只傳這次改的欄位，其他分頁剛存的欄位不會被還原
test('兩個分頁：update 只蓋掉這次改的欄位，並對合併後的結果做驗證', () => {
  const storage = fakeStorage()
  const tabA = createProjectStore(storage)
  const tabB = createProjectStore(storage)
  // B 存了新的描述；A 沒有收到 storage 事件，記憶體裡還是舊的描述
  expect(tabB.update(salesManager, 'website-refresh', { description: 'B 存的描述' }).ok).toBe(true)
  expect(tabA.update(salesManager, 'website-refresh', { name: '官網改版 2.0' }).ok).toBe(true)
  const saved = stored(storage).find((project) => project.id === 'website-refresh')!
  expect(saved.name).toBe('官網改版 2.0')
  expect(saved.description).toBe('B 存的描述')
  expect(tabA.getAll().find((project) => project.id === 'website-refresh')!.description, 'A 的記憶體也跟上了').toBe('B 存的描述')

  // B 把開始日往後移；A 只改結束日，合併後結束日早於開始日，要被擋下而且不寫入
  expect(tabB.update(salesManager, 'website-refresh', { startDate: '2027-06-01', endDate: '2027-06-30' }).ok).toBe(true)
  const writes = storage.state.writes
  const refused = tabA.update(salesManager, 'website-refresh', { endDate: '2027-05-01' })
  expect(refused.ok).toBe(false)
  expect(refused.fields.endDate).toBe('結束日不能早於開始日')
  expect(storage.state.writes).toBe(writes)
})

// spectra-scenario: project-directory / 收到其他分頁的變更
test('其他分頁寫入後 reload 會通知訂閱者；存檔被弄壞時保留記憶體清單', () => {
  const storage = fakeStorage()
  const tabA = createProjectStore(storage)
  const tabB = createProjectStore(storage)
  let notified = 0
  const before = tabB.getActive()
  tabB.subscribe(() => (notified += 1))
  tabB.reload()
  expect(notified, '存檔沒變就不通知').toBe(0)
  expect(tabB.getActive(), '沒變動時回傳同一個陣列').toBe(before)
  const created = tabA.create(salesManager, values('P'), [])
  tabB.reload()
  expect(notified).toBe(1)
  expect(ids(tabB.getActive()).includes(created.project.id)).toBeTruthy()
  storage.state.value = 'not json'
  tabB.reload()
  expect(tabB.getAll().length).toBe(16)
})

// spectra-scenario: project-directory / 寫入失敗時什麼都不變，之後也不會被重送
test('寫入失敗：回傳錯誤、清單不變；恢復後的修改不會帶出失敗的那一次', () => {
  const storage = fakeStorage()
  const store = createProjectStore(storage)
  expect(store.update(salesManager, 'website-refresh', values('官網改版 2.0')).ok).toBe(true)
  const before = store.getAll()
  storage.state.full = true
  const failed = store.archive(salesManager, 'sales-materials')
  expect([failed.ok, failed.error]).toEqual([false, SAVE_FAILED])
  expect(store.getAll()).toBe(before)
  expect(ids(store.getActive()).includes('sales-materials')).toBeTruthy()
  storage.state.full = false
  expect(store.archive(hrManager, 'onboarding').ok).toBe(true)
  const saved = stored(storage)
  expect(saved.find((project) => project.id === 'sales-materials')!.archivedAt).toBe(null)
  expect(saved.find((project) => project.id === 'onboarding')!.archivedAt).not.toBe(null)
  expect(saved.find((project) => project.id === 'website-refresh')!.name, '失敗前已存的變更還在').toBe('官網改版 2.0')
})

// spectra-scenario: project-management / 永久刪除
test('管理員復原和永久刪除會寫進存檔', () => {
  const storage = fakeStorage()
  const store = createProjectStore(storage)
  expect(store.remove(admin, 'q3-report').ok).toBe(true)
  expect(!ids(stored(storage)).includes('q3-report')).toBeTruthy()
  expect(store.getAll().filter((project) => project.archivedAt !== null).length).toBe(1)
  expect(store.restore(admin, 'old-website').ok).toBe(true)
  expect(ids(store.getActive()).includes('old-website')).toBeTruthy()
})

// spectra-scenario: project-management / 擁有者修改專案名稱
// 放在最後：會改到全站共用的 store
test('改名後其他模組用 projectName 查到新名稱', () => {
  expect(getProjectStore().update(salesManager, 'website-refresh', { ...values('官網改版 2.0') }).ok).toBe(true)
  expect(projectName('website-refresh')).toBe('官網改版 2.0')
})
