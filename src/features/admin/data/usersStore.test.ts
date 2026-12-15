import { describe, expect, it } from 'vitest'
import { emptyDraft } from './rules'
import { seedUsers } from './seed'
import { parseUsers, serializeUsers, USERS_KEY } from './storage'
import type { AdminUser, StorageLike, UserDraft } from './types'
import {
  addUserStep,
  applyUpdate,
  ensureSeeded,
  GONE_TEXT,
  READ_FAILED_TEXT,
  statusStep,
  updateUserStep,
  USERS_LOCK,
  withUsersLock,
  type LockManagerLike,
  type UpdateOutcome,
  type UpdateStep,
} from './usersStore'

/** 兩個分頁共用的 localStorage；beforeRead 在下一次讀取時執行一次（用來在一方的更新進行中讓另一方送出） */
function sharedStorage(initial?: AdminUser[]) {
  const data = new Map<string, string>()
  if (initial) data.set(USERS_KEY, serializeUsers(initial))
  const hooks: (() => void)[] = []
  const storage: StorageLike & { failWrites?: DOMException } = {
    getItem: (key) => {
      hooks.shift()?.()
      return data.get(key) ?? null
    },
    setItem: (key, value) => {
      if (storage.failWrites) throw storage.failWrites
      data.set(key, value)
    },
  }
  return { storage, data, beforeNextRead: (hook: () => void) => hooks.push(hook), stored: () => parseUsers(data.get(USERS_KEY) ?? null) }
}

/** 依先後排隊的假 Web Locks（和瀏覽器一樣：同名的鎖一次只給一個 callback），記錄要求過的鎖名 */
function fakeLocks(): LockManagerLike & { names: string[] } {
  let tail: Promise<unknown> = Promise.resolve()
  const names: string[] = []
  return {
    names,
    request: <T>(name: string, callback: () => T | Promise<T>) => {
      names.push(name)
      const run = tail.then(callback)
      tail = run.catch(() => undefined)
      return run
    },
  }
}

/** 一個分頁：自己的記憶體清單，更新時和版面一樣放進鎖裡 */
function tab(storage: StorageLike | null, locks: LockManagerLike) {
  let memory = seedUsers()
  return {
    run: <T>(step: UpdateStep<T>): Promise<UpdateOutcome<T>> =>
      withUsersLock(() => {
        const outcome = applyUpdate(storage, memory, step)
        memory = outcome.latest
        return outcome
      }, locks),
    memory: () => memory,
  }
}

const draft = (patch: Partial<UserDraft>): UserDraft => ({ ...emptyDraft(), role: 'employee', department: 'it', ...patch })
const zihan = draft({ name: '周子涵', email: 'zihan.chou@company.com' })
const wenhua = draft({ name: '許文華', email: 'wenhua.hsu@company.com' })
const admin = { id: 1, role: 'admin' as const }

describe('Concurrent writes from several browser tabs', () => {
  it('asks the browser for the eip.admin.users.v1 lock', async () => {
    const locks = fakeLocks()
    const { storage } = sharedStorage(seedUsers())
    await tab(storage, locks).run(addUserStep(zihan, 'admin'))
    expect(locks.names).toEqual([USERS_LOCK])
  })

  it('keeps both people when two tabs add different Emails at the same time', async () => {
    const locks = fakeLocks()
    const shared = sharedStorage(seedUsers())
    const a = tab(shared.storage, locks)
    const b = tab(shared.storage, locks)
    let second: Promise<UpdateOutcome<AdminUser>> | undefined
    // A 讀到最新存檔、還沒寫入時，B 送出：B 要等 A 寫完才讀
    shared.beforeNextRead(() => (second = b.run(addUserStep(wenhua, 'admin'))))
    const first = await a.run(addUserStep(zihan, 'admin'))
    const result = await second!
    expect(first.ok && result.ok).toBe(true)
    expect(
      shared
        .stored()
        .slice(16)
        .map((user) => [user.id, user.name]),
    ).toEqual([
      [17, '周子涵'],
      [18, '許文華'],
    ])
    expect(b.memory()).toEqual(shared.stored())
  })

  it('lets only one of two tabs add the same Email, and the other gets the field error', async () => {
    const locks = fakeLocks()
    const shared = sharedStorage(seedUsers())
    const b = tab(shared.storage, locks)
    let second: Promise<UpdateOutcome<AdminUser>> | undefined
    shared.beforeNextRead(() => (second = b.run(addUserStep({ ...zihan, name: '周子涵二' }, 'admin'))))
    const first = await tab(shared.storage, locks).run(addUserStep(zihan, 'admin'))
    const result = await second!
    expect(first.ok).toBe(true)
    expect(result).toMatchObject({ ok: false, kind: 'invalid', errors: { email: '這個 Email 已有人使用' } })
    expect(shared.stored().filter((user) => user.email === 'zihan.chou@company.com')).toHaveLength(1)
  })

  it('lets only one of two tabs take the free manager seat of a department', async () => {
    const locks = fakeLocks()
    const shared = sharedStorage(seedUsers().map((user) => (user.name === '陳志豪' ? { ...user, status: 'disabled' } : user)))
    const b = tab(shared.storage, locks)
    let second: Promise<UpdateOutcome<AdminUser>> | undefined
    shared.beforeNextRead(() => (second = b.run(addUserStep({ ...wenhua, role: 'manager', department: 'sales' }, 'admin'))))
    const first = await tab(shared.storage, locks).run(addUserStep({ ...zihan, role: 'manager', department: 'sales' }, 'admin'))
    const result = await second!
    expect(first.ok).toBe(true)
    expect(result).toMatchObject({ ok: false, kind: 'invalid', errors: { department: '業務部已有主管周子涵' } })
  })

  it('also queues updates inside one tab when the browser has no Web Locks', async () => {
    const shared = sharedStorage(seedUsers())
    const order: string[] = []
    await Promise.all([
      withUsersLock(() => order.push('a'), null),
      withUsersLock(() => order.push('b'), null),
      withUsersLock(() => order.push('c'), null),
    ])
    expect(order).toEqual(['a', 'b', 'c'])
    expect(shared.stored()).toHaveLength(16)
  })
})

describe('applyUpdate', () => {
  it('builds on the stored data, not on an outdated list in memory', () => {
    const { storage, stored } = sharedStorage([...seedUsers()])
    const outdated = seedUsers().slice(0, 3)
    const outcome = applyUpdate(storage, outdated, statusStep({ id: 10, uid: 'seed-10' }, 'disabled', 'admin'))
    expect(outcome.ok).toBe(true)
    expect(stored()).toHaveLength(16)
    expect(stored().find((user) => user.id === 10)?.status).toBe('disabled')
  })

  it('starts from the seed after another tab cleared the storage, instead of writing the old list back', () => {
    const { storage, stored } = sharedStorage()
    const old = [...seedUsers(), { ...seedUsers()[8], id: 17, uid: 'u-old', name: '周子涵', email: 'zihan.chou@company.com' }]
    applyUpdate(storage, old, statusStep({ id: 10, uid: 'seed-10' }, 'disabled', 'admin'))
    expect(stored()).toHaveLength(16)
    expect(stored().some((user) => user.name === '周子涵')).toBe(false)
  })

  it('does not write and reports why when the write fails, keeping the stored data', () => {
    const { storage, data, stored } = sharedStorage(seedUsers())
    const before = data.get(USERS_KEY)
    storage.failWrites = new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    const outcome = applyUpdate(storage, seedUsers(), addUserStep(zihan, 'admin'))
    expect(outcome).toMatchObject({ ok: false, kind: 'saveFailed', reason: '瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次' })
    expect(outcome.latest).toEqual(stored())
    expect(data.get(USERS_KEY)).toBe(before)

    storage.failWrites = new DOMException('denied', 'SecurityError')
    expect(applyUpdate(storage, seedUsers(), addUserStep(zihan, 'admin'))).toMatchObject({
      reason: '瀏覽器拒絕寫入，這次的變更沒有儲存，請稍後再試一次',
    })
  })

  it('reports a read failure without writing', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError')
      },
      setItem: () => {
        throw new Error('不應寫入')
      },
    }
    expect(applyUpdate(storage, seedUsers(), addUserStep(zihan, 'admin'))).toMatchObject({ ok: false, reason: READ_FAILED_TEXT })
  })

  it('keeps changes in memory when the browser blocked storage from the start', () => {
    const outcome = applyUpdate(null, seedUsers(), addUserStep(zihan, 'admin'))
    expect(outcome.ok).toBe(true)
    expect(outcome.latest).toHaveLength(17)
  })

  it('refuses a person whose id was reused after the storage was reset', () => {
    const replaced = { ...seedUsers()[8], id: 17, uid: 'u-new', name: '許文華', email: 'wenhua.hsu@company.com' }
    const { storage, stored } = sharedStorage([...seedUsers(), replaced])
    const staleTarget = { id: 17, uid: 'u-old' }
    expect(applyUpdate(storage, [], statusStep(staleTarget, 'disabled', 'admin'))).toMatchObject({ kind: 'gone', reason: GONE_TEXT })
    const edit = updateUserStep(staleTarget, { ...wenhua, jobTitle: '舊草稿' }, wenhua, admin)
    expect(applyUpdate(storage, [], edit)).toMatchObject({ kind: 'gone' })
    expect(stored().find((user) => user.id === 17)).toEqual(replaced)
    expect(applyUpdate(storage, [], statusStep({ id: 99, uid: 'u-x' }, 'disabled', 'admin'))).toMatchObject({ kind: 'gone' })
  })

  it('gives new people a uid that differs from every other person', () => {
    const { storage, stored } = sharedStorage(seedUsers())
    applyUpdate(storage, [], addUserStep(zihan, 'admin'))
    applyUpdate(storage, [], addUserStep(wenhua, 'admin'))
    expect(new Set(stored().map((user) => user.uid)).size).toBe(18)
  })
})

describe('ensureSeeded', () => {
  it('writes the seed once and then reads what is stored', () => {
    const { storage, data, stored } = sharedStorage()
    expect(ensureSeeded(storage, [])).toEqual(seedUsers())
    expect(stored()).toEqual(seedUsers())
    data.set(USERS_KEY, serializeUsers(seedUsers().slice(0, 2)))
    expect(ensureSeeded(storage, [])).toHaveLength(2)
  })

  it('fills a uid for people stored before uids existed', () => {
    const legacy = seedUsers().map((user) => ({ ...user, uid: undefined }))
    const { storage } = sharedStorage()
    storage.setItem(USERS_KEY, JSON.stringify({ version: 1, users: legacy }))
    expect(ensureSeeded(storage, [])[8].uid).toBe('legacy-9')
  })
})
