// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearApiSession, writeApiSession } from '../../../auth/apiSession'
import { ApiError } from '../../../lib/api/client'
import { mockUsers } from '../../../mocks/users'
import { byLabel, byText, click, dialog, pageText, settle, type, visible } from '../../files/test/mountApp'
import { projectActions, RECHECK_MS } from '../actions'
import { getProjects, isProjectArchived, isProjectParticipant, projectName } from '../api'
import { loadPeople } from '../people'
import { getProjectStore, setProjectStore } from '../projectStore'
import { RELOAD_MS } from '../ProjectsSync'
import { createSeedProjects } from '../seed'
import { reloadProjects } from '../sync'
import { createBackend, deferred, RAW_DIRECTORY, rawArchived, rawProject, serve, type Backend } from '../test/fakeBackend'
import { mountProjects, unmountProjects } from '../test/mountProjects'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的專案管理：從後端讀取、定時重讀、登入者換人、各種寫入與後端拒絕時的提示。
 * 後端由 test/fakeBackend 扮演（取代 authorizedRequest）；回應怎麼轉換、每個錯誤代碼對到什麼結果在 remote.test.ts。
 */

let backend: Backend
vi.mock('../../../auth/authApi', async (original) => ({
  ...(await original<typeof import('../../../auth/authApi')>()),
  authorizedRequest: (path: string, options?: object) => backend.handle(path, options),
  authorizedEnvelope: () => Promise.reject(new ApiError(404, 'Not found')),
}))

const ADMIN = 1 // 張雅婷
const MANAGER = 8 // 陳志豪，業務部主管
const EMPLOYEE = 9 // 王小明
const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const OFFLINE = new ApiError(0, '無法連線到伺服器')
const reject = (error: unknown) => () => Promise.reject(error)

const WEBSITE = rawProject('12', '官網改版')
const three = () => [rawProject('1', '春季展會'), rawProject('2', '年度報告'), rawProject('3', '客戶回訪')]

beforeEach(() => {
  backend = createBackend()
})
afterEach(() => {
  unmountProjects()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  setVisibility('visible')
})

const apiMode = () => vi.stubEnv('VITE_API_BASE_URL', 'http://api.test')

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}
async function becomeVisible() {
  setVisibility('visible')
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}
/** 時間往前推，並讓這段時間內的計時器與 React 更新跑完 */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const flush = () => act(async () => {})

const loads = () => backend.sent('GET', '/api/projects').length
const alerts = () => visible<HTMLElement>('[role="alert"]').map((element) => element.textContent ?? '')
const memberRows = () =>
  visible<HTMLElement>('[role="table"][aria-label="專案成員"] [role="row"]')
    .slice(1)
    .map((row) => row.textContent ?? '')
const historyNames = () =>
  visible<HTMLElement>('[role="table"][aria-label="已封存的專案"] [role="row"]')
    .slice(1)
    .map((row) => row.querySelector('a')?.textContent)
const contentTabs = () => visible<HTMLElement>('[aria-label="專案內容"] [role="tab"]').map((tab) => tab.textContent?.trim())
const hasButton = (text: string) => visible<HTMLElement>('button, a').some((element) => element.textContent?.trim() === text)
const nameInput = () => visible<HTMLInputElement>('input[placeholder="輸入專案名稱"]')[0]
const dateInputs = (root: ParentNode = document.body) => visible<HTMLInputElement>('input[type="date"]', root)
const search = () => dialog()!.querySelector<HTMLInputElement>('[role="combobox"]')!
const options = () => [...document.querySelectorAll<HTMLButtonElement>('[role="listbox"][aria-label="符合的人選"] [role="option"] button')]
const check = (name: string) => {
  const row = [...dialog()!.querySelectorAll('[aria-label="部門成員"] li')].find((item) => item.textContent?.includes(name))!
  return click(row.querySelector('input[type="checkbox"], [role="checkbox"]')!)
}

/** 填好新增專案的表單（主管的部門固定是業務部） */
async function fillNewProject(name: string) {
  await click(byText('＋ 新增專案'))
  await type(nameInput(), name)
  const [start, end] = dateInputs(dialog()!)
  await type(start, '2026-12-01')
  await type(end, '2026-12-31')
}

describe('資料來源', () => {
  // spectra-scenario: project-api / 沒有設定後端網址時維持示範模式
  it('沒有設定後端網址：顯示種子專案，不發出任何後端請求', async () => {
    await mountProjects('/projects', ADMIN)
    await settle()
    expect(pageText()).toContain('官網改版')
    expect(backend.calls.filter((call) => /^\/api\/(projects|directory|departments)/.test(call.path))).toEqual([])
  })

  // spectra-scenario: project-api / 設定後端網址時讀後端
  it('設定後端網址：顯示後端的專案，沒有種子專案，也不寫入 eip.projects.v1', async () => {
    apiMode()
    serve(backend, [rawProject('1', '春季展會'), rawProject('2', '年度報告')])
    await mountProjects('/projects', MANAGER)
    await settle()
    expect(pageText()).toContain('春季展會')
    expect(pageText()).toContain('年度報告')
    expect(pageText()).not.toContain('官網改版')
    expect(localStorage.getItem('eip.projects.v1')).toBeNull()
  })

  // spectra-scenario: project-directory / 設定後端網址時不使用瀏覽器裡的專案
  it('瀏覽器裡留著示範模式的專案：後端模式不讀也不改', () => {
    const saved = JSON.stringify({ version: 1, projects: createSeedProjects() })
    localStorage.setItem('eip.projects.v1', saved)
    apiMode()
    setProjectStore(undefined)
    expect(getProjects()).toEqual([])
    expect(getProjectStore().getAll()).toEqual([])
    getProjectStore().replaceAll([], 'ready')
    expect(localStorage.getItem('eip.projects.v1')).toBe(saved)
  })

  // spectra-scenario: project-api / 不經過專案頁面也讀得到
  it('停在別的頁面（檔案管理）也會讀到專案，訂閱的人收到通知', async () => {
    apiMode()
    serve(backend, [WEBSITE])
    const app = await mountProjects('/files', EMPLOYEE)
    const notified = vi.fn()
    app.projects.subscribe(notified)
    backend.on('GET', '/api/projects', () => [rawProject('12', '官網改版 2.0')])
    await settle()
    expect(projectName('12')).toBe('官網改版')
    await becomeVisible()
    await settle()
    expect(notified).toHaveBeenCalled()
    expect(projectName('12')).toBe('官網改版 2.0')
  })

  // spectra-scenario: project-api / 還沒讀到時當作沒有專案
  // spectra-scenario: project-api / 還沒讀到時當作沒有專案 / 後端資料與唯讀介面的回答
  it('還沒讀到時當作沒有專案；讀到後依後端的資料回答', async () => {
    apiMode()
    const pending = deferred()
    serve(backend, [], [rawArchived('7', '舊官網維護')])
    backend.on('GET', '/api/projects', () => pending.promise)
    await mountProjects('/files', ADMIN)
    expect(getProjects()).toEqual([])
    expect(projectName('12')).toBeNull()
    expect(isProjectParticipant(user(EMPLOYEE), '12')).toBe(false)

    pending.resolve([WEBSITE])
    await settle()
    expect(getProjects().map((project) => project.id)).toEqual(['12'])
    expect(projectName('7')).toBeNull()
    expect(isProjectArchived('7')).toBe(true)
    expect(isProjectArchived('12')).toBe(false)
    expect(isProjectParticipant(user(EMPLOYEE), '12')).toBe(true)
    expect(isProjectParticipant(user(10), '12')).toBe(false)
    expect(isProjectParticipant(user(ADMIN), '12')).toBe(true)
  })
})

describe('讀取中、讀取失敗與沒有權限', () => {
  beforeEach(apiMode)

  // spectra-scenario: project-api / 讀到之前
  it('清單還沒回應：顯示載入中，沒有專案卡也沒有空狀態', async () => {
    serve(backend, [])
    backend.on('GET', '/api/projects', () => new Promise(() => {}))
    await mountProjects('/projects', MANAGER)
    expect(visible('[role="status"]')[0].textContent).toBe('載入中…')
    expect(pageText()).not.toContain('還沒有任何專案')
    expect(hasButton('＋ 新增專案')).toBe(false)
  })

  // spectra-scenario: project-api / 用網址直接打開專案頁
  it('直接打開專案頁：先顯示載入中而不是找不到專案，回應後顯示成員', async () => {
    const pending = deferred()
    serve(backend, [])
    backend.on('GET', '/api/projects', () => pending.promise)
    await mountProjects('/projects/12/members', EMPLOYEE)
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('找不到這個專案')

    pending.resolve([WEBSITE])
    await settle()
    expect(memberRows()).toHaveLength(2)
    expect(memberRows()[1]).toContain('王小明')
  })

  it('歷史專案在讀到之前也顯示載入中，不說沒有已封存的專案', async () => {
    serve(backend, [])
    backend.on('GET', '/api/projects/archived', () => new Promise(() => {}))
    await mountProjects('/projects/history', ADMIN)
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('沒有已封存的專案')
  })

  // spectra-scenario: project-api / 讀取失敗後重新載入
  it('第一次讀取失敗：顯示專案載入失敗；按重新載入成功後顯示專案卡', async () => {
    serve(backend, [WEBSITE])
    backend.on('GET', '/api/projects', reject(OFFLINE))
    await mountProjects('/projects', MANAGER)
    await settle()
    expect(pageText()).toContain('專案載入失敗')

    backend.on('GET', '/api/projects', () => [WEBSITE])
    await click(byText('重新載入'))
    await settle()
    expect(pageText()).not.toContain('專案載入失敗')
    expect(pageText()).toContain('官網改版')
  })

  // spectra-scenario: project-api / 後端回應沒有權限
  it('重讀時後端回 403：專案卡消失，顯示沒有權限，其他模組也讀不到', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    serve(backend, three())
    await mountProjects('/projects', MANAGER)
    await flush()
    expect(pageText()).toContain('春季展會')

    backend.on('GET', '/api/projects', reject(new ApiError(403, 'Forbidden')))
    await advance(RELOAD_MS)
    expect(pageText()).toContain('您沒有權限查看專案')
    expect(pageText()).not.toContain('春季展會')
    expect(getProjects()).toEqual([])
  })
})

describe('定時重新讀取', () => {
  beforeEach(() => {
    apiMode()
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  // spectra-scenario: project-api / 別人新增的專案自動出現
  it('別人新增的專案在下一次重讀出現', async () => {
    const list = three()
    serve(backend, list)
    await mountProjects('/projects', MANAGER)
    await flush()
    expect(pageText()).not.toContain('年終檔期')

    list.push(rawProject('4', '年終檔期'))
    await advance(RELOAD_MS)
    expect(pageText()).toContain('年終檔期')
  })

  // spectra-scenario: project-api / 分頁在背景時不讀取
  it('分頁在背景時不讀取，回到前景立即讀一次', async () => {
    serve(backend, three())
    await mountProjects('/projects', MANAGER)
    await flush()
    const before = loads()

    setVisibility('hidden')
    await advance(RELOAD_MS * 2 + 5000)
    expect(loads()).toBe(before)

    await becomeVisible()
    expect(loads()).toBe(before + 1)
  })

  // spectra-scenario: project-api / 重讀失敗時保留資料
  it('重讀失敗：專案卡還在，不顯示載入失敗', async () => {
    serve(backend, three())
    await mountProjects('/projects', MANAGER)
    await flush()

    backend.on('GET', '/api/projects', reject(OFFLINE))
    await advance(RELOAD_MS)
    expect(loads()).toBeGreaterThan(1)
    for (const name of ['春季展會', '年度報告', '客戶回訪']) expect(pageText()).toContain(name)
    expect(pageText()).not.toContain('專案載入失敗')
  })

  // spectra-scenario: project-api / 較早的回應晚回來
  it('較早發出的讀取晚回來：丟棄', async () => {
    const first = deferred()
    const second = deferred()
    serve(backend, [])
    backend.on('GET', '/api/projects', () => (loads() === 1 ? first.promise : second.promise))
    await mountProjects('/projects', MANAGER)
    await becomeVisible()
    expect(loads()).toBe(2)

    second.resolve(three())
    await flush()
    first.resolve(three().slice(0, 2))
    await flush()
    expect(pageText()).toContain('客戶回訪')
  })

  it('後端一直不回應：逾時後顯示載入失敗，不會被下一輪定時讀取蓋掉', async () => {
    serve(backend, [])
    // 和共用的請求層一樣，90 秒後以逾時結束
    backend.on('GET', '/api/projects', () => new Promise((_, fail) => setTimeout(() => fail(new ApiError(0, '伺服器沒有回應')), 90_000)))
    await mountProjects('/projects', MANAGER)
    await advance(RELOAD_MS * 2 + 1000)
    expect(loads()).toBe(1)
    expect(pageText()).toContain('載入中…')

    await advance(RELOAD_MS)
    expect(pageText()).toContain('專案載入失敗')
  })

  // spectra-scenario: project-api / 一般成員不讀歷史專案
  it('一般成員不讀已封存的專案；管理員才讀', async () => {
    serve(backend, three())
    await mountProjects('/projects', EMPLOYEE)
    await advance(RELOAD_MS)
    expect(backend.sent('GET', '/api/projects/archived')).toHaveLength(0)

    await mountProjects('/projects', ADMIN)
    await flush()
    expect(backend.sent('GET', '/api/projects/archived')).toHaveLength(1)
  })
})

describe('未封存與已封存的清單分開讀取', () => {
  beforeEach(apiMode)

  it('已封存的清單重讀失敗：未封存的專案照樣更新，先前讀到的封存專案還在', async () => {
    serve(backend, [rawProject('1', '春季展會')], [rawArchived('7', '舊案')])
    await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', () => [rawProject('1', '春季展會'), rawProject('2', '年度報告')])
    backend.on('GET', '/api/projects/archived', reject(new ApiError(500, 'Server error')))
    await becomeVisible()
    await settle()
    expect(pageText()).toContain('年度報告')
    expect(isProjectArchived('7')).toBe(true)
  })

  it('已封存的清單重讀失敗時，已經復原的專案不會同時留在封存清單', async () => {
    serve(backend, [], [rawArchived('7', '舊案')])
    await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', () => [rawProject('7', '舊案')])
    backend.on('GET', '/api/projects/archived', reject(OFFLINE))
    await becomeVisible()
    await settle()
    expect(getProjectStore().getAll()).toHaveLength(1)
    expect(isProjectArchived('7')).toBe(false)
  })

  it('已封存的清單回 403：未封存的專案照樣顯示，不變成沒有權限；封存的專案拿掉', async () => {
    serve(backend, [rawProject('1', '春季展會')], [rawArchived('7', '舊案')])
    await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects/archived', reject(new ApiError(403, 'Forbidden')))
    await becomeVisible()
    await settle()
    expect(pageText()).toContain('春季展會')
    expect(getProjectStore().getStatus()).toBe('ready')
    expect(
      getProjectStore()
        .getAll()
        .map((project) => project.id),
    ).toEqual(['1'])
  })

  it('第一次讀取時已封存的清單讀不到：工作台照樣列出專案，只有歷史專案頁顯示載入失敗；重新載入成功後列出封存的專案', async () => {
    serve(backend, [rawProject('1', '春季展會')])
    backend.on('GET', '/api/projects/archived', reject(new ApiError(500, 'Server error')))
    const app = await mountProjects('/projects', ADMIN)
    await settle()
    expect(pageText()).toContain('春季展會')
    expect(getProjects().map((project) => project.id)).toEqual(['1'])

    await act(async () => {
      await app.router.navigate('/projects/history')
    })
    expect(pageText()).toContain('專案載入失敗')
    expect(pageText()).not.toContain('沒有已封存的專案')

    backend.on('GET', '/api/projects/archived', () => [rawArchived('7', '舊案')])
    await click(byText('重新載入'))
    await settle()
    expect(historyNames()).toEqual(['舊案'])
  })

  it('第一次讀取時已封存的清單回 403：工作台照樣列出專案，歷史專案頁顯示沒有權限', async () => {
    serve(backend, [rawProject('1', '春季展會')])
    backend.on('GET', '/api/projects/archived', reject(new ApiError(403, 'Forbidden')))
    const app = await mountProjects('/projects', ADMIN)
    await settle()
    expect(pageText()).toContain('春季展會')
    await act(async () => {
      await app.router.navigate('/projects/history')
    })
    expect(pageText()).toContain('您沒有權限查看專案')
    expect(pageText()).not.toContain('沒有已封存的專案')
  })

  it('未封存的清單讀不到、已封存的清單回 403：封存的專案照樣拿掉，未封存的留著', async () => {
    serve(backend, [rawProject('1', '春季展會')], [rawArchived('7', '舊案')])
    await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', reject(new ApiError(500, 'Server error')))
    backend.on('GET', '/api/projects/archived', reject(new ApiError(403, 'Forbidden')))
    await becomeVisible()
    await settle()
    expect(
      getProjectStore()
        .getAll()
        .map((project) => project.id),
    ).toEqual(['1'])
    expect(pageText()).toContain('春季展會')
  })

  it('有寫入還沒回來時後端回 403：不等寫入，立刻清掉專案並顯示沒有權限', async () => {
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects/12/members', () => new Promise(() => {}))
    await mountProjects('/projects', MANAGER)
    await settle()
    void projectActions().addMembers(user(MANAGER), '12', [10])
    backend.on('GET', '/api/projects', reject(new ApiError(403, 'Forbidden')))
    await becomeVisible()
    await settle()
    expect(getProjectStore().getAll()).toEqual([])
    expect(pageText()).toContain('您沒有權限查看專案')
  })

  it('有寫入還沒回來時已封存的清單回 403：不等寫入，立刻拿掉封存的專案', async () => {
    serve(backend, [WEBSITE], [rawArchived('7', '舊案')])
    backend.on('POST', '/api/projects/12/members', () => new Promise(() => {}))
    await mountProjects('/projects', ADMIN)
    await settle()
    void projectActions().addMembers(user(ADMIN), '12', [10])
    backend.on('GET', '/api/projects/archived', reject(new ApiError(403, 'Forbidden')))
    await becomeVisible()
    await settle()
    expect(
      getProjectStore()
        .getAll()
        .map((project) => project.id),
    ).toEqual(['12'])
  })

  it('沒有權限之後，先前送出的寫入才成功，接著的重讀又失敗：專案不會被放回來', async () => {
    const pending = deferred()
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects/12/members', () => pending.promise)
    await mountProjects('/projects', MANAGER)
    await settle()
    const write = projectActions().addMembers(user(MANAGER), '12', [10])
    backend.on('GET', '/api/projects', reject(new ApiError(403, 'Forbidden')))
    await becomeVisible()
    await settle()
    expect(getProjectStore().getAll()).toEqual([])

    backend.on('GET', '/api/projects', reject(OFFLINE))
    pending.resolve(WEBSITE)
    let result: Awaited<typeof write> | undefined
    await act(async () => {
      result = await write
    })
    await settle()
    expect(result).toMatchObject({ ok: true })
    expect(getProjectStore().getAll()).toEqual([])
    expect(getProjects()).toEqual([])
  })

  it('已封存的清單還沒回來：未封存的專案先顯示，不等它', async () => {
    serve(backend, [rawProject('1', '春季展會')])
    backend.on('GET', '/api/projects/archived', () => new Promise(() => {}))
    await mountProjects('/projects', ADMIN)
    await settle()
    expect(pageText()).toContain('春季展會')
    expect(getProjects().map((project) => project.id)).toEqual(['1'])
  })

  it('已封存的清單還沒回來時未封存的清單回 403：立刻清掉專案，不等它', async () => {
    serve(backend, [rawProject('1', '春季展會')], [rawArchived('7', '舊案')])
    await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', reject(new ApiError(403, 'Forbidden')))
    backend.on('GET', '/api/projects/archived', () => new Promise(() => {}))
    await becomeVisible()
    await settle()
    expect(getProjectStore().getAll()).toEqual([])
    expect(pageText()).toContain('您沒有權限查看專案')
  })

  it('未封存的清單重讀失敗：已封存的清單照樣更新', async () => {
    serve(backend, [rawProject('1', '春季展會')], [rawArchived('7', '舊案')])
    await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', reject(new ApiError(500, 'Server error')))
    backend.on('GET', '/api/projects/archived', () => [rawArchived('7', '舊案'), rawArchived('8', '更舊的案')])
    await becomeVisible()
    await settle()
    expect(
      getProjectStore()
        .getAll()
        .map((project) => project.id),
    ).toEqual(['1', '7', '8'])
    expect(pageText()).toContain('春季展會')
  })

  it('兩份清單都有同一個專案：只留一筆，留更新時間比較晚的；一樣時留未封存的', async () => {
    serve(
      backend,
      [rawProject('7', '甲', { updated_at: '2026-12-20T01:00:00.000Z' }), rawProject('8', '乙'), rawProject('9', '丙')],
      [
        rawArchived('7', '甲', { updated_at: '2026-12-10T01:00:00.000Z' }),
        rawArchived('8', '乙', { updated_at: '2026-12-25T01:00:00.000Z' }),
        rawArchived('9', '丙'),
      ],
    )
    await mountProjects('/projects', ADMIN)
    await settle()
    expect(getProjectStore().getAll()).toHaveLength(3)
    expect(isProjectArchived('7')).toBe(false)
    expect(isProjectArchived('8')).toBe(true)
    expect(isProjectArchived('9')).toBe(false)
  })
})

describe('登入者換人', () => {
  beforeEach(apiMode)

  // spectra-scenario: project-api / 換人後看不到前一位的專案
  it('換人後先回到載入中，新的清單回來後只顯示新登入者的專案', async () => {
    serve(backend, three())
    const app = await mountProjects('/projects', MANAGER)
    await settle()
    expect(pageText()).toContain('春季展會')

    const pending = deferred()
    backend.on('GET', '/api/projects', () => pending.promise)
    await app.switchUser(EMPLOYEE)
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('春季展會')
    expect(getProjects()).toEqual([])

    pending.resolve([rawProject('2', '年度報告', { can_manage: false, my_role: 'member' })])
    await settle()
    expect(pageText()).toContain('年度報告')
    expect(pageText()).not.toContain('春季展會')
  })

  // spectra-scenario: project-api / 前一位的回應晚回來
  it('前一位的清單晚回來：不顯示', async () => {
    const forManager = deferred()
    const forEmployee = deferred()
    serve(backend, [])
    backend.on('GET', '/api/projects', () => (loads() === 1 ? forManager.promise : forEmployee.promise))
    const app = await mountProjects('/projects', MANAGER)
    await app.switchUser(EMPLOYEE)

    forManager.resolve(three())
    await settle()
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('春季展會')

    forEmployee.resolve([rawProject('2', '年度報告')])
    await settle()
    expect(pageText()).toContain('年度報告')
    expect(pageText()).not.toContain('春季展會')
  })

  it('前一位送出的寫入晚回來：不放進新登入者的清單；等待期間新登入者的清單照樣套用', async () => {
    const pending = deferred()
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects/12/members', () => pending.promise)
    const app = await mountProjects('/projects', MANAGER)
    await settle()
    const write = projectActions().addMembers(user(MANAGER), '12', [10])

    backend.on('GET', '/api/projects', () => [rawProject('2', '年度報告', { can_manage: false, my_role: 'member' })])
    await app.switchUser(EMPLOYEE)
    await settle()
    expect(pageText()).toContain('年度報告')

    pending.resolve(WEBSITE)
    let result: Awaited<typeof write> | undefined
    await act(async () => {
      result = await write
    })
    await settle()
    expect(result).toMatchObject({ ok: false, cancelled: true })
    expect(
      getProjectStore()
        .getAll()
        .map((project) => project.id),
    ).toEqual(['2'])
    expect(pageText()).not.toContain('官網改版')
  })

  it('前一位開著的對話框不帶給下一位（同一個分頁換人，版面沒有卸載）', async () => {
    serve(backend, [])
    const app = await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('前一位打到一半')
    await app.switchUser(11)
    await settle()
    expect(hasButton('＋ 新增專案')).toBe(true)
    expect(dialog()).toBeNull()
  })

  it('登出後換人登入（Provider 卸載再掛載）：看不到前一位的專案，也不沿用前一位的管理權限', async () => {
    serve(backend, three())
    const first = await mountProjects('/projects', ADMIN)
    await settle()
    expect(getProjects()).toHaveLength(3)

    // 新登入者的清單還沒回來
    backend.on('GET', '/api/projects', () => new Promise(() => {}))
    await mountProjects('/projects', EMPLOYEE, { keep: first })
    expect(getProjects()).toEqual([])
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('春季展會')
  })

  it('登出後換人登入而第一次讀取失敗：顯示載入失敗，不顯示前一位的專案', async () => {
    serve(backend, three())
    const first = await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', reject(OFFLINE))
    await mountProjects('/projects', EMPLOYEE, { keep: first })
    await settle()
    expect(pageText()).toContain('專案載入失敗')
    expect(pageText()).not.toContain('春季展會')
  })

  it('前一位開了兩個頁籤，下一位只看得到其中一個專案：兩個頁籤都不帶過去', async () => {
    const both = [WEBSITE, rawProject('13', '年度報告')]
    serve(backend, both)
    const app = await mountProjects('/projects/12/tasks', MANAGER)
    await settle()
    await act(async () => {
      await app.router.navigate('/projects/13/tasks')
    })
    await act(async () => {
      await app.router.navigate('/projects')
    })
    expect(sessionStorage.getItem('eip.projectTabs.8')).toBe(JSON.stringify({ projectIds: ['12', '13'] }))

    backend.on('GET', '/api/projects', () => [WEBSITE])
    await app.switchUser(EMPLOYEE)
    await settle()
    expect(pageText()).toContain('官網改版')
    expect(visible('[aria-label^="關閉「"]')).toHaveLength(0)
    expect(sessionStorage.getItem('eip.projectTabs.9') ?? '').not.toContain('"12"')
    expect(sessionStorage.getItem('eip.projectTabs.8')).toBe(JSON.stringify({ projectIds: ['12', '13'] }))
  })

  it('換人時不拿前一位的專案清單去整理新登入者存著的頁籤', async () => {
    serve(backend, [WEBSITE])
    const app = await mountProjects('/projects', MANAGER)
    await settle()
    // 王小明先前在這個瀏覽器分頁開過專案 13 的頁籤
    sessionStorage.setItem('eip.projectTabs.9', JSON.stringify({ projectIds: ['13'] }))

    backend.on('GET', '/api/projects', () => [rawProject('13', '年度報告')])
    await app.switchUser(EMPLOYEE)
    await settle()
    expect(visible('[aria-label="關閉「年度報告」"]')).toHaveLength(1)
  })

  it('換人後通訊錄也重新讀取', async () => {
    serve(backend, three())
    const app = await mountProjects('/projects', MANAGER)
    await settle()
    await app.switchUser(EMPLOYEE)
    await settle()
    expect(backend.sent('GET', '/api/directory')).toHaveLength(2)
  })

  // spectra-scenario: project-api / 頁籤不帶給下一位
  it('前一位打開的專案頁籤不帶給下一位', async () => {
    serve(backend, [WEBSITE])
    const app = await mountProjects('/projects/12/tasks', MANAGER)
    await settle()
    expect(visible('[aria-label="關閉「官網改版」"]')).toHaveLength(1)
    await act(async () => {
      await app.router.navigate('/projects')
    })

    await app.switchUser(EMPLOYEE)
    await settle()
    expect(pageText()).toContain('官網改版')
    expect(visible('[aria-label="關閉「官網改版」"]')).toHaveLength(0)
    expect(sessionStorage.getItem('eip.projectTabs.8')).toContain('"12"')
    expect(sessionStorage.getItem('eip.projectTabs.9') ?? '').not.toContain('"12"')
    expect(sessionStorage.getItem('eip.projectTabs')).toBeNull()
  })

  it('重新整理後（清單還沒回來）存著的頁籤不會被清掉', async () => {
    sessionStorage.setItem('eip.projectTabs.8', JSON.stringify({ projectIds: ['12'] }))
    const pending = deferred()
    serve(backend, [])
    backend.on('GET', '/api/projects', () => pending.promise)
    const first = await mountProjects('/files', MANAGER)
    // mountProjects 會清空 sessionStorage，所以掛好之後再放一次，接著換到專案工作台
    sessionStorage.setItem('eip.projectTabs.8', JSON.stringify({ projectIds: ['12'] }))
    await mountProjects('/projects', MANAGER, { keep: first })
    expect(sessionStorage.getItem('eip.projectTabs.8')).toContain('"12"')

    pending.resolve([WEBSITE])
    await settle()
    expect(visible('[aria-label="關閉「官網改版」"]')).toHaveLength(1)
  })
})

describe('新增專案', () => {
  beforeEach(apiMode)

  // spectra-scenario: project-api / 主管新增專案
  it('主管新增專案：送出後端的欄位，成功後工作台馬上出現', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    backend.on('POST', '/api/projects', () => rawProject('30', '年終檔期', { start_date: '2026-12-01', end_date: '2026-12-31' }))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    await type(search(), '王')
    await click(options()[0])
    const before = loads()
    await click(byText('建立'))
    await settle()

    expect(backend.sent('POST', '/api/projects')[0].body).toEqual({
      name: '年終檔期',
      description: '',
      department_id: 3,
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      member_ids: [9],
    })
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 專案已建立')
    // 成功後立刻重新讀取一次清單
    expect(loads()).toBe(before + 1)
    list.push(rawProject('30', '年終檔期'))
    await click(byText('確定'))
    await becomeVisible()
    await settle()
    expect(dialog()).toBeNull()
    expect(pageText()).toContain('年終檔期')
  })

  it('建立成功的專案不用等重讀就在 store 裡', async () => {
    serve(backend, [WEBSITE])
    backend.on('GET', '/api/projects', () => (loads() === 1 ? [WEBSITE] : new Promise(() => {})))
    backend.on('POST', '/api/projects', () => rawProject('30', '年終檔期'))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    await click(byText('建立'))
    await settle()
    expect(projectName('30')).toBe('年終檔期')
  })

  // spectra-scenario: project-api / 欄位沒填好時不送出
  it('名稱空白：顯示欄位錯誤，不發出請求', async () => {
    serve(backend, [WEBSITE])
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('')
    await click(byText('建立'))
    await settle()
    expect(pageText()).toContain('請輸入專案名稱')
    expect(backend.sent('POST')).toHaveLength(0)
    expect(backend.sent('GET', '/api/departments')).toHaveLength(0)
  })

  // spectra-scenario: project-api / 讀不到部門對照時不送出
  it('讀不到部門對照：顯示原因，不送出，表單內容保留', async () => {
    serve(backend, [WEBSITE])
    backend.on('GET', '/api/departments', reject(OFFLINE))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    await click(byText('建立'))
    await settle()
    expect(alerts().join()).toContain('讀不到部門的對照資料，請稍後再試')
    expect(alerts().join()).not.toContain('無法確認')
    expect(backend.sent('POST')).toHaveLength(0)
    expect(nameInput().value).toBe('年終檔期')
  })

  // spectra-scenario: project-api / 後端拒絕一次寫入
  it('後端拒絕（部門不在權限內）：錯誤顯示在部門欄位，輸入的內容還在', async () => {
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects', reject(new ApiError(403, 'Forbidden', 'OUT_OF_SCOPE')))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    await click(byText('建立'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('新增專案')
    expect(dialog()!.textContent).toContain('只能選擇自己的部門')
    expect(nameInput().value).toBe('年終檔期')
    expect(dateInputs(dialog()!)[1].value).toBe('2026-12-31')
  })

  // spectra-scenario: project-api / 建立專案時連線中斷
  it('送出後連線中斷：說無法確認是否完成，表單保留，並重新讀取', async () => {
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects', reject(OFFLINE))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    const before = loads()
    await click(byText('建立'))
    await settle()
    expect(alerts().join()).toContain('無法連線到伺服器，無法確認是否已經完成，請先查看目前的專案，再決定要不要重試')
    expect(dialog()?.getAttribute('aria-label')).toBe('新增專案')
    expect(nameInput().value).toBe('年終檔期')
    expect(loads()).toBe(before + 1)
  })

  // spectra-scenario: project-api / 建立途中關閉對話框
  it('建立途中按取消：請求被取消，不顯示錯誤；工作台提醒先確認有沒有建立，按「知道了」後消失', async () => {
    const pending = deferred()
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects', () => pending.promise)
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    await click(byText('建立'))
    await settle()
    expect(backend.sent('POST')).toHaveLength(1)

    await click(byText('取消', dialog()!))
    expect(dialog()).toBeNull()
    expect(backend.sent('POST')[0].signal?.aborted).toBe(true)

    pending.resolve(rawProject('30', '年終檔期'))
    await settle()
    expect(dialog()).toBeNull()
    expect(alerts()).toEqual([])
    expect(projectName('30')).toBeNull()
    expect(pageText()).toContain('剛才取消的新增專案可能已經送出')

    await click(byText('知道了'))
    expect(pageText()).not.toContain('剛才取消的新增專案可能已經送出')
  })

  it('請求還沒送出就取消（還在讀部門對照）：不提醒', async () => {
    serve(backend, [WEBSITE])
    backend.on('GET', '/api/departments', () => new Promise(() => {}))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    await click(byText('建立'))
    await settle()
    await click(byText('取消', dialog()!))
    await settle()
    expect(backend.sent('POST')).toEqual([])
    expect(pageText()).not.toContain('剛才取消的新增專案可能已經送出')
  })
})

describe('修改設定與封存', () => {
  beforeEach(apiMode)

  // spectra-scenario: project-api / 只送改過的欄位
  it('只改結束日：只送 end_date，成功後專案頁顯示新的日期', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    backend.on('PATCH', '/api/projects/12', () => (list[0] = rawProject('12', '官網改版', { end_date: '2027-02-28' })))
    await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    await type(dateInputs()[1], '2027-02-28')
    await click(byText('儲存'))
    await settle()
    expect(backend.sent('PATCH')[0].body).toEqual({ end_date: '2027-02-28' })
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 變更已儲存')
    expect(visible('section[aria-label="官網改版"] header')[0].textContent).toMatch(/2027.02.28/)
  })

  it('沒有改任何欄位就按儲存：不發出請求', async () => {
    serve(backend, [WEBSITE])
    await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    await click(byText('儲存'))
    await settle()
    expect(backend.sent('PATCH')).toHaveLength(0)
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 變更已儲存')
  })

  // spectra-scenario: project-api / 擁有者封存專案
  it('擁有者封存：專案從工作台消失，頁籤關閉', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    backend.on('PUT', '/api/projects/12/archive', () => {
      list.length = 0
      return { id: '12' }
    })
    const app = await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    await click(byText('封存專案'))
    await click(byText('封存', dialog()!))
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects')
    expect(pageText()).not.toContain('官網改版')
    expect(visible('[aria-label="關閉「官網改版」"]')).toHaveLength(0)
    expect(pageText()).not.toContain('找不到這個專案')
  })

  // spectra-scenario: project-api / 管理員封存專案
  it('管理員封存：專案從工作台消失，出現在歷史專案', async () => {
    const list = [rawProject('12', '官網改版', { my_role: null })]
    const archived: unknown[] = []
    serve(backend, list, archived)
    backend.on('PUT', '/api/projects/12/archive', () => {
      archived.push(rawArchived('12', '官網改版', { my_role: null }))
      list.length = 0
      return { id: '12' }
    })
    const app = await mountProjects('/projects/12/settings', ADMIN)
    await settle()
    await click(byText('封存專案'))
    await click(byText('封存', dialog()!))
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects')
    expect(visible('section[aria-label="專案工作台"]')[0].textContent).not.toContain('官網改版')

    await act(async () => {
      await app.router.navigate('/projects/history')
    })
    expect(historyNames()).toEqual(['官網改版'])
  })

  // spectra-scenario: project-api / 儲存設定時專案已被別人封存
  it('儲存時專案已被別人封存：顯示提示並重新讀取，輸入的內容還在', async () => {
    serve(backend, [WEBSITE])
    backend.on('PATCH', '/api/projects/12', reject(new ApiError(409, 'Project is archived', 'PROJECT_ARCHIVED')))
    await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    await type(nameInput(), '官網改版第二期')
    const before = loads()
    await click(byText('儲存'))
    await settle()
    expect(alerts()).toEqual(['這個專案已封存，無法修改'])
    expect(nameInput().value).toBe('官網改版第二期')
    expect(loads()).toBe(before + 1)
  })

  // spectra-scenario: project-api / 後端回應 502
  it('封存時後端回 502：說無法確認是否完成，不當成封存成功', async () => {
    serve(backend, [WEBSITE])
    backend.on('PUT', '/api/projects/12/archive', reject(new ApiError(502, 'HTTP 502')))
    const app = await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    await click(byText('封存專案'))
    await click(byText('封存', dialog()!))
    await settle()
    expect(alerts().join()).toContain('無法確認是否已經完成')
    expect(app.router.state.location.pathname).toBe('/projects/12/settings')
    expect(projectName('12')).toBe('官網改版')
  })

  it('改到一半時專案被別人封存（管理員）：轉到成員分頁，不會停在空白的設定頁', async () => {
    const list = [rawProject('12', '官網改版', { my_role: null })]
    const archived: unknown[] = []
    serve(backend, list, archived)
    const app = await mountProjects('/projects/12/settings', ADMIN)
    await settle()
    await type(nameInput(), '改到一半')

    archived.push(rawArchived('12', '官網改版', { my_role: null, can_manage: false }))
    list.length = 0
    await becomeVisible()
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects/12/members')
    expect(dialog()).toBeNull()
    expect(memberRows()).toHaveLength(2)
  })

  it('封存的回應回來前，定時重讀不會先把專案頁換成找不到專案', async () => {
    const pending = deferred()
    const list = [WEBSITE]
    serve(backend, list)
    backend.on('PUT', '/api/projects/12/archive', () => pending.promise)
    const app = await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    await click(byText('封存專案'))
    await click(byText('封存', dialog()!))

    // 後端已經封存，但封存的回應還沒到；這時剛好重讀了一次
    list.length = 0
    await becomeVisible()
    await settle()
    expect(pageText()).not.toContain('找不到這個專案')
    expect(app.router.state.location.pathname).toBe('/projects/12/settings')
    expect(backend.sent('PUT')[0].signal?.aborted).toBe(false)

    pending.resolve({ id: '12' })
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects')
    expect(pageText()).not.toContain('官網改版')
  })

  it('離開設定頁時取消儲存中的請求', async () => {
    serve(backend, [WEBSITE])
    backend.on('PATCH', '/api/projects/12', () => new Promise(() => {}))
    const app = await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    await type(nameInput(), '官網改版第二期')
    await click(byText('儲存'))
    await settle()
    await act(async () => {
      await app.router.navigate('/projects')
    })
    await click(byText('確定放棄', dialog()!))
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects')
    expect(backend.sent('PATCH')[0].signal?.aborted).toBe(true)
  })
})

describe('成員', () => {
  beforeEach(apiMode)
  const solo = () => rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })

  // spectra-scenario: project-api / 邀請成員
  it('邀請兩位：送出數字 id，成員分頁用後端回傳的姓名', async () => {
    const invited = rawProject('12', '官網改版', {
      people: [
        [8, '陳志豪', 'sales', 'owner'],
        [9, '王曉明', 'sales', 'member'],
        [10, '林冠宇', 'sales', 'member'],
      ],
    })
    const list = [solo()]
    serve(backend, list)
    backend.on('POST', '/api/projects/12/members', () => {
      list[0] = invited
      return invited
    })
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')
    await check('林冠宇')
    await click(byText('送出邀請'))
    await settle()
    expect(backend.sent('POST')[0].body).toEqual({ member_ids: [9, 10] })
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 已邀請 2 位成員')
    await click(byText('確定'))
    expect(memberRows()).toHaveLength(3)
    expect(memberRows()[1]).toContain('王曉明')
  })

  // spectra-scenario: project-api / 移除成員
  it('移除成員：成功後成員分頁不再有這位', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    backend.on('DELETE', '/api/projects/12/members/9', () => {
      list[0] = solo()
      return undefined
    })
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('移除'))
    await click(byText('確定移除'))
    await settle()
    expect(backend.sent('DELETE')).toHaveLength(1)
    expect(dialog()).toBeNull()
    expect(memberRows()).toHaveLength(1)
    expect(alerts()).toEqual([])
  })

  // spectra-scenario: project-api / 要移除的人已經不是成員
  it('要移除的人已經不是成員：不顯示錯誤，重新讀取後名單不含這位', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    backend.on('DELETE', '/api/projects/12/members/9', () => {
      list[0] = solo()
      return Promise.reject(new ApiError(404, 'Member not found'))
    })
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    const before = loads()
    await click(byText('移除'))
    await click(byText('確定移除'))
    await settle()
    expect(alerts()).toEqual([])
    expect(loads()).toBe(before + 1)
    expect(memberRows()).toHaveLength(1)
  })

  it('擁有者不能被移除：顯示後端對應的提示', async () => {
    serve(backend, [WEBSITE])
    backend.on('DELETE', '/api/projects/12/members/9', reject(new ApiError(409, 'Owner', 'OWNER_NOT_REMOVABLE')))
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('移除'))
    await click(byText('確定移除'))
    await settle()
    expect(alerts()).toEqual(['專案擁有者不能被移除'])
    expect(memberRows()).toHaveLength(2)
  })

  // spectra-scenario: project-api / 邀請的人已停用
  it('邀請的人已停用：列出是誰，已選的人還在', async () => {
    serve(backend, [solo()])
    backend.on(
      'POST',
      '/api/projects/12/members',
      reject(new ApiError(400, 'Invalid members', 'INVALID_MEMBER', [], { employee_ids: ['9'] })),
    )
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')
    await check('林冠宇')
    await click(byText('送出邀請'))
    await settle()
    expect(alerts()).toEqual(['有些人已不存在或已停用：王小明'])
    expect(dialog()!.textContent).toContain('已選成員（2）')
  })

  it('選的人在送出前已經被別人加入：不說已邀請 0 位，改說都已經是成員', async () => {
    const list = [solo()]
    serve(backend, list)
    backend.on('POST', '/api/projects/12/members', () => WEBSITE)
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')

    // 別人先把王小明加進來，這個分頁重讀到新的名單
    list[0] = WEBSITE
    await becomeVisible()
    await settle()
    await click(byText('送出邀請'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('邀請成員')
    expect(alerts()).toEqual(['所選的人都已經是專案成員'])
  })

  it('送出邀請途中關閉對話框：請求被取消', async () => {
    serve(backend, [solo()])
    backend.on('POST', '/api/projects/12/members', () => new Promise(() => {}))
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')
    await click(byText('送出邀請'))
    await settle()
    await click(byText('取消', dialog()!))
    expect(dialog()).toBeNull()
    expect(backend.sent('POST')[0].signal?.aborted).toBe(true)
  })
})

describe('成員分頁的操作狀態', () => {
  beforeEach(apiMode)
  const solo = () => rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })

  it('移除確認開著時換到另一個專案：對話框不帶過去，不會移除另一個專案的成員', async () => {
    serve(backend, [WEBSITE, rawProject('13', '春季展會')])
    const app = await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('移除'))
    expect(dialog()?.getAttribute('aria-label')).toBe('確定移除成員？')
    await act(async () => {
      await app.router.navigate('/projects/13/members')
    })
    await settle()
    expect(pageText()).toContain('春季展會')
    expect(dialog()).toBeNull()
    expect(backend.sent('DELETE')).toEqual([])
  })

  it('邀請對話框開著時換到另一個專案：對話框和選到的人不帶過去', async () => {
    serve(backend, [solo(), rawProject('13', '春季展會', { people: [[8, '陳志豪', 'sales', 'owner']] })])
    const app = await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')
    await act(async () => {
      await app.router.navigate('/projects/13/members')
    })
    await settle()
    expect(dialog()).toBeNull()
  })

  it('等待期間別人也加了成員：只算這次送出的人', async () => {
    const both = rawProject('12', '官網改版', {
      people: [
        [8, '陳志豪', 'sales', 'owner'],
        [9, '王小明', 'sales', 'member'],
        [10, '林冠宇', 'sales', 'member'],
      ],
    })
    serve(backend, [solo()])
    backend.on('POST', '/api/projects/12/members', () => both)
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')
    await click(byText('送出邀請'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 已邀請 1 位成員')
    expect(dialog()!.textContent).toContain('王小明 已加入專案')
    expect(dialog()!.textContent).not.toContain('林冠宇')
  })

  it('送出邀請等待回應時：已選的人不能移除，人選清單收起來', async () => {
    serve(backend, [solo()])
    backend.on('POST', '/api/projects/12/members', () => new Promise(() => {}))
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')
    await type(search(), '林')
    expect(options()).toHaveLength(1)
    await click(byText('送出邀請'))
    await settle()
    const remove = dialog()!.querySelector<HTMLButtonElement>('button[aria-label="移除 王小明"]')!
    expect(remove.disabled).toBe(true)
    expect(options()).toEqual([])
    expect(dialog()!.textContent).toContain('已選成員（1）')
  })

  it('新增專案等待回應時：已選的初始成員不能移除', async () => {
    serve(backend, [])
    backend.on('POST', '/api/projects', () => new Promise(() => {}))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('新案')
    await type(search(), '王')
    await click(options()[0])
    await click(byText('建立'))
    await settle()
    expect(dialog()!.querySelector<HTMLButtonElement>('button[aria-label="移除 王小明"]')!.disabled).toBe(true)
  })
})

describe('對話框開著的時候狀況變了', () => {
  beforeEach(apiMode)
  const confirmButton = (text: string) => [...dialog()!.querySelectorAll('button')].find((button) => button.textContent?.trim() === text)!

  it('移除確認開著時管理權限被收回：留著對話框說明原因，不能送出', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    await mountProjects('/projects/12/members', ADMIN)
    await settle()
    await click(byText('移除'))
    list[0] = rawProject('12', '官網改版', { archived_at: '2026-12-10T01:00:00.000Z', archived_by: '8' })
    backend.on('GET', '/api/projects', () => [])
    backend.on('GET', '/api/projects/archived', () => list)
    await becomeVisible()
    await settle()
    expect(confirmButton('確定移除').disabled).toBe(true)
    expect(alerts()).toEqual(['這個專案已封存，或您已經不能管理它的成員'])
    expect(backend.sent('DELETE')).toEqual([])
  })

  it('移除確認開著時這個人已經被別人移除：不能送出', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('移除'))
    list[0] = rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })
    await becomeVisible()
    await settle()
    expect(confirmButton('確定移除').disabled).toBe(true)
    expect(alerts()).toEqual(['這位成員已經不在專案裡'])
  })

  it('邀請對話框開著時專案被封存：不能送出邀請', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    await mountProjects('/projects/12/members', ADMIN)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('林冠宇')
    backend.on('GET', '/api/projects', () => [])
    backend.on('GET', '/api/projects/archived', () => [rawArchived('12', '官網改版')])
    await becomeVisible()
    await settle()
    expect(confirmButton('送出邀請').disabled).toBe(true)
    expect(alerts()).toEqual(['這個專案已封存，或您已經不能管理它的成員'])
    expect(backend.sent('POST')).toEqual([])
  })

  it('永久刪除確認開著時專案被別人復原：不能送出', async () => {
    serve(backend, [], [rawArchived('7', '舊官網維護', { my_role: null })])
    await mountProjects('/projects/history', ADMIN)
    await settle()
    await click(byLabel('刪除「舊官網維護」'))
    backend.on('GET', '/api/projects', () => [rawProject('7', '舊官網維護')])
    backend.on('GET', '/api/projects/archived', () => [])
    await becomeVisible()
    await settle()
    expect(confirmButton('永久刪除').disabled).toBe(true)
    expect(alerts()).toEqual(['這個專案已經不在封存狀態，請關閉後重新確認'])
    expect(backend.sent('DELETE')).toEqual([])
  })
})

describe('取消之後', () => {
  beforeEach(() => {
    apiMode()
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  it('建立途中取消：立即重讀一次，3 秒後再讀一次，後端晚一點才做完的專案也會出現', async () => {
    const list: unknown[] = []
    serve(backend, list)
    backend.on('POST', '/api/projects', () => new Promise(() => {}))
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('年終檔期')
    await click(byText('建立'))
    await settle()
    const before = loads()
    await click(byText('取消', dialog()!))
    await settle()
    expect(loads()).toBe(before + 1)
    expect(pageText()).not.toContain('年終檔期')

    // 後端在取消之後才把專案建好
    list.push(rawProject('30', '年終檔期'))
    await advance(RECHECK_MS)
    expect(loads()).toBe(before + 2)
    expect(pageText()).toContain('年終檔期')
  })
})

describe('同時有兩筆寫入', () => {
  beforeEach(apiMode)

  it('寫入開始時作廢了還沒回來的讀取，寫入失敗時補讀一次', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    backend.on('DELETE', '/api/projects/12/members/8', reject(new ApiError(409, 'Owner', 'OWNER_NOT_REMOVABLE')))
    await mountProjects('/projects/12/members', MANAGER)
    await settle()

    // 這一次重讀還沒回來，寫入就開始了：它被作廢，讀到的新名稱不會套用
    const slow = deferred()
    backend.on('GET', '/api/projects', () => slow.promise)
    await becomeVisible()
    const before = loads()
    const write = projectActions().removeMember(user(MANAGER), '12', 8)
    backend.on('GET', '/api/projects', () => [rawProject('12', '官網改版 2.0')])
    slow.resolve([rawProject('12', '官網改版 2.0')])
    await act(async () => {
      await write
    })
    await settle()
    expect(loads()).toBe(before + 1)
    expect(pageText()).toContain('官網改版 2.0')
  })

  it('修改的回應回來之前專案已經被永久刪除：不會把它放回來', async () => {
    const editing = deferred()
    const archived = [rawArchived('7', '舊官網維護', { my_role: null })]
    serve(backend, [], archived)
    backend.on('PATCH', '/api/projects/7', () => editing.promise)
    backend.on('DELETE', '/api/projects/7', () => {
      archived.length = 0
      return undefined
    })
    await mountProjects('/projects/history', ADMIN)
    await settle()
    const actions = projectActions()
    const edit = actions.update(user(ADMIN), '7', { name: '改名' })
    await act(async () => {
      await actions.remove(user(ADMIN), '7')
    })
    expect(projectName('7')).toBeNull()

    // 之後的重新讀取都不回來，只看晚到的修改結果怎麼處理
    backend.on('GET', '/api/projects', () => new Promise(() => {}))
    backend.on('GET', '/api/projects/archived', () => new Promise(() => {}))
    editing.resolve(rawArchived('7', '改名', { my_role: null }))
    let result: Awaited<typeof edit> | undefined
    await act(async () => {
      result = await edit
    })
    expect(result).toMatchObject({ ok: true })
    expect(projectName('7')).toBeNull()
    expect(getProjectStore().getAll()).toEqual([])
  })

  it('同一個專案比較早送出的寫入晚回來：不蓋掉比較晚送出的結果', async () => {
    const first = deferred()
    const second = deferred()
    serve(backend, [WEBSITE])
    backend.on('PATCH', '/api/projects/12', (call) => ((call.body as { name: string }).name === '第一版' ? first.promise : second.promise))
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    // 之後的重新讀取都不回來，只看兩筆寫入的結果怎麼放
    backend.on('GET', '/api/projects', () => new Promise(() => {}))
    const actions = projectActions()
    const older = actions.update(user(MANAGER), '12', { name: '第一版' })
    const newer = actions.update(user(MANAGER), '12', { name: '第二版' })

    second.resolve(rawProject('12', '第二版'))
    await act(async () => {
      await newer
    })
    expect(projectName('12')).toBe('第二版')

    first.resolve(rawProject('12', '第一版'))
    let result: Awaited<typeof older> | undefined
    await act(async () => {
      result = await older
    })
    expect(result).toMatchObject({ ok: true, project: { name: '第二版' } })
    expect(projectName('12')).toBe('第二版')
  })

  it('前一筆成功後的重讀因後一筆還沒回來而沒套用，後一筆失敗時補讀一次', async () => {
    const list = [WEBSITE]
    const adding = deferred()
    const removing = deferred()
    serve(backend, list)
    backend.on('POST', '/api/projects/12/members', () => adding.promise)
    backend.on('DELETE', '/api/projects/12/members/8', () => removing.promise)
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    const actions = projectActions()
    const first = actions.addMembers(user(MANAGER), '12', [10])
    const second = actions.removeMember(user(MANAGER), '12', 8)

    // 這期間別人改了專案名稱；前一筆成功後的重讀讀到了，但後一筆還在等，不套用
    list[0] = rawProject('12', '官網改版 2.0')
    const before = loads()
    adding.resolve(WEBSITE)
    await act(async () => {
      await first
    })
    await settle()
    expect(loads()).toBe(before + 1)
    expect(pageText()).not.toContain('官網改版 2.0')

    removing.reject(new ApiError(409, 'Owner', 'OWNER_NOT_REMOVABLE'))
    await act(async () => {
      await second
    })
    await settle()
    expect(loads()).toBe(before + 2)
    expect(pageText()).toContain('官網改版 2.0')
  })
})

describe('歷史專案', () => {
  beforeEach(apiMode)

  // spectra-scenario: project-api / 復原
  it('復原：專案離開歷史專案，回到工作台', async () => {
    const list: unknown[] = []
    const archived = [rawArchived('7', '舊官網維護', { my_role: null })]
    serve(backend, list, archived)
    backend.on('PUT', '/api/projects/7/restore', () => {
      archived.length = 0
      list.push(rawProject('7', '舊官網維護', { my_role: null }))
      return list[0]
    })
    await mountProjects('/projects/history', ADMIN)
    await settle()
    expect(historyNames()).toEqual(['舊官網維護'])
    expect(visible('[role="table"][aria-label="已封存的專案"]')[0].textContent).toContain('張雅婷')

    await click(byLabel('復原「舊官網維護」'))
    await click(byText('復原', dialog()!))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 專案已復原')
    expect(pageText()).toContain('沒有已封存的專案')
    expect(getProjects().map((project) => project.id)).toEqual(['7'])
  })

  // spectra-scenario: project-api / 永久刪除
  it('永久刪除：專案從歷史專案消失，其他模組查不到', async () => {
    const archived = [rawArchived('7', '舊官網維護', { my_role: null })]
    serve(backend, [], archived)
    backend.on('DELETE', '/api/projects/7', () => {
      archived.length = 0
      return undefined
    })
    await mountProjects('/projects/history', ADMIN)
    await settle()
    expect(isProjectArchived('7')).toBe(true)

    await click(byLabel('刪除「舊官網維護」'))
    await click(byText('永久刪除', dialog()!))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 專案已刪除')
    expect(pageText()).toContain('沒有已封存的專案')
    expect(isProjectArchived('7')).toBe(false)
  })

  it('復原時專案已經不在封存狀態：顯示提示並重新讀取', async () => {
    serve(backend, [], [rawArchived('7', '舊官網維護', { my_role: null })])
    backend.on('PUT', '/api/projects/7/restore', reject(new ApiError(409, 'Not archived', 'NOT_ARCHIVED')))
    await mountProjects('/projects/history', ADMIN)
    await settle()
    const before = loads()
    await click(byLabel('復原「舊官網維護」'))
    await click(byText('復原', dialog()!))
    await settle()
    expect(alerts()).toEqual(['這個專案已經不在封存狀態'])
    expect(loads()).toBe(before + 1)
  })
})

describe('人員資料來自後端', () => {
  beforeEach(apiMode)

  // spectra-scenario: project-api / 成員姓名用後端的
  it('成員的姓名與部門用後端回傳的，示範名單沒有的人也顯示得出來', async () => {
    serve(backend, [
      rawProject('12', '官網改版', {
        people: [
          [8, '陳志豪', 'sales', 'owner'],
          [99, '王大同', 'it', 'member'],
        ],
      }),
    ])
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    expect(memberRows()[1]).toContain('王大同')
    expect(memberRows()[1]).toContain('資訊部')
    expect(pageText()).not.toContain('未知使用者')
  })

  // spectra-scenario: project-api / 邀請對象來自通訊錄
  it('邀請對象只來自通訊錄；已經是成員的人不能選', async () => {
    serve(backend, [rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })])
    backend.on('GET', '/api/directory', () => [
      { id: '8', name: '陳志豪', job_grade: 'manager', department: 'sales' },
      { id: '21', name: '陳小華', job_grade: 'staff', department: 'it' },
      { id: '22', name: '陳大文', job_grade: 'staff', department: 'hr' },
    ])
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await type(search(), '陳')
    expect(options().map((option) => option.textContent)).toEqual(['陳志豪業務部已加入', '陳小華資訊部', '陳大文人資部'])
    expect(options().filter((option) => !option.disabled)).toHaveLength(2)

    // 示範人員名單裡的王小明不在通訊錄，搜尋不到
    await type(search(), '王')
    expect(options()).toHaveLength(0)
  })

  it('打開邀請對話框時重讀通訊錄：登入之後才新增的同事也找得到', async () => {
    serve(backend, [rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })])
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    backend.on('GET', '/api/directory', () => [...RAW_DIRECTORY, { id: '31', name: '趙新人', job_grade: 'staff', department: 'sales' }])
    await click(byText('＋ 邀請成員'))
    await settle()
    await type(search(), '趙')
    expect(options().map((option) => option.textContent)).toEqual(['趙新人業務部'])
  })

  // spectra-scenario: project-api / 通訊錄讀取失敗
  it('通訊錄讀取失敗：對話框提示並可重試，成功後搜尋得到人', async () => {
    serve(backend, [rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })])
    backend.on('GET', '/api/directory', reject(OFFLINE))
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    expect(dialog()!.textContent).toContain('人員名單載入失敗')

    backend.on('GET', '/api/directory', () => RAW_DIRECTORY)
    await click(byText('重試', dialog()!))
    await settle()
    expect(dialog()!.textContent).not.toContain('人員名單載入失敗')
    await type(search(), '王')
    expect(options().map((option) => option.textContent)).toEqual(['王小明業務部'])
  })

  it('重讀通訊錄時後端回 403：先前的名單不再拿來選人，對話框提示載入失敗', async () => {
    serve(backend, [rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })])
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    backend.on('GET', '/api/directory', reject(new ApiError(403, 'Forbidden')))
    await click(byText('＋ 邀請成員'))
    await settle()
    expect(dialog()!.textContent).toContain('人員名單載入失敗')
    await type(search(), '王')
    expect(options()).toEqual([])
  })

  it('後端說邀請的人已停用：重讀通訊錄，這個人不再出現在人選裡', async () => {
    serve(backend, [rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })])
    backend.on(
      'POST',
      '/api/projects/12/members',
      reject(new ApiError(400, 'Invalid members', 'INVALID_MEMBER', [], { employee_ids: ['9'] })),
    )
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('王小明')
    await settle()
    const before = backend.sent('GET', '/api/directory').length
    backend.on('GET', '/api/directory', () => RAW_DIRECTORY.filter((person) => person.id !== '9'))
    await click(byText('送出邀請'))
    await settle()
    expect(alerts()).toEqual(['有些人已不存在或已停用：王小明'])
    expect(backend.sent('GET', '/api/directory')).toHaveLength(before + 1)
    expect(dialog()!.querySelector('[aria-label="部門成員"]')!.textContent).not.toContain('王小明')
    // 已選的人裡不在新名單的也拿掉，不留一個查不到姓名的標籤
    expect(dialog()!.textContent).toContain('已選成員（0）')
  })

  it('選好人之後通訊錄回 403：已選的人從名單拿掉並提示，不會被送出', async () => {
    serve(backend, [rawProject('12', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']] })])
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await settle()
    await check('王小明')
    expect(dialog()!.textContent).toContain('已選成員（1）')

    backend.on('GET', '/api/directory', reject(new ApiError(403, 'Forbidden')))
    await act(async () => {
      await loadPeople()
    })
    expect(dialog()!.textContent).toContain('已選成員（0）')
    expect(dialog()!.textContent).toContain('已選的 1 位已不在人員名單，已從已選名單移除')
    await click(byText('送出邀請'))
    await settle()
    expect(backend.sent('POST')).toEqual([])
  })

  it('新增專案選好初始成員之後通訊錄回 403：成員拿掉，其他已填的內容還在', async () => {
    serve(backend, [])
    await mountProjects('/projects', MANAGER)
    await settle()
    await fillNewProject('新案')
    await settle()
    await type(search(), '王')
    await click(options()[0])
    expect(dialog()!.querySelector('button[aria-label="移除 王小明"]')).not.toBeNull()

    backend.on('GET', '/api/directory', reject(new ApiError(403, 'Forbidden')))
    await act(async () => {
      await loadPeople()
    })
    expect(dialog()!.querySelector('button[aria-label^="移除 "]')).toBeNull()
    expect(dialog()!.textContent).toContain('已選的 1 位已不在人員名單')
    expect(nameInput().value).toBe('新案')
  })

  // spectra-scenario: project-api / 以後端的 can_manage 為準
  it('後端說不能管理：即使是建立者，也沒有設定分頁與成員的管理按鈕', async () => {
    serve(backend, [rawProject('12', '官網改版', { can_manage: false })])
    const app = await mountProjects('/projects/12/settings', MANAGER)
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects/12/members')
    expect(contentTabs()).toEqual(['任務', '檔案', '成員'])
    expect(hasButton('儲存')).toBe(false)
    expect(hasButton('封存專案')).toBe(false)
    expect(hasButton('＋ 邀請成員')).toBe(false)
    expect(hasButton('移除')).toBe(false)
  })

  it('後端說可以管理：不是建立者的主管也有設定分頁', async () => {
    serve(backend, [rawProject('12', '官網改版', { people: [[2, '李美玲', 'hr', 'owner']], can_manage: true, my_role: null })])
    await mountProjects('/projects/12/members', ADMIN)
    await settle()
    expect(contentTabs()).toContain('設定')
  })
})

describe('任務與檔案分頁（兩個模組都已接後端）', () => {
  const notes = () => visible<HTMLElement>('[role="note"]').map((note) => note.textContent)
  const TASK = {
    id: '116',
    revision: 1,
    title: '整理首頁文案',
    description: '',
    department: 'sales',
    kind: 'project',
    project_id: '12',
    project_name: '官網改版',
    project_archived: false,
    assignee_id: String(EMPLOYEE),
    assignee_name: '王小明',
    deadline: null,
    status: 'todo',
    return_reason: null,
    can_manage: false,
    submissions: [],
  }
  afterEach(clearApiSession)

  it('後端模式：任務分頁列出後端這個專案的任務，兩個分頁都沒有「尚未連接後端」的說明（#153）', async () => {
    apiMode()
    serve(backend, [WEBSITE])
    backend.on('GET', '/api/tasks?project_id=12', () => [TASK])
    const app = await mountProjects('/projects', EMPLOYEE)
    // mountProjects 會清空 localStorage，登入憑證要在掛載後寫入；任務派發送請求前會核對登入者
    writeApiSession({ user: user(EMPLOYEE), token: 'token', expiresAt: Date.now() + 60_000 })
    await settle()
    // 工作台的專案卡也會讀這個專案的任務（#179），所以只算進入任務分頁之後多出來的請求
    const before = backend.sent('GET', '/api/tasks?project_id=12').length
    await act(async () => {
      await app.router.navigate('/projects/12/tasks')
    })
    await settle()
    expect(backend.sent('GET', '/api/tasks?project_id=12')).toHaveLength(before + 1)
    expect(pageText()).toContain('整理首頁文案')
    expect(notes()).toEqual([])
    expect(pageText()).not.toContain('尚未連接後端')

    await act(async () => {
      await app.router.navigate('/projects/12/files')
    })
    await settle()
    expect(notes()).toEqual([])
  })

  it('示範模式：兩個分頁都沒有說明，也不讀後端的任務', async () => {
    const app = await mountProjects('/projects/website-refresh/tasks', EMPLOYEE)
    await settle()
    expect(notes()).toEqual([])
    await act(async () => {
      await app.router.navigate('/projects/website-refresh/files')
    })
    await settle()
    expect(notes()).toEqual([])
    expect(backend.sent('GET', /^\/api\/tasks/)).toEqual([])
  })
})

describe('第四輪審查後補上的行為', () => {
  beforeEach(apiMode)
  const FORBIDDEN = new ApiError(403, 'Forbidden')
  const storeIds = () =>
    getProjectStore()
      .getAll()
      .map((project) => project.id)
  const confirmButton = (text: string) => [...dialog()!.querySelectorAll('button')].find((button) => button.textContent?.trim() === text)!
  const reload = () =>
    act(async () => {
      await reloadProjects()
    })

  // spectra-scenario: project-api / 沒有權限之後寫入的結果不放回專案
  it('兩筆寫入還沒回來時後端回 403：兩筆先後成功、接著的重讀都失敗，專案不會被放回來', async () => {
    const replies = [deferred(), deferred()]
    const [first, second] = replies
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects/12/members', () => replies.shift()!.promise)
    await mountProjects('/projects', MANAGER)
    await settle()
    const writeA = projectActions().addMembers(user(MANAGER), '12', [10])
    const writeB = projectActions().addMembers(user(MANAGER), '12', [10])
    backend.on('GET', '/api/projects', reject(FORBIDDEN))
    await becomeVisible()
    await settle()
    expect(storeIds()).toEqual([])

    backend.on('GET', '/api/projects', reject(OFFLINE))
    first.resolve(WEBSITE)
    await act(async () => {
      await writeA
    })
    await settle()
    expect(storeIds()).toEqual([])

    second.resolve(WEBSITE)
    let result: Awaited<typeof writeB> | undefined
    await act(async () => {
      result = await writeB
    })
    await settle()
    expect(result).toMatchObject({ ok: true })
    expect(storeIds()).toEqual([])
    expect(getProjects()).toEqual([])
    expect(pageText()).toContain('您沒有權限查看專案')
  })

  it('兩筆寫入的回應順序相反時也一樣：專案不會被放回來', async () => {
    const replies = [deferred(), deferred()]
    const [first, second] = replies
    serve(backend, [WEBSITE])
    backend.on('POST', '/api/projects/12/members', () => replies.shift()!.promise)
    await mountProjects('/projects', MANAGER)
    await settle()
    const writeA = projectActions().addMembers(user(MANAGER), '12', [10])
    const writeB = projectActions().addMembers(user(MANAGER), '12', [10])
    backend.on('GET', '/api/projects', reject(FORBIDDEN))
    await becomeVisible()
    await settle()
    backend.on('GET', '/api/projects', reject(OFFLINE))
    second.resolve(WEBSITE)
    await act(async () => {
      await writeB
    })
    await settle()
    first.resolve(WEBSITE)
    await act(async () => {
      await writeA
    })
    await settle()
    expect(storeIds()).toEqual([])
  })

  // spectra-scenario: project-api / 沒有權限之後重新讀取失敗
  it('沒有權限之後重新讀取：未封存的清單仍讀不到、已封存的清單成功，歷史專案不會被放回來；未封存的清單讀到後才恢復', async () => {
    serve(backend, [rawProject('1', '春季展會')], [rawArchived('7', '舊案')])
    await mountProjects('/projects', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', reject(FORBIDDEN))
    await becomeVisible()
    await settle()
    expect(storeIds()).toEqual([])

    backend.on('GET', '/api/projects', reject(OFFLINE))
    await reload()
    await settle()
    expect(storeIds()).toEqual([])
    expect(pageText()).toContain('您沒有權限查看專案')

    backend.on('GET', '/api/projects', () => [rawProject('1', '春季展會')])
    await reload()
    await settle()
    expect(storeIds()).toEqual(['1', '7'])
    expect(pageText()).toContain('春季展會')
  })

  it('沒有權限之後重新讀取還沒回來：已封存的清單先回來，也不把歷史專案放回來', async () => {
    serve(backend, [rawProject('1', '春季展會')], [rawArchived('7', '舊案')])
    await mountProjects('/projects/history', ADMIN)
    await settle()
    backend.on('GET', '/api/projects', reject(FORBIDDEN))
    await becomeVisible()
    await settle()
    expect(pageText()).toContain('您沒有權限查看專案')

    backend.on('GET', '/api/projects', () => new Promise(() => {}))
    void reloadProjects()
    await settle()
    expect(storeIds()).toEqual([])
    expect(pageText()).not.toContain('沒有已封存的專案')
    expect(historyNames()).toEqual([])
  })

  it('已封存的清單沒有權限之後，兩筆封存先後成功、重讀失敗：封存的專案不留在 store', async () => {
    const replies = [deferred(), deferred()]
    const [first, second] = replies
    serve(backend, [rawProject('1', '春季展會'), rawProject('2', '年度報告')], [rawArchived('7', '舊案')])
    backend.on('PUT', /^\/api\/projects\/\d+\/archive$/, () => replies.shift()!.promise)
    await mountProjects('/projects', ADMIN)
    await settle()
    const writeA = projectActions().archive(user(ADMIN), '1')
    const writeB = projectActions().archive(user(ADMIN), '2')
    backend.on('GET', '/api/projects/archived', reject(FORBIDDEN))
    await becomeVisible()
    await settle()
    expect(storeIds()).toEqual(['1', '2'])

    backend.on('GET', '/api/projects', reject(OFFLINE))
    backend.on('GET', '/api/projects/archived', reject(OFFLINE))
    first.resolve(undefined)
    await act(async () => {
      await writeA
    })
    await settle()
    second.resolve(undefined)
    await act(async () => {
      await writeB
    })
    await settle()
    expect(
      getProjectStore()
        .getAll()
        .filter((project) => project.archivedAt !== null),
    ).toEqual([])
    // 舊的未封存版本也不能留著：工作台與 store 都查不到這兩個專案
    expect(getProjects().map((project) => project.id)).toEqual([])
    expect(storeIds()).toEqual([])
  })

  // spectra-scenario: project-api / 只有已封存的清單沒有權限時一般專案的寫入照常套用
  describe('寫入還沒回來時，只有已封存的清單回 403（未封存的清單照常讀到），接著的重讀都失敗', () => {
    const memberIds = () =>
      getProjects()
        .find((project) => project.id === '12')
        ?.members.map((member) => member.userId)
        .sort((x, y) => x - y)
    /** 管理員開工作台，暫停一筆寫入的回應；期間已封存的清單回 403，之後兩份清單都連不上 */
    async function archivedDeniedWhile<T>(method: 'POST' | 'PUT' | 'PATCH', path: string, start: () => Promise<T>) {
      const reply = deferred()
      serve(backend, [WEBSITE], [rawArchived('7', '舊案')])
      backend.on(method, path, () => reply.promise)
      await mountProjects('/projects', ADMIN)
      await settle()
      expect(storeIds().sort()).toEqual(['12', '7'])
      const write = start()
      backend.on('GET', '/api/projects/archived', reject(FORBIDDEN))
      await becomeVisible()
      await settle()
      // 舊案 7 已移除，工作台還有 12
      expect(storeIds()).toEqual(['12'])
      backend.on('GET', '/api/projects', reject(OFFLINE))
      backend.on('GET', '/api/projects/archived', reject(OFFLINE))
      return { reply, write }
    }
    const finish = async <T,>(write: Promise<T>) => {
      let result: T | undefined
      await act(async () => {
        result = await write
      })
      await settle()
      return result
    }

    it('邀請成員成功：專案 12 的成員立即包含新加入的人', async () => {
      const { reply, write } = await archivedDeniedWhile('POST', '/api/projects/12/members', () =>
        projectActions().addMembers(user(ADMIN), '12', [10]),
      )
      reply.resolve(
        rawProject('12', '官網改版', {
          people: [
            [8, '陳志豪', 'sales', 'owner'],
            [9, '王小明', 'sales', 'member'],
            [10, '李美玲', 'sales', 'member'],
          ],
        }),
      )
      expect(await finish(write)).toMatchObject({ ok: true })
      expect(memberIds()).toEqual([8, 9, 10])
      expect(storeIds()).toEqual(['12'])
    })

    it('改名稱成功：工作台立即顯示新的名稱', async () => {
      const { reply, write } = await archivedDeniedWhile('PATCH', '/api/projects/12', () =>
        projectActions().update(user(ADMIN), '12', { name: '官網改版第二期' }),
      )
      reply.resolve(rawProject('12', '官網改版第二期'))
      expect(await finish(write)).toMatchObject({ ok: true })
      expect(getProjects().map((project) => project.name)).toEqual(['官網改版第二期'])
    })

    it('封存成功：工作台立即移除專案 12；已封存的清單還沒有權限，store 也不留它', async () => {
      const { reply, write } = await archivedDeniedWhile('PUT', '/api/projects/12/archive', () =>
        projectActions().archive(user(ADMIN), '12'),
      )
      reply.resolve(undefined)
      expect(await finish(write)).toMatchObject({ ok: true })
      expect(getProjects().map((project) => project.id)).toEqual([])
      expect(storeIds()).toEqual([])
    })

    it('已封存的清單重新讀到之後，封存的專案才載入', async () => {
      const { reply, write } = await archivedDeniedWhile('PUT', '/api/projects/12/archive', () =>
        projectActions().archive(user(ADMIN), '12'),
      )
      reply.resolve(undefined)
      await finish(write)
      serve(backend, [], [rawArchived('7', '舊案'), rawArchived('12', '官網改版')])
      await reload()
      await settle()
      expect(getProjects().map((project) => project.id)).toEqual([])
      expect(storeIds().sort()).toEqual(['12', '7'])
    })

    it('未封存的清單回 403 時仍然不套用：撤權前送出的寫入不把專案放回來', async () => {
      const reply = deferred()
      serve(backend, [WEBSITE], [rawArchived('7', '舊案')])
      backend.on('PUT', '/api/projects/12/archive', () => reply.promise)
      await mountProjects('/projects', ADMIN)
      await settle()
      const write = projectActions().archive(user(ADMIN), '12')
      backend.on('GET', '/api/projects', reject(FORBIDDEN))
      await becomeVisible()
      await settle()
      expect(storeIds()).toEqual([])
      backend.on('GET', '/api/projects', reject(OFFLINE))
      backend.on('GET', '/api/projects/archived', reject(OFFLINE))
      reply.resolve(undefined)
      expect(await finish(write)).toMatchObject({ ok: true })
      expect(storeIds()).toEqual([])
      expect(getProjects()).toEqual([])
    })
  })

  // spectra-scenario: project-api / 未封存的清單讀不到時歷史專案照樣顯示
  it('管理員第一次進歷史專案：未封存的清單讀不到、已封存的清單成功，照樣列出歷史專案', async () => {
    serve(backend, [], [rawArchived('7', '舊案')])
    backend.on('GET', '/api/projects', reject(OFFLINE))
    await mountProjects('/projects/history', ADMIN)
    await settle()
    expect(pageText()).not.toContain('專案載入失敗')
    expect(historyNames()).toEqual(['舊案'])
  })

  it('未封存的清單比較晚才失敗、或一直沒回來：歷史專案都照樣列出', async () => {
    const pending = deferred()
    serve(backend, [], [rawArchived('7', '舊案')])
    backend.on('GET', '/api/projects', () => pending.promise)
    await mountProjects('/projects/history', ADMIN)
    await settle()
    expect(historyNames()).toEqual(['舊案'])
    pending.reject(OFFLINE)
    await settle()
    expect(historyNames()).toEqual(['舊案'])
    expect(pageText()).not.toContain('專案載入失敗')
  })

  it('未封存的清單先失敗、已封存的清單還沒回來：歷史專案顯示載入中，回來後列出', async () => {
    const pending = deferred()
    serve(backend, [])
    backend.on('GET', '/api/projects', reject(OFFLINE))
    backend.on('GET', '/api/projects/archived', () => pending.promise)
    await mountProjects('/projects/history', ADMIN)
    await settle()
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('沒有已封存的專案')
    pending.resolve([rawArchived('7', '舊案')])
    await settle()
    expect(historyNames()).toEqual(['舊案'])
  })

  it('未封存的清單回 403：歷史專案頁仍顯示沒有權限', async () => {
    serve(backend, [], [rawArchived('7', '舊案')])
    backend.on('GET', '/api/projects', reject(FORBIDDEN))
    await mountProjects('/projects/history', ADMIN)
    await settle()
    expect(pageText()).toContain('您沒有權限查看專案')
    expect(historyNames()).toEqual([])
  })

  // spectra-scenario: project-api / 權限收回再恢復後舊的對話框不能送出
  it('邀請對話框開著時管理權限被收回又恢復：選好的人不能直接送出，關掉重開才行', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('＋ 邀請成員'))
    await check('林冠宇')
    list[0] = rawProject('12', '官網改版', { can_manage: false, my_role: 'member' })
    await becomeVisible()
    await settle()
    expect(confirmButton('送出邀請').disabled).toBe(true)

    list[0] = WEBSITE
    await becomeVisible()
    await settle()
    expect(confirmButton('送出邀請').disabled).toBe(true)
    expect(alerts()).toEqual(['管理權限剛才變動過，請關閉後重新操作'])
    await click(confirmButton('送出邀請'))
    expect(backend.sent('POST')).toEqual([])

    await click(byText('取消', dialog()!))
    await click(byText('＋ 邀請成員'))
    expect(dialog()!.textContent).toContain('已選成員（0）')
    expect(confirmButton('送出邀請').disabled).toBe(false)
    expect(alerts()).toEqual([])
  })

  it('移除確認開著時管理權限被收回又恢復：不能直接送出，關掉重開才行', async () => {
    const list = [WEBSITE]
    serve(backend, list)
    await mountProjects('/projects/12/members', MANAGER)
    await settle()
    await click(byText('移除'))
    list[0] = rawProject('12', '官網改版', { can_manage: false, my_role: 'member' })
    await becomeVisible()
    await settle()
    list[0] = WEBSITE
    await becomeVisible()
    await settle()
    expect(confirmButton('確定移除').disabled).toBe(true)
    expect(alerts()).toEqual(['管理權限剛才變動過，請關閉後重新操作'])
    expect(backend.sent('DELETE')).toEqual([])

    await click(byText('取消', dialog()!))
    await click(byText('移除'))
    expect(confirmButton('確定移除').disabled).toBe(false)
  })

  it('歷史專案的確認視窗開著時已封存清單的權限被收回又恢復：視窗已關閉，要重新點才能送出', async () => {
    serve(backend, [], [rawArchived('7', '舊官網維護', { my_role: null })])
    await mountProjects('/projects/history', ADMIN)
    await settle()
    await click(byLabel('刪除「舊官網維護」'))
    backend.on('GET', '/api/projects/archived', reject(FORBIDDEN))
    await becomeVisible()
    await settle()
    expect(pageText()).toContain('您沒有權限查看專案')

    backend.on('GET', '/api/projects/archived', () => [rawArchived('7', '舊官網維護', { my_role: null })])
    await reload()
    await settle()
    expect(historyNames()).toEqual(['舊官網維護'])
    expect(dialog()).toBeNull()
    expect(backend.sent('DELETE')).toEqual([])
  })
})
