// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { forgetProfileInPage } from '../data/useProfile'
import { byText, click, go, mainText, memoryStorage, mountAccount, type Mounted } from '../test/mountApp'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的個人資訊頁、帳號資訊首頁與編輯頁：
 * 員工編號、職稱、Email、電話來自 GET /api/auth/me；姓名與部門來自共用的登入者資料。
 * fetch 換成假的後端：依序回應 GET /api/auth/me，並記下每次請求。
 */

type Reply = { status: number; body?: unknown } | 'network'
let replies: (Reply | Promise<Reply>)[]
let calls: string[]
let app: Mounted

const me = (fields: Record<string, unknown> = {}): Reply => ({
  status: 200,
  body: {
    message: 'ok',
    data: {
      id: '9',
      employee_no: 'E0009',
      name: '王小明',
      job_title: '業務專員',
      email: 'ming@company.test',
      phone: null,
      department: 'sales',
      ...fields,
    },
  },
})
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
function deferred() {
  let resolve!: (reply: Reply) => void
  const promise = new Promise<Reply>((done) => (resolve = done))
  return { promise, resolve }
}
/** 基本資料區每一列的「標籤: 值」 */
const rows = () =>
  Object.fromEntries(
    [...document.querySelectorAll('main dl > div')].map((row) => [
      row.querySelector('dt')?.textContent,
      row.querySelector('dd')?.textContent,
    ]),
  )
const signIn = (id: number, token: string, name: string) =>
  writeApiSession({ token, expiresAt: Date.now() + 600_000, user: { id, name, role: 'employee', department: 'sales' } })

async function open(url: string) {
  app = await mountAccount(url, 9, { storage: memoryStorage() })
  await settle()
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  forgetApiSessionInPage()
  forgetProfileInPage()
  replies = []
  calls = []
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${url.replace('https://api.test', '')}`
    calls.push(route)
    // 其他模組的 Provider 在後端模式也會讀取：一律連不上，不影響帳號資訊
    if (route !== 'GET /api/auth/me') throw new TypeError('Failed to fetch')
    const reply = await replies.shift()
    if (!reply) throw new Error('測試沒有準備 GET /api/auth/me 的回應')
    if (reply === 'network') throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(reply.body), { status: reply.status })
  })
  signIn(9, 'tok-9', '王小明')
})

afterEach(() => {
  app?.unmount()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Profile data in backend mode: pages', () => {
  // spectra-scenario: account-profile / Profile from the backend
  it('the profile page lists the backend employee number, job title, Email and phone, and no mock value', async () => {
    replies.push(me())
    await open('/account/profile')
    expect(rows()).toEqual({
      姓名: '王小明',
      員工編號: 'E0009',
      部門: '業務部',
      職稱: '業務專員',
      Email: 'ming@company.test',
      電話: '—',
    })
    expect(mainText()).not.toContain('EMP-000009')
    expect(mainText()).not.toContain('0912-345-678')
    expect(mainText()).toContain('業務部｜業務專員')
  })

  it('a phone saved in demo mode (eip.account.v1) is not shown in backend mode', async () => {
    replies.push(me({ phone: '0922-111-222' }))
    const storage = memoryStorage()
    storage.setItem('eip.account.v1', JSON.stringify({ 9: { phone: '0900-000-000' } }))
    app = await mountAccount('/account/profile', 9, { storage })
    await settle()
    expect(rows()['電話']).toBe('0922-111-222')
  })

  // spectra-scenario: account-profile / Loading and failure
  it('loading, then 無法讀取個人資料（無法連線到伺服器） with 重新載入, then the backend data', async () => {
    const pending = deferred()
    replies.push(pending.promise)
    await open('/account/profile')
    expect(mainText()).toContain('載入個人資料中…')
    expect(rows()).toEqual({})
    expect(mainText()).toContain('業務部')
    expect(mainText()).not.toContain('業務部｜')

    await act(async () => pending.resolve('network'))
    await settle()
    expect(mainText()).toContain('無法讀取個人資料（無法連線到伺服器）')

    replies.push(me())
    await click(byText('重新載入'))
    await settle()
    expect(rows()['員工編號']).toBe('E0009')
    expect(mainText()).not.toContain('無法讀取個人資料')
  })

  it('the account home page shows the backend job title, and only the department while loading', async () => {
    const pending = deferred()
    replies.push(pending.promise)
    await open('/account')
    expect(mainText()).toContain('業務部')
    expect(mainText()).not.toContain('業務部｜')
    await act(async () => pending.resolve(me({ job_title: '資深業務' })))
    await settle()
    expect(mainText()).toContain('業務部｜資深業務')
  })

  it('switching between the account pages does not read again', async () => {
    replies.push(me())
    await open('/account')
    await go(app.router, '/account/profile')
    await settle()
    expect(rows()['員工編號']).toBe('E0009')
    expect(calls.filter((call) => call === 'GET /api/auth/me')).toHaveLength(1)
  })

  // spectra-scenario: account-profile / Another user signs in
  it("another user signs in while the first request is pending: 林冠宇 never sees 王小明's data", async () => {
    const first = deferred()
    replies.push(first.promise, me({ id: '10', employee_no: 'E0010', name: '林冠宇', phone: '0933-333-333' }))
    await open('/account/profile')

    forgetApiSessionInPage()
    signIn(10, 'tok-10', '林冠宇')
    await app.setUser(10)
    await settle()
    await act(async () => first.resolve(me({ phone: '0911-999-999' })))
    await settle()
    expect(rows()['員工編號']).toBe('E0010')
    expect(rows()['電話']).toBe('0933-333-333')
    expect(mainText()).not.toContain('E0009')
    expect(mainText()).not.toContain('0911-999-999')
  })
})

/** 透過隱藏的檔案輸入框選檔，讓裁切對話框載入圖片，再按確定 */
async function chooseAvatar() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => {}, drawImage: () => {} } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,CROPPED')
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  const file = new File([new Uint8Array(16)], 'me.png', { type: 'image/png' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const dialog = () => document.querySelector('[role="dialog"]')!
  for (let attempt = 0; attempt < 20 && !dialog().querySelector('img'); attempt++) {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
  }
  const image = dialog().querySelector('img')!
  Object.defineProperty(image, 'naturalWidth', { value: 400 })
  Object.defineProperty(image, 'naturalHeight', { value: 400 })
  await act(async () => {
    image.dispatchEvent(new Event('load'))
  })
  await click(byText('確定', dialog() as HTMLElement))
}
const textInputs = () => document.querySelectorAll('main input:not([type="file"])')
const saveButton = () => byText('儲存', document.querySelector('main')!) as HTMLButtonElement

describe('Edit page in backend mode', () => {
  // spectra-scenario: account-profile / Phone is read-only
  it('電話 is read-only text with the other HR-maintained fields, there is no phone input, and 儲存 is disabled', async () => {
    replies.push(me({ phone: '0922-111-222' }))
    await open('/account/profile/edit')
    expect(rows()).toMatchObject({ 員工編號: 'E0009', 職稱: '業務專員', Email: 'ming@company.test', 電話: '0922-111-222' })
    expect(textInputs()).toHaveLength(0)
    // 電話和其他唯讀欄位一起列在「以下資料由人資部門維護」的說明底下
    const note = [...document.querySelectorAll('main p')].find(
      (element) => element.textContent === '以下資料由人資部門維護，如需修改請聯絡人資',
    )!
    const readOnlyLabels = [...note.parentElement!.querySelectorAll('dt')].map((element) => element.textContent)
    expect(readOnlyLabels).toEqual(['姓名', '員工編號', '部門', '職稱', 'Email', '電話'])
    expect(saveButton().disabled).toBe(true)
    expect(mainText()).toContain('頭像目前只存在這台瀏覽器，其他人與其他裝置看不到')
  })

  // spectra-scenario: account-profile / Save an avatar in backend mode
  it('saving a new avatar stores only the avatar locally and shows 頭像已更新', async () => {
    replies.push(me())
    await open('/account/profile/edit')
    await chooseAvatar()
    expect(saveButton().disabled).toBe(false)
    const before = calls.length
    await click(saveButton())
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('頭像已更新')
    expect(app.store.get(9)).toMatchObject({ avatar: 'data:image/jpeg;base64,CROPPED', phone: '0912-345-678' })
    expect(calls.slice(before).filter((call) => !call.startsWith('GET '))).toEqual([])
    expect(mainText()).toContain('頭像目前只存在這台瀏覽器，其他人與其他裝置看不到')
  })

  it('while the profile is loading or has failed, the read-only section shows the same message and the avatar stays editable', async () => {
    replies.push('network')
    await open('/account/profile/edit')
    expect(mainText()).toContain('無法讀取個人資料（無法連線到伺服器）')
    expect(byText('重新載入')).toBeTruthy()
    expect(byText('上傳頭像')).toBeTruthy()
    expect(mainText()).not.toContain('EMP-000009')
  })
})

describe('Edit page in demo mode keeps the phone editable', () => {
  it('there is a phone input and no local-only avatar note', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    await open('/account/profile/edit')
    expect(textInputs()).toHaveLength(1)
    expect(mainText()).not.toContain('頭像目前只存在這台瀏覽器')
  })
})
