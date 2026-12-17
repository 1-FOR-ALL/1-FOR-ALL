import { afterEach, describe, expect, it } from 'vitest'
import { memoryStorage } from '../test/memoryStorage'
import { loginRecordsOf, profileSeedOf, recentLoginRecords } from './accountMock'
import { ACCOUNT_STORAGE_KEY, AccountStorageError, createAccountStore, getBrowserStorage, parseStoredAccounts } from './accountStore'
import { createAccountTabsStore, getBrowserSessionStorage } from '../tabs/useAccountTabs'

describe('account data store', () => {
  it('falls back to the mock when nothing is stored', () => {
    const store = createAccountStore(memoryStorage())
    expect(store.get(9)).toMatchObject({
      employeeNo: 'EMP-000009',
      jobTitle: '業務專員',
      email: 'xiaoming.wang@company.com',
      phone: '0912-345-678',
      hireDate: '2021-03-01',
      avatar: null,
    })
    // 密碼資料由登入模組管理（eip.login.v1），帳號資料不再包含
    expect(store.get(9)).not.toHaveProperty('passwords')
    expect(store.get(9)).not.toHaveProperty('passwordChangedAt')
  })

  it('an Email override only affects that user and survives a new store', () => {
    const storage = memoryStorage()
    createAccountStore(storage).update(9, { email: 'new@company.com' })
    const reloaded = createAccountStore(storage)
    expect(reloaded.get(9).email).toBe('new@company.com')
    expect(reloaded.get(10).email).toBe(profileSeedOf(10).email)
  })

  it('returns the same snapshot until the user data changes', () => {
    const store = createAccountStore(memoryStorage())
    const first = store.get(9)
    expect(store.get(9)).toBe(first)
    store.update(10, { phone: '0987-654-321' })
    expect(store.get(9)).toBe(first)
    store.update(9, { phone: '0987-654-321' })
    expect(store.get(9)).not.toBe(first)
  })

  it('broken JSON does not throw and falls back to the mock', () => {
    const storage = memoryStorage()
    storage.data.set(ACCOUNT_STORAGE_KEY, '{oops')
    expect(createAccountStore(storage).get(9).email).toBe('xiaoming.wang@company.com')
    expect(parseStoredAccounts('[1,2]')).toEqual({})
    expect(parseStoredAccounts('{"9":{"email":5,"phone":"0911-111-111"}}')).toEqual({ '9': { phone: '0911-111-111' } })
  })

  it('avatar null means the user removed the avatar', () => {
    const store = createAccountStore(memoryStorage())
    store.update(9, { avatar: 'data:image/jpeg;base64,AAA' })
    expect(store.get(9).avatar).toBe('data:image/jpeg;base64,AAA')
    store.update(9, { avatar: null })
    expect(store.get(9).avatar).toBeNull()
  })

  // spectra-scenario: account-security / Earlier saved password ignored
  it('password fields saved by earlier versions are ignored and dropped on the next save', () => {
    const storage = memoryStorage()
    storage.data.set(ACCOUNT_STORAGE_KEY, '{"9":{"passwords":["Old1234!"],"passwordChangedAt":"2026-12-01T09:00","phone":"0911-111-111"}}')
    expect(parseStoredAccounts(storage.data.get(ACCOUNT_STORAGE_KEY)!)).toEqual({ '9': { phone: '0911-111-111' } })
    createAccountStore(storage).update(9, { email: 'new@company.com' })
    expect(JSON.parse(storage.data.get(ACCOUNT_STORAGE_KEY)!)).toEqual({ '9': { phone: '0911-111-111', email: 'new@company.com' } })
  })

  it('a failed write throws AccountStorageError and keeps the old data', () => {
    const store = createAccountStore(memoryStorage(true))
    expect(() => store.update(9, { email: 'new@company.com' })).toThrow(AccountStorageError)
    expect(store.get(9).email).toBe('xiaoming.wang@company.com')
  })

  it("another tab's saved Email is not overwritten by a stale store", () => {
    const storage = memoryStorage()
    const tabA = createAccountStore(storage)
    const tabB = createAccountStore(storage)
    const unsubscribe = tabB.subscribe(() => {})
    expect(tabB.get(9).email).toBe('xiaoming.wang@company.com')
    unsubscribe()

    tabA.update(9, { email: 'other@company.com' })
    // 分頁 B 沒有頁面在讀取時錯過了變動；存電話時仍保留分頁 A 的 Email
    tabB.update(9, { phone: '0987-654-321' })
    const saved = createAccountStore(storage).get(9)
    expect(saved.email).toBe('other@company.com')
    expect(saved.phone).toBe('0987-654-321')
  })

  it('a page reopened later sees changes made by another tab', () => {
    const storage = memoryStorage()
    const tabA = createAccountStore(storage)
    const tabB = createAccountStore(storage)
    expect(tabB.get(9).email).toBe('xiaoming.wang@company.com')
    tabA.update(9, { email: 'other@company.com' })
    tabB.subscribe(() => {})
    expect(tabB.get(9).email).toBe('other@company.com')
  })

  it('login records are listed newest first, at most 7', () => {
    expect(loginRecordsOf(9)).toHaveLength(9)
    const recent = recentLoginRecords(loginRecordsOf(9))
    expect(recent).toHaveLength(7)
    expect(recent[0].time).toBe('2026-11-24T09:12')
    expect(recent.at(-1)!.time).toBe('2026-11-20T09:10')
  })
})

describe('Blocked browser storage', () => {
  const denied = () => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  }

  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage
    delete (globalThis as { sessionStorage?: unknown }).sessionStorage
  })

  it('returns null instead of throwing when reading localStorage or sessionStorage is denied', () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: denied })
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: denied })
    expect(getBrowserStorage()).toBeNull()
    expect(getBrowserSessionStorage()).toBeNull()
  })

  it('shows the mock data but refuses to save when there is no storage', () => {
    const store = createAccountStore(null)
    expect(store.get(9).email).toBe('xiaoming.wang@company.com')
    // 只改記憶體會讓畫面說「已更新」，重新整理後卻回到原值，所以要讓頁面顯示儲存失敗
    expect(() => store.update(9, { email: 'new@company.com' })).toThrow('無法儲存，瀏覽器已封鎖本機儲存')
    expect(store.get(9).email).toBe('xiaoming.wang@company.com')
  })

  it('tells a blocked write apart from a full storage', () => {
    const blocked = createAccountStore(memoryStorage('blocked'))
    expect(() => blocked.update(9, { phone: '0987-654-321' })).toThrow('無法儲存，瀏覽器已封鎖本機儲存')
    const full = createAccountStore(memoryStorage(true))
    expect(() => full.update(9, { phone: '0987-654-321' })).toThrow('無法儲存，瀏覽器儲存空間不足')
  })

  it('an empty patch writes nothing', () => {
    const storage = memoryStorage()
    createAccountStore(storage).update(9, {})
    expect(storage.data.has(ACCOUNT_STORAGE_KEY)).toBe(false)
    expect(() => createAccountStore(null).update(9, {})).not.toThrow()
  })

  it('falls back to the mock when getItem throws, and keeps in-memory changes', () => {
    const storage = { getItem: denied, setItem: () => {} }
    const store = createAccountStore(storage)
    expect(store.get(9).email).toBe('xiaoming.wang@company.com')
    store.update(9, { phone: '0987-654-321' })
    expect(store.get(9).phone).toBe('0987-654-321')
  })

  it('keeps every in-memory change across several updates when getItem throws', () => {
    const store = createAccountStore({ getItem: denied, setItem: () => {} })
    store.update(9, { email: 'new@company.com' })
    store.update(9, { phone: '0987-654-321' })
    expect(store.get(9).email).toBe('new@company.com')
    expect(store.get(9).phone).toBe('0987-654-321')
  })

  it('the tabs store starts empty when getItem throws', () => {
    expect(() => createAccountTabsStore({ getItem: denied, setItem: () => {} })).not.toThrow()
  })
})
