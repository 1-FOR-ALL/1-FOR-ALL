// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'
import type { FileItem } from '../domain/types'

/*
 * 後端模式的切換（Backend mode selection）：getFileStore() 依 VITE_API_BASE_URL 回傳 API store 或本機 store，
 * useFileItems() 以目前登入者讀取後端資料。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const calls: string[] = []
let routes: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string) => {
      calls.push(path)
      if (!(path in routes)) throw new ApiError(404, 'not found')
      const value = routes[path]
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { getFileStore, setFileStore, STORAGE_KEY } = await import('./fileStore')
const { useFileItems } = await import('./hooks')
const { createFolder, renameItem } = await import('./actions')

const sales: User = { id: 3, name: '王小明', role: 'employee', department: 'sales' }
const hr: User = { id: 4, name: '李美玲', role: 'employee', department: 'hr' }

function backendItem(name: string) {
  return {
    id: '501',
    kind: 'file',
    area: 'personal',
    department_id: null,
    project_id: null,
    parent_id: null,
    name,
    ext: '.pdf',
    category: '報告',
    version: 'v1.0',
    date: '2026-12-01',
    size: 10,
    mime_type: 'application/pdf',
    template: null,
    confidential: false,
    uploader_id: '3',
    uploader_name: '王小明',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  }
}
const listing = (...items: unknown[]) => ({ can_upload: true, can_create_folder: true, items })
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

beforeEach(() => {
  calls.length = 0
  routes = {
    '/api/departments': [
      { id: '1', name: 'hr' },
      { id: '3', name: 'sales' },
    ],
    '/api/files?area=department&department_id=3': listing(),
    '/api/files?area=department&department_id=1': listing(),
  }
  localStorage.clear()
  setFileStore(null)
})

afterEach(() => {
  clearApiSession()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setFileStore(null)
  document.body.innerHTML = ''
})

/** 以指定登入者渲染一個只讀 useFileItems() 的元件，回傳每次渲染看到的清單 */
function renderItems(user: User) {
  const seen: (readonly FileItem[])[] = []
  function Probe() {
    seen.push(useFileItems())
    return null
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const render = (who: User) =>
    act(() =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser: who, setCurrentUserId: () => {} }}>
          <Probe />
        </CurrentUserContext.Provider>,
      ),
    )
  return { seen, render: () => render(user), switchTo: render, unmount: () => act(() => root.unmount()) }
}

const { writeApiSession, clearApiSession, readApiSession, API_SESSION_KEY } = await import('../../../auth/apiSession')
const { createApiFileStore } = await import('./apiFileStore')
const signIn = (user: User, token: string) => writeApiSession({ token, expiresAt: Date.now() + 60_000, user })
const hrSecret = () => ({ ...backendItem('李美玲的私人檔案'), id: '777', uploader_id: '4', uploader_name: '李美玲' })
const latest = (view: { seen: (readonly FileItem[])[] }) => view.seen[view.seen.length - 1]
function becomeVisible() {
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('示範模式', () => {
  // spectra-scenario: file-backend / Demo mode sends no request
  it('沒有設定後端網址時不送任何請求，資料存在瀏覽器', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const store = getFileStore()
    await store.ready
    const created = await createFolder({ type: 'personal', ownerId: 1 }, null, '新資料夾', 1)
    expect(created.ok).toBe(true)
    const renamed = await renameItem(created.ok ? created.value.id : '', '改名後', 1)
    expect(renamed.ok).toBe(true)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(calls).toEqual([])
    expect(localStorage.getItem(STORAGE_KEY)).toContain('改名後')
  })
})

describe('後端模式', () => {
  // spectra-scenario: file-backend / Backend mode ignores demo data
  it('不顯示瀏覽器裡的示範資料', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [{ id: 'demo-1', kind: 'file', area: { type: 'personal', ownerId: 3 }, name: '示範', ext: '.pdf' }],
      }),
    )
    routes['/api/files?area=personal'] = listing()
    const view = renderItems(sales)
    await view.render()
    await settle()
    expect(calls).toContain('/api/files?area=personal')
    expect(view.seen[view.seen.length - 1]).toEqual([])
  })

  // spectra-scenario: file-browsing / Backend mode does not touch browser storage
  it('不讀寫 eip.files.v1，顯示後端回傳的項目', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    localStorage.setItem(STORAGE_KEY, 'not json')
    routes['/api/files?area=personal'] = listing(backendItem('後端的報告'))
    const view = renderItems(sales)
    await view.render()
    await settle()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('not json')
    expect(view.seen[view.seen.length - 1].map((item) => item.name)).toEqual(['後端的報告'])
  })

  it('換人後第一次渲染不顯示前一位的資料', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const view = renderItems(sales)
    await view.render()
    await settle()
    expect(view.seen[view.seen.length - 1]).toHaveLength(1)

    routes['/api/files?area=personal'] = listing()
    const before = view.seen.length
    await view.switchTo(hr)
    // 換人後的每一次渲染都看不到王小明的檔案
    expect(view.seen.slice(before).every((items) => items.every((item) => item.name !== '王小明的報告'))).toBe(true)
  })

  it('分頁重新顯示時重新讀取', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    routes['/api/files?area=personal'] = listing()
    const view = renderItems(sales)
    await view.render()
    await settle()
    calls.length = 0
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(calls).toContain('/api/files?area=personal')
  })
})

// 審查（#152 andy 第二輪 1）：離開檔案頁後換人，背景重讀不能用新登入者的憑證讀清單、卻記成前一位的
describe('後端模式：離開檔案頁後登出、換人', () => {
  // spectra-scenario: file-backend / Background reload after switching users off the files page
  it('A 離開檔案頁、登出，B 在其他模組時分頁重新顯示：不讀清單，A 回來也看不到 B 的個人檔案', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    signIn(sales, 'token-a')
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const first = renderItems(sales)
    await first.render()
    await settle()
    expect(latest(first).map((item) => item.name)).toEqual(['王小明的報告'])

    // A 離開檔案頁後登出，B 在同一個分頁登入，留在其他模組（不會呼叫 setViewer(B)）
    await first.unmount()
    clearApiSession()
    signIn(hr, 'token-b')
    routes['/api/files?area=personal'] = listing(hrSecret())
    calls.length = 0
    becomeVisible()
    await settle()
    expect(calls).toEqual([])

    // B 登出，A 重新登入並開啟檔案管理
    clearApiSession()
    signIn(sales, 'token-a2')
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const again = renderItems(sales)
    await again.render()
    await settle()
    expect(again.seen.every((items) => items.every((item) => item.name !== '李美玲的私人檔案'))).toBe(true)
    expect(latest(again).map((item) => item.name)).toEqual(['王小明的報告'])
    expect(getApiFileStoreForTest().uploaderName(4)).toBeUndefined()
  })

  it('還開著檔案頁時換人：store 立即清空，再依新的登入者讀取', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    signIn(sales, 'token-a')
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const view = renderItems(sales)
    await view.render()
    await settle()

    clearApiSession()
    expect(getApiFileStoreForTest().getSnapshot()).toEqual([])
    signIn(hr, 'token-b')
    routes['/api/files?area=personal'] = listing(hrSecret())
    await view.switchTo(hr)
    await settle()
    expect(latest(view).map((item) => item.name)).toEqual(['李美玲的私人檔案'])
  })
})

describe('API store：核對登入憑證', () => {
  // spectra-scenario: file-backend / Read response after the access token changed
  it('讀取送出後換人，晚到的回應丟棄（沒有通知 store 換人也一樣）', async () => {
    signIn(sales, 'token-a')
    const late = deferred<unknown>()
    routes['/api/files?area=personal'] = late.promise
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()

    signIn(hr, 'token-b')
    late.resolve(listing(hrSecret()))
    await settle()
    expect(store.getSnapshot().some((item) => item.name === '李美玲的私人檔案')).toBe(false)
    expect(store.uploaderName(4)).toBeUndefined()
  })

  it('同一個帳號重新登入（換了憑證）：送出前那一份的回應也丟棄', async () => {
    signIn(sales, 'token-a')
    const late = deferred<unknown>()
    routes['/api/files?area=personal'] = late.promise
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()

    signIn(sales, 'token-a2')
    late.resolve(listing(backendItem('舊憑證讀到的報告')))
    await settle()
    expect(store.getSnapshot().some((item) => item.name === '舊憑證讀到的報告')).toBe(false)
  })

  it('憑證一開始就屬於 B、清單還是 A：不送出讀取，寫入也在第一個請求前停止', async () => {
    signIn(hr, 'token-b')
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    expect(calls.filter((path) => path.startsWith('/api/files'))).toEqual([])
    expect(store.writeSession()).not.toBe(store.writeSession())
  })

  it('沒有登入憑證時照常讀取（交給 authorizedRequest 回報需要登入）', async () => {
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()
    expect(store.getSnapshot().map((item) => item.name)).toEqual(['王小明的報告'])
  })

  it('syncSession：憑證清除或換人時清空，同一位使用者重新登入時保留', async () => {
    signIn(sales, 'token-a')
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const store = createApiFileStore()
    store.setViewer(sales, [])
    await settle()

    signIn(sales, 'token-a2')
    store.syncSession()
    expect(store.viewerId()).toBe(3)
    expect(store.getSnapshot()).toHaveLength(1)

    signIn(hr, 'token-b')
    store.syncSession()
    expect(store.viewerId()).toBeNull()
    expect(store.getSnapshot()).toEqual([])
  })
})

function getApiFileStoreForTest() {
  const store = getFileStore()
  if (!('setViewer' in store)) throw new Error('不是後端模式')
  return store as ReturnType<typeof createApiFileStore>
}

// 審查（#152 andy 第三輪 1）：同一個帳號換了憑證後，第一次讀取一直停在「載入中」
describe('後端模式：同一個帳號換了登入憑證', () => {
  const personal = { type: 'personal', ownerId: 3 } as const

  /** 開著檔案頁，個人區第一次讀取還沒回來 */
  async function pendingFirstLoad() {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    signIn(sales, 'token-a')
    const old = deferred<unknown>()
    routes['/api/files?area=personal'] = old.promise
    const view = renderItems(sales)
    await view.render()
    await settle()
    return { view, old }
  }

  // spectra-scenario: file-backend / Signing in again as the same user during the first load
  it('不必切分頁或按重新載入，就用新憑證重讀並進入 ready；舊回應晚到也不會蓋掉', async () => {
    const { view, old } = await pendingFirstLoad()
    routes['/api/files?area=personal'] = listing(backendItem('新憑證讀到的報告'))
    calls.length = 0
    signIn(sales, 'token-a2')
    await settle()
    expect(calls).toEqual(['/api/files?area=personal'])
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('ready')
    expect(latest(view).map((item) => item.name)).toEqual(['新憑證讀到的報告'])

    old.resolve(listing(backendItem('舊憑證讀到的報告')))
    await settle()
    expect(latest(view).map((item) => item.name)).toEqual(['新憑證讀到的報告'])
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('ready')
  })

  it('用新憑證重讀失敗時是 failed（畫面會顯示重新載入）；舊回應晚到不會改成 ready，按重新載入可以讀到新清單', async () => {
    const { old } = await pendingFirstLoad()
    routes['/api/files?area=personal'] = new ApiError(0, '無法連線')
    signIn(sales, 'token-a2')
    await settle()
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('failed')

    old.resolve(listing(backendItem('舊憑證讀到的報告')))
    await settle()
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('failed')
    expect(getApiFileStoreForTest().getSnapshot()).toEqual([])

    // 畫面的「重新載入」（AreaStatusNotice）呼叫 reloadArea
    routes['/api/files?area=personal'] = listing(backendItem('重試讀到的報告'))
    await getApiFileStoreForTest().reloadArea(personal)
    await settle()
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('ready')
    expect(
      getApiFileStoreForTest()
        .getSnapshot()
        .map((item) => item.name),
    ).toEqual(['重試讀到的報告'])
  })

  it('同一份憑證重複通知時不重送', async () => {
    await pendingFirstLoad()
    routes['/api/files?area=personal'] = listing(backendItem('新憑證讀到的報告'))
    signIn(sales, 'token-a2')
    await settle()
    calls.length = 0
    signIn(sales, 'token-a2')
    getApiFileStoreForTest().syncSession()
    await settle()
    expect(calls).toEqual([])
  })

  it('沒開檔案頁時換了憑證：記下來，重新進入檔案管理時用新憑證讀', async () => {
    const { view } = await pendingFirstLoad()
    await view.unmount()
    routes['/api/files?area=personal'] = listing(backendItem('新憑證讀到的報告'))
    calls.length = 0
    signIn(sales, 'token-a2')
    await settle()
    expect(calls).toEqual([])

    const again = renderItems(sales)
    await again.render()
    await settle()
    expect(calls).toEqual(['/api/files?area=personal'])
    expect(latest(again).map((item) => item.name)).toEqual(['新憑證讀到的報告'])
  })
})

// 審查（#152 ke、andy 複查 ec8f00a）：舊回應比換憑證的通知早到時，首次讀取仍可能一直停在「載入中」
describe('後端模式：其他分頁換了憑證，舊回應比通知早到', () => {
  const personal = { type: 'personal', ownerId: 3 } as const

  /** 其他分頁用同一個帳號重新登入：共用儲存已是新憑證，這個分頁還沒收到 storage 通知 */
  function otherTabSignsIn(token: string) {
    const session = JSON.parse(localStorage.getItem(API_SESSION_KEY)!)
    localStorage.setItem(API_SESSION_KEY, JSON.stringify({ ...session, token }))
    expect(readApiSession()?.token).toBe(token)
  }
  const notify = () => window.dispatchEvent(new StorageEvent('storage', { key: API_SESSION_KEY }))

  async function oldResponseFirst(next: unknown) {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    signIn(sales, 'token-a')
    const old = deferred<unknown>()
    routes['/api/files?area=personal'] = old.promise
    const view = renderItems(sales)
    await view.render()
    await settle()
    calls.length = 0
    routes['/api/files?area=personal'] = next
    otherTabSignsIn('token-a2')
    old.resolve(listing(backendItem('舊憑證讀到的報告')))
    await settle()
    expect(calls).toEqual([])
    notify()
    await settle()
    return view
  }

  // spectra-scenario: file-backend / Signing in again as the same user during the first load
  it('收到通知後只用新憑證補讀個人區一次，部門區不重送，顯示新清單；同樣的通知再來一次不重送', async () => {
    const view = await oldResponseFirst(listing(backendItem('新憑證讀到的報告')))
    expect(calls).toEqual(['/api/files?area=personal'])
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('ready')
    expect(latest(view).map((item) => item.name)).toEqual(['新憑證讀到的報告'])

    notify()
    await settle()
    expect(calls).toEqual(['/api/files?area=personal'])
  })

  it('同樣的順序下新的讀取失敗時是 failed，按重新載入可以讀到新清單', async () => {
    await oldResponseFirst(new ApiError(0, '無法連線'))
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('failed')

    routes['/api/files?area=personal'] = listing(backendItem('重試讀到的報告'))
    await getApiFileStoreForTest().reloadArea(personal)
    await settle()
    expect(getApiFileStoreForTest().areaStatus(personal)).toBe('ready')
    expect(
      getApiFileStoreForTest()
        .getSnapshot()
        .map((item) => item.name),
    ).toEqual(['重試讀到的報告'])
  })

  it('已有資料的背景重讀也一樣：舊回應被丟掉後，收到通知時用新憑證補讀，不會一直顯示舊清單', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    signIn(sales, 'token-a')
    routes['/api/files?area=personal'] = listing(backendItem('第一次讀到的報告'))
    const view = renderItems(sales)
    await view.render()
    await settle()
    const old = deferred<unknown>()
    routes['/api/files?area=personal'] = old.promise
    becomeVisible()
    await settle()

    calls.length = 0
    routes['/api/files?area=personal'] = listing(backendItem('同事改過的報告'))
    otherTabSignsIn('token-a2')
    old.resolve(listing(backendItem('舊憑證讀到的報告')))
    await settle()
    notify()
    await settle()
    expect(calls).toEqual(['/api/files?area=personal'])
    expect(latest(view).map((item) => item.name)).toEqual(['同事改過的報告'])
  })
})

// 審查（#152 andy 第三輪 2）：離開檔案管理期間跳過背景重讀，回來後仍顯示舊清單
describe('後端模式：離開檔案管理期間分頁重新顯示', () => {
  // spectra-scenario: file-backend / Returning to the files page after the tab was hidden
  it('不在檔案頁時不讀；回到檔案管理時既有檔案區各補讀一次，顯示新清單', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    signIn(sales, 'token-a')
    routes['/api/files?area=personal'] = listing(backendItem('舊的報告'))
    const first = renderItems(sales)
    await first.render()
    await settle()
    expect(latest(first).map((item) => item.name)).toEqual(['舊的報告'])

    await first.unmount()
    routes['/api/files?area=personal'] = listing(backendItem('同事改過的報告'))
    calls.length = 0
    becomeVisible()
    await settle()
    expect(calls).toEqual([])

    // 兩個用到清單的畫面同時掛載：只補讀一輪
    const again = renderItems(sales)
    const other = renderItems(sales)
    await again.render()
    await other.render()
    await settle()
    expect(calls.filter((path) => path.startsWith('/api/files')).sort()).toEqual([
      '/api/files?area=department&department_id=3',
      '/api/files?area=personal',
    ])
    expect(latest(again).map((item) => item.name)).toEqual(['同事改過的報告'])
  })

  it('補讀前換了人：待重讀的記錄跟著清掉，不替新登入者讀前一位的檔案區', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
    signIn(sales, 'token-a')
    routes['/api/files?area=personal'] = listing(backendItem('王小明的報告'))
    const first = renderItems(sales)
    await first.render()
    await settle()
    await first.unmount()
    becomeVisible()
    await settle()

    clearApiSession()
    signIn(hr, 'token-b')
    routes['/api/files?area=personal'] = listing(hrSecret())
    calls.length = 0
    const b = renderItems(hr)
    await b.render()
    await settle()
    expect(calls.filter((path) => path.startsWith('/api/files')).sort()).toEqual([
      '/api/files?area=department&department_id=1',
      '/api/files?area=personal',
    ])
    expect(latest(b).map((item) => item.name)).toEqual(['李美玲的私人檔案'])
  })
})
