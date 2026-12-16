// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seedUsers } from './data/seed'
import { toRecord, usersFromRecord } from './data/storage'
import { openBrowserBackend, pageMemory, RECONNECT_LIMIT_MS, REOPEN_DELAY_MS, usersBackendSource } from './data/usersStore'
import { fakeDatabase, fakeFactory } from './test/fakeIndexedDb'
import { byText, click, flush, mainText, mountAdmin, rowNames } from './test/mountAdmin'

/*
 * 用真正的 IndexedDB 後端（openBrowserBackend）掛載後臺，注入可控制的假 IndexedDB：
 * 已成功用過 IndexedDB 的分頁再次進入後臺時，有限次數的重試用完仍開不了，要顯示讀取失敗與「重試」，不能把種子資料當成存檔顯示
 */

const testOpen = usersBackendSource.open
const originalIndexedDb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')

/** 同一個瀏覽器的資料庫：每次開啟成功都給一條新連線，內容沿用上一條連線的存檔 */
function browserDatabase(initial: unknown) {
  const connections: ReturnType<typeof fakeDatabase>[] = []
  /** failing：開啟回 AbortError；waiting：開啟一直排隊（資料庫刪除被舊連線擋住） */
  const state = { failing: false, waiting: false }
  const stored = () => (connections.length ? connections[connections.length - 1].stored() : initial)
  const { factory, opened } = fakeFactory(() => {
    if (state.waiting) return 'pending'
    if (state.failing) return 'AbortError'
    const connection = fakeDatabase(stored(), { autoComplete: true })
    connections.push(connection)
    return connection.db
  })
  Object.defineProperty(globalThis, 'indexedDB', { value: factory, configurable: true })
  return {
    state,
    stored,
    opened,
    puts: () => connections.reduce((sum, connection) => sum + connection.puts(), 0),
    /** 目前的連線 */
    current: () => connections[connections.length - 1],
    /** 瀏覽器關閉目前的連線（例如清除網站資料） */
    closeConnection: () => {
      const connection = connections[connections.length - 1].raw
      connection.closed = true
      connection.onclose?.()
    },
  }
}

/**
 * 每次推進假時鐘一個重試間隔，直到 done() 成立，最多推進整段重連上限的兩倍。
 * 不一次推進剛好的時間：機器忙時下一次重試的計時器可能晚一步才登記，剛好的時間會不夠（zxc56123tw 對 d0aaf55 的審查）
 */
async function advanceUntil(done: () => boolean) {
  for (let waited = 0; waited < 2 * RECONNECT_LIMIT_MS && !done(); waited += REOPEN_DELAY_MS) {
    await vi.advanceTimersByTimeAsync(REOPEN_DELAY_MS)
    await flush()
  }
}

const hasWang = () => rowNames().some((name) => name.startsWith('王小明'))
const alertText = () => document.querySelector('[role="alert"]')?.textContent ?? ''
/** 畫面上有「名單可能不是最新的」提示 */
const staleShown = () =>
  [...document.querySelectorAll('[role="alert"]')].some((alert) => alert.textContent?.includes('無法讀取最新的人員資料'))
const action = (name: string, label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`) ?? byText('找不到按鈕')
const staleRetry = () =>
  [...document.querySelectorAll('[role="alert"]')]
    .find((alert) => alert.textContent?.includes('無法讀取最新的人員資料'))!
    .querySelector('button')!
const wangDisabled = () => seedUsers().map((user) => (user.id === 9 ? { ...user, status: 'disabled' as const } : user))

beforeEach(() => {
  usersBackendSource.open = openBrowserBackend
})

afterEach(() => {
  vi.useRealTimers()
  usersBackendSource.open = testOpen
  if (originalIndexedDb) Object.defineProperty(globalThis, 'indexedDB', originalIndexedDb)
  else delete (globalThis as { indexedDB?: unknown }).indexedDB
})

describe('Loading people from IndexedDB fails after all retries', () => {
  it('shows a load failure with a retry button instead of the seed list, and reads the saved list after retrying', async () => {
    const database = browserDatabase(toRecord(wangDisabled()))
    const mounted = await mountAdmin('/admin/users?status=disabled')
    expect(hasWang()).toBe(true)

    // 離開後臺；再回來時資料庫一直開不了（例如清除網站資料卡住）
    await mounted.leave()
    database.state.failing = true
    vi.useFakeTimers()
    await mounted.enter('/admin/users?status=disabled')
    await advanceUntil(() => alertText().includes('無法讀取人員資料'))

    expect(alertText()).toContain('無法讀取人員資料')
    expect(mainText()).not.toContain('目前沒有已停用的人員')
    expect(mainText()).not.toContain('載入人員資料中')
    const retry = byText('重試')
    expect(retry.closest('button')?.disabled).toBe(false)

    // 資料庫恢復後，在原畫面按「重試」：不用重新整理或切換分頁就讀回存檔，存檔沒有被種子資料覆寫
    database.state.failing = false
    await click(retry)
    await flush()
    expect(hasWang()).toBe(true)
    expect(alertText()).toBe('')
    expect(usersFromRecord(database.stored()).find((user) => user.id === 9)?.status).toBe('disabled')
    expect(database.puts()).toBe(0)
  })

  it('still shows and stores the seed list when the database opens with no saved list', async () => {
    const database = browserDatabase(undefined)
    await mountAdmin('/admin/users')
    expect(hasWang()).toBe(true)
    expect(alertText()).toBe('')
    expect(database.puts()).toBe(1)
    expect(usersFromRecord(database.stored())).toHaveLength(seedUsers().length)
  })
})

describe('The database stays closed after the list was shown (ke92199-sudo, PR #53 review of fd33296)', () => {
  it('keeps the list but says it may be out of date when the background reconnect runs out of tries, and re-reads on retry', async () => {
    const database = browserDatabase(toRecord(wangDisabled()))
    await mountAdmin('/admin/users?status=disabled')
    expect(hasWang()).toBe(true)

    vi.useFakeTimers()
    database.state.failing = true
    database.closeConnection()
    await advanceUntil(staleShown)
    expect(alertText()).toContain('無法讀取最新的人員資料')
    expect(hasWang()).toBe(true)
    const retry = byText('重試')
    expect(retry.closest('button')?.disabled).toBe(false)

    // 資料庫恢復後按「重試」：不用切換分頁就重讀，提示消失
    database.state.failing = false
    await click(retry)
    await flush()
    expect(alertText()).toBe('')
    expect(hasWang()).toBe(true)
    expect(database.puts()).toBe(0)
  })

  it('shows the load failure instead of loading forever when opening keeps waiting, and loads after retrying', async () => {
    const database = browserDatabase(toRecord(wangDisabled()))
    const mounted = await mountAdmin('/admin/users?status=disabled')
    await mounted.leave()

    database.state.waiting = true
    vi.useFakeTimers()
    await mounted.enter('/admin/users?status=disabled')
    await advanceUntil(() => alertText().includes('無法讀取人員資料'))
    expect(mainText()).not.toContain('載入人員資料中')
    expect(alertText()).toContain('無法讀取人員資料')

    database.state.waiting = false
    await click(byText('重試'))
    await flush()
    expect(hasWang()).toBe(true)
    expect(alertText()).toBe('')
  })
})

describe('Out-of-date notice from saves and late reads (ke92199-sudo, PR #53 review of d0aaf55)', () => {
  it('says the list may be out of date when a save finds the connection closed and every reopen fails', async () => {
    const database = browserDatabase(toRecord(wangDisabled()))
    await mountAdmin('/admin/users?status=disabled')
    expect(hasWang()).toBe(true)

    // 連線已被瀏覽器關閉、close 事件還沒到；按「啟用」時才發現，之後每次開啟都失敗
    vi.useFakeTimers()
    database.state.failing = true
    database.current().raw.closed = true
    await click(action('王小明', '啟用'))
    await advanceUntil(staleShown)
    expect(staleShown()).toBe(true)
    expect(hasWang()).toBe(true)

    // 資料庫恢復後按「重試」：不用切換分頁就重讀，提示消失；啟用沒有寫入，王小明仍是已停用
    database.state.failing = false
    await click(staleRetry())
    await flush()
    expect(staleShown()).toBe(false)
    expect(hasWang()).toBe(true)
    expect(database.puts()).toBe(0)
  })

  it('keeps the notice when an older read arrives after the reconnect has failed', async () => {
    const database = browserDatabase(toRecord(wangDisabled()))
    await mountAdmin('/admin/users?status=disabled')

    // 回到分頁觸發的重讀卡在舊連線上，晚一點才回來
    const releaseRead = database.current().holdReads()
    document.dispatchEvent(new Event('visibilitychange'))
    await flush()

    vi.useFakeTimers()
    database.state.failing = true
    database.closeConnection()
    await advanceUntil(staleShown)
    expect(staleShown()).toBe(true)

    // 較早發出的讀取現在才回傳：新連線仍開不了，提示不能消失
    releaseRead()
    await vi.advanceTimersByTimeAsync(0)
    await flush()
    expect(staleShown()).toBe(true)
    expect(hasWang()).toBe(true)
  })
})

describe('The first open of the page only times out (ke92199-sudo, PR #53 review of 8852bbf)', () => {
  it('shows the load failure instead of switching to memory, and uses the saved list after retrying', async () => {
    const database = browserDatabase(toRecord(wangDisabled()))
    database.state.waiting = true
    vi.useFakeTimers()
    await mountAdmin('/admin/users?status=disabled')
    await advanceUntil(() => alertText().includes('無法讀取人員資料'))
    expect(alertText()).toContain('無法讀取人員資料')
    expect(mainText()).not.toContain('瀏覽器封鎖了本機儲存')
    expect(pageMemory.active).toBe(false)

    database.state.waiting = false
    await click(byText('重試'))
    await flush()
    expect(hasWang()).toBe(true)
    expect(mainText()).not.toContain('瀏覽器封鎖了本機儲存')
    expect(alertText()).toBe('')
  })
})

describe('Re-reading after the reconnect opens (ke92199-sudo, PR #53 review of 2293648)', () => {
  it('shows the saved change when a save opens the next round after the background reconnect gave up', async () => {
    const database = browserDatabase(toRecord(wangDisabled()))
    await mountAdmin('/admin/users?status=disabled')
    expect(hasWang()).toBe(true)

    vi.useFakeTimers()
    database.state.failing = true
    database.closeConnection()
    await advanceUntil(staleShown)
    expect(staleShown()).toBe(true)

    // 資料庫恢復後按「啟用」：這筆儲存開好下一輪連線並寫入，重讀排在寫入之後，畫面顯示存好的名單
    database.state.failing = false
    await click(action('王小明', '啟用'))
    await advanceUntil(() => !hasWang())
    expect(usersFromRecord(database.stored()).find((user) => user.id === 9)?.status).toBe('active')
    expect(hasWang()).toBe(false)
    expect(staleShown()).toBe(false)
  })
})
