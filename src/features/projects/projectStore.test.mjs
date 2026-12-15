import assert from 'node:assert/strict'
import test from 'node:test'
import { mockUsers } from '../../mocks/users.ts'
import { departmentProjects, getProjects, projectName, projectPath } from './api.ts'
import { createProjectStore, getProjectStore, parseSnapshot, SAVE_FAILED } from './projectStore.ts'
import { createSeedProjects } from './seed.ts'

const user = (id) => mockUsers.find((candidate) => candidate.id === id)
const admin = user(1)
const salesManager = user(8)
const hrManager = user(2)
const ids = (projects) => projects.map((project) => project.id)
const values = (name) => ({ name, department: 'sales', description: '', startDate: '2027-03-01', endDate: '2027-03-31' })

/** 假的 localStorage：可以切換成封鎖（讀寫都丟 SecurityError）或寫入失敗（setItem 丟 QuotaExceededError） */
function fakeStorage(initial = null) {
  const state = { value: initial, blocked: false, full: false, writes: 0 }
  return {
    state,
    available: () => !state.blocked,
    read: () => (state.blocked ? null : state.value),
    write(value) {
      if (state.blocked || state.full) return false
      state.value = value
      state.writes += 1
      return true
    },
  }
}

const stored = (storage) => parseSnapshot(storage.state.value)

// spectra-scenario: project-directory / 第一次造訪載入種子資料
test('種子資料：包含 #17、#19 的 12 個 id，每個專案正好一位擁有者，成員都存在', () => {
  const seed = createSeedProjects()
  assert.equal(seed.length, 15)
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
    assert.ok(ids(seed).includes(id), id)
  }
  for (const project of seed) {
    assert.equal(project.members.filter((member) => member.role === 'owner').length, 1, project.id)
    assert.ok(
      project.members.every((member) => user(member.userId)?.role !== 'admin' && user(member.userId)),
      project.id,
    )
    assert.equal(new Set(project.members.map((member) => member.userId)).size, project.members.length, project.id)
  }
  assert.ok(
    seed.find((project) => project.id === 'website-refresh').members.some((member) => member.userId === 12),
    '有跨部門成員',
  )
  // 種子資料本身要能通過存檔的格式檢查
  assert.equal(parseSnapshot(JSON.stringify({ version: 1, projects: seed }))?.length, 15)
  const store = createProjectStore(fakeStorage())
  assert.equal(store.getAll().length, 15)
  // 未封存的示範專案：進行中的結束日在 2027 年中以後，已結束的在明顯的過去
  const ends = seed.filter((project) => project.archivedAt === null).map((project) => project.endDate)
  assert.ok(
    ends.every((end) => end >= '2027-06-30' || end <= '2026-09-30'),
    ends.join(),
  )
})

// spectra-scenario: project-directory / 查專案名稱
// spectra-scenario: project-directory / 其他模組看不到已封存的專案
// spectra-scenario: project-directory / 其他模組看不到已封存的專案 / 用種子資料查部門專案
test('唯讀介面只包含未封存的專案', () => {
  assert.equal(projectName('website-refresh'), '官網改版')
  assert.deepEqual(ids(departmentProjects('sales')), ['website-refresh', 'sales-materials'])
  assert.deepEqual(ids(departmentProjects('it')), ['system-upgrade', 'eip-revamp', 'cs-system'])
  assert.equal(projectName(null), null)
  assert.equal(projectName('no-such-id'), null)
  assert.equal(projectPath('onboarding'), '/projects/onboarding')
  assert.equal(projectName('old-website'), null)
  assert.equal(getProjects().length, 13)
  assert.ok(!ids(getProjects()).includes('q3-report'))
})

// spectra-scenario: project-directory / 存檔損毀時改用種子資料
test('存檔損毀或格式不符時用種子資料，而且不覆寫原值', () => {
  const [first] = createSeedProjects()
  const broken = (extra) => JSON.stringify({ version: 1, projects: [{ ...first, ...extra }] })
  for (const raw of [
    'not json',
    '{"version":2,"projects":[]}',
    '{"version":1,"projects":[{"id":"x"}]}',
    broken({ startDate: '2026-02-31' }),
    broken({ startDate: '2027-01-01', endDate: '2026-12-01' }),
  ]) {
    const storage = fakeStorage(raw)
    const store = createProjectStore(storage)
    assert.equal(store.getAll().length, 15)
    assert.equal(storage.state.value, raw)
    assert.equal(storage.state.writes, 0)
  }
  // 下一次成功寫入才取代壞掉的值
  const storage = fakeStorage('not json')
  const store = createProjectStore(storage)
  assert.equal(store.create(salesManager, values('春季展會'), []).ok, true)
  assert.equal(stored(storage).length, 16)
})

// spectra-scenario: project-directory / 封鎖儲存時保留先前的記憶體變更
// spectra-scenario: project-directory / 封鎖儲存時入口網站仍可使用
test('封鎖儲存：修改只存在記憶體，後面的修改不會蓋掉前面的', () => {
  const storage = fakeStorage()
  storage.state.blocked = true
  const store = createProjectStore(storage)
  const created = store.create(salesManager, values('測試專案'), [9])
  assert.equal(created.ok, true)
  assert.equal(store.update(salesManager, created.project.id, values('測試專案二')).ok, true)
  assert.equal(store.archive(salesManager, 'sales-materials').ok, true)
  const names = store.getActive().map((project) => project.name)
  assert.ok(names.includes('測試專案二'))
  assert.ok(!names.includes('測試專案'))
  assert.ok(names.includes('官網改版'))
  assert.ok(!names.includes('銷售資料整理'))
  assert.equal(storage.state.writes, 0)
})

// spectra-scenario: project-directory / 舊分頁不會蓋掉其他分頁的專案
test('兩個分頁：舊分頁的修改套用在最新存檔上', () => {
  const storage = fakeStorage()
  const tabA = createProjectStore(storage)
  const tabB = createProjectStore(storage)
  const created = tabA.create(salesManager, values('P'), [])
  assert.equal(created.ok, true)
  // B 沒有收到 storage 事件，記憶體裡還是舊清單
  assert.ok(!ids(tabB.getAll()).includes(created.project.id))
  assert.equal(tabB.update(salesManager, 'website-refresh', { ...values('官網改版 2.0') }).ok, true)
  const saved = stored(storage)
  assert.ok(ids(saved).includes(created.project.id))
  assert.equal(saved.find((project) => project.id === 'website-refresh').name, '官網改版 2.0')
  assert.ok(ids(tabB.getAll()).includes(created.project.id), 'B 的記憶體也跟上了')
})

// 回歸測試（PR #33 審查意見）：只傳這次改的欄位，其他分頁剛存的欄位不會被還原
test('兩個分頁：update 只蓋掉這次改的欄位，並對合併後的結果做驗證', () => {
  const storage = fakeStorage()
  const tabA = createProjectStore(storage)
  const tabB = createProjectStore(storage)
  // B 存了新的描述；A 沒有收到 storage 事件，記憶體裡還是舊的描述
  assert.equal(tabB.update(salesManager, 'website-refresh', { description: 'B 存的描述' }).ok, true)
  assert.equal(tabA.update(salesManager, 'website-refresh', { name: '官網改版 2.0' }).ok, true)
  const saved = stored(storage).find((project) => project.id === 'website-refresh')
  assert.equal(saved.name, '官網改版 2.0')
  assert.equal(saved.description, 'B 存的描述')
  assert.equal(tabA.getAll().find((project) => project.id === 'website-refresh').description, 'B 存的描述', 'A 的記憶體也跟上了')

  // B 把開始日往後移；A 只改結束日，合併後結束日早於開始日，要被擋下而且不寫入
  assert.equal(tabB.update(salesManager, 'website-refresh', { startDate: '2027-06-01', endDate: '2027-06-30' }).ok, true)
  const writes = storage.state.writes
  const refused = tabA.update(salesManager, 'website-refresh', { endDate: '2027-05-01' })
  assert.equal(refused.ok, false)
  assert.equal(refused.fields.endDate, '結束日不能早於開始日')
  assert.equal(storage.state.writes, writes)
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
  assert.equal(notified, 0, '存檔沒變就不通知')
  assert.equal(tabB.getActive(), before, '沒變動時回傳同一個陣列')
  const created = tabA.create(salesManager, values('P'), [])
  tabB.reload()
  assert.equal(notified, 1)
  assert.ok(ids(tabB.getActive()).includes(created.project.id))
  storage.state.value = 'not json'
  tabB.reload()
  assert.equal(tabB.getAll().length, 16)
})

// spectra-scenario: project-directory / 寫入失敗時什麼都不變，之後也不會被重送
test('寫入失敗：回傳錯誤、清單不變；恢復後的修改不會帶出失敗的那一次', () => {
  const storage = fakeStorage()
  const store = createProjectStore(storage)
  assert.equal(store.update(salesManager, 'website-refresh', values('官網改版 2.0')).ok, true)
  const before = store.getAll()
  storage.state.full = true
  const failed = store.archive(salesManager, 'sales-materials')
  assert.deepEqual([failed.ok, failed.error], [false, SAVE_FAILED])
  assert.equal(store.getAll(), before)
  assert.ok(ids(store.getActive()).includes('sales-materials'))
  storage.state.full = false
  assert.equal(store.archive(hrManager, 'onboarding').ok, true)
  const saved = stored(storage)
  assert.equal(saved.find((project) => project.id === 'sales-materials').archivedAt, null)
  assert.notEqual(saved.find((project) => project.id === 'onboarding').archivedAt, null)
  assert.equal(saved.find((project) => project.id === 'website-refresh').name, '官網改版 2.0', '失敗前已存的變更還在')
})

// spectra-scenario: project-management / 永久刪除
test('管理員復原和永久刪除會寫進存檔', () => {
  const storage = fakeStorage()
  const store = createProjectStore(storage)
  assert.equal(store.remove(admin, 'q3-report').ok, true)
  assert.ok(!ids(stored(storage)).includes('q3-report'))
  assert.equal(store.getAll().filter((project) => project.archivedAt !== null).length, 1)
  assert.equal(store.restore(admin, 'old-website').ok, true)
  assert.ok(ids(store.getActive()).includes('old-website'))
})

// spectra-scenario: project-management / 擁有者修改專案名稱
// 放在最後：會改到全站共用的 store
test('改名後其他模組用 projectName 查到新名稱', () => {
  assert.equal(getProjectStore().update(salesManager, 'website-refresh', { ...values('官網改版 2.0') }).ok, true)
  assert.equal(projectName('website-refresh'), '官網改版 2.0')
})
