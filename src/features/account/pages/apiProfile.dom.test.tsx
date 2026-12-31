// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { forgetProfileInPage } from '../data/useProfile'
import { byText, click, dialog, field, go, mainText, memoryStorage, mountAccount, type, visible, type Mounted } from '../test/mountApp'

/*
 * 後端模式（設定了 VITE_API_BASE_URL）的個人資訊頁、帳號資訊首頁與編輯頁：
 * 員工編號、職稱、Email、電話、頭像來自 GET /api/auth/me；姓名與部門來自共用的登入者資料。
 * 本人改電話（PATCH /api/auth/me）、上傳與移除頭像（PUT／DELETE /api/auth/me/avatar）存到後端。
 * fetch 換成假的後端：GET /api/auth/me 依序回應 replies，寫入依序回應 writes，並記下每次請求與送出的內容。
 */

type Reply = { status: number; body?: unknown } | 'network'
let replies: (Reply | Promise<Reply>)[]
let writes: (Reply | Promise<Reply>)[]
let calls: string[]
/** 寫入請求送出的內容：JSON 是解析後的物件，multipart 是 FormData */
let sent: { route: string; body: unknown }[]
const WRITE_ROUTES = ['PATCH /api/auth/me', 'PUT /api/auth/me/avatar', 'DELETE /api/auth/me/avatar']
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
      avatar_url: null,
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

/** 目前頁面（隱藏的分頁不算）的頭像：有圖片時是 img（回傳網址），否則是顯示姓名第一個字的方塊（回傳 'initial'） */
const avatarOf = (name = '王小明') => {
  const [element] = visible(`main [aria-label="${name}的頭像"], main img[alt="${name}的頭像"]`)
  if (!element) return undefined
  return element instanceof HTMLImageElement ? element.getAttribute('src') : 'initial'
}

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
  writes = []
  calls = []
  sent = []
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${url.replace('https://api.test', '')}`
    calls.push(route)
    const isWrite = WRITE_ROUTES.includes(route)
    // 其他模組的 Provider 在後端模式也會讀取：一律連不上，不影響帳號資訊
    if (route !== 'GET /api/auth/me' && !isWrite) throw new TypeError('Failed to fetch')
    if (isWrite) sent.push({ route, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body })
    const reply = await (isWrite ? writes : replies).shift()
    if (!reply) throw new Error(`測試沒有準備 ${route} 的回應`)
    if (reply === 'network') throw new TypeError('Failed to fetch')
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), { status: reply.status })
  })
  signIn(9, 'tok-9', '王小明')
})

afterEach(() => {
  app?.unmount()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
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

  // spectra-scenario: account-profile / Profile from the backend
  it('the profile page and the account home page show the backend avatar', async () => {
    replies.push(me({ avatar_url: 'https://files.test/a.jpg' }))
    await open('/account/profile')
    expect(avatarOf()).toBe('https://files.test/a.jpg')
    await go(app.router, '/account')
    await settle()
    expect(avatarOf()).toBe('https://files.test/a.jpg')
  })

  it('a phone and an avatar saved in eip.account.v1 are not shown in backend mode', async () => {
    replies.push(me({ phone: '0922-111-222' }))
    const storage = memoryStorage()
    storage.setItem('eip.account.v1', JSON.stringify({ 9: { phone: '0900-000-000', avatar: 'data:image/jpeg;base64,LOCAL' } }))
    app = await mountAccount('/account/profile', 9, { storage })
    await settle()
    expect(rows()['電話']).toBe('0922-111-222')
    expect(avatarOf()).toBe('initial')
  })

  it('while loading, the avatar shows the name initial even with a locally saved avatar', async () => {
    replies.push(deferred().promise)
    const storage = memoryStorage()
    storage.setItem('eip.account.v1', JSON.stringify({ 9: { avatar: 'data:image/jpeg;base64,LOCAL' } }))
    app = await mountAccount('/account', 9, { storage })
    await settle()
    expect(avatarOf()).toBe('initial')
  })

  // spectra-scenario: account-profile / Expired avatar address
  it('an avatar image that fails to load shows the initial, reads again in the background, then shows the new address', async () => {
    replies.push(me({ avatar_url: 'https://files.test/old.jpg' }))
    await open('/account/profile')
    const reread = deferred()
    replies.push(reread.promise)
    await act(async () => {
      visible('main img')[0].dispatchEvent(new Event('error'))
    })
    expect(avatarOf()).toBe('initial')
    expect(rows()['員工編號']).toBe('E0009')
    expect(mainText()).not.toContain('載入個人資料中…')
    expect(calls.filter((call) => call === 'GET /api/auth/me')).toHaveLength(2)

    await act(async () => reread.resolve(me({ avatar_url: 'https://files.test/new.jpg' })))
    await settle()
    expect(avatarOf()).toBe('https://files.test/new.jpg')
  })

  // spectra-scenario: account-profile / New avatar address expires later
  it('a new address that loaded once and expires on another page reads again and shows the next address', async () => {
    replies.push(me({ avatar_url: 'https://files.test/a.jpg' }), me({ avatar_url: 'https://files.test/b.jpg' }))
    await open('/account/profile')
    await act(async () => {
      visible('main img')[0].dispatchEvent(new Event('error'))
    })
    await settle()
    expect(avatarOf()).toBe('https://files.test/b.jpg')
    await act(async () => {
      visible('main img')[0].dispatchEvent(new Event('load'))
    })

    replies.push(me({ avatar_url: 'https://files.test/c.jpg' }))
    await go(app.router, '/account')
    await settle()
    await act(async () => {
      visible('main img')[0].dispatchEvent(new Event('error'))
    })
    await settle()
    expect(avatarOf()).toBe('https://files.test/c.jpg')
    expect(calls.filter((call) => call === 'GET /api/auth/me')).toHaveLength(3)
  })

  it('the address from the new read failing right away does not read again', async () => {
    replies.push(me({ avatar_url: 'https://files.test/a.jpg' }), me({ avatar_url: 'https://files.test/b.jpg' }))
    await open('/account/profile')
    await act(async () => {
      visible('main img')[0].dispatchEvent(new Event('error'))
    })
    await settle()
    await act(async () => {
      visible('main img')[0].dispatchEvent(new Event('error'))
    })
    await settle()
    expect(avatarOf()).toBe('initial')
    expect(calls.filter((call) => call === 'GET /api/auth/me')).toHaveLength(2)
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
    await act(async () => first.resolve(me({ phone: '0911-999-999', avatar_url: 'https://files.test/ming.jpg' })))
    await settle()
    expect(rows()['員工編號']).toBe('E0010')
    expect(rows()['電話']).toBe('0933-333-333')
    expect(avatarOf('林冠宇')).toBe('initial')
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
/** 讓 localStorage 讀取拋錯（暫時讀不到登入資料）；回傳的 spy 用 mockRestore 還原 */
const breakStorageRead = () =>
  vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError')
  })
const textInputs = () => document.querySelectorAll('main input:not([type="file"])')
const saveButton = () => byText('儲存', document.querySelector('main')!) as HTMLButtonElement

describe('Edit page in backend mode', () => {
  // spectra-scenario: account-profile / Phone is editable
  it('the phone is an input prefilled with the backend value, with the backend hint, and 儲存 is disabled until something changes', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    await open('/account/profile/edit')
    expect(field('電話').value).toBe('0912-345-678')
    expect(mainText()).toContain('選填，格式為 09XX-XXX-XXX')
    expect(mainText()).not.toContain('選填，只能包含數字、空白與 - +')
    expect(rows()).toMatchObject({ 員工編號: 'E0009', 職稱: '業務專員', Email: 'ming@company.test' })
    expect(rows()).not.toHaveProperty('電話')
    expect(saveButton().disabled).toBe(true)
    await type(field('電話'), '0987-654-321')
    expect(saveButton().disabled).toBe(false)
    await type(field('電話'), '0912-345-678')
    expect(saveButton().disabled).toBe(true)
  })

  it('a null backend phone is an empty input', async () => {
    replies.push(me({ phone: null }))
    await open('/account/profile/edit')
    expect(field('電話').value).toBe('')
  })

  it('the avatar area shows the backend avatar and no local-only note', async () => {
    replies.push(me({ avatar_url: 'https://files.test/a.jpg' }))
    await open('/account/profile/edit')
    expect(avatarOf()).toBe('https://files.test/a.jpg')
    expect(byText('移除')).toBeTruthy()
    expect(mainText()).not.toContain('頭像目前只存在這台瀏覽器')
  })

  // spectra-scenario: account-profile / Backend phone format
  // spectra-scenario: account-profile / Backend phone format / phone inputs
  it.each([
    ['0912-345-678', '0912-345-678'],
    [' 0912345678 ', '0912-345-678'],
    ['', null],
  ])('phone %j is sent as %j', async (input, value) => {
    replies.push(me({ phone: '0922-000-000' }))
    writes.push(me({ phone: value }))
    await open('/account/profile/edit')
    await type(field('電話'), input)
    await click(saveButton())
    expect(sent).toEqual([{ route: 'PATCH /api/auth/me', body: { phone: value } }])
    expect(dialog()?.textContent).toContain('資料已更新')
  })

  // spectra-scenario: account-profile / Backend phone format
  // spectra-scenario: account-profile / Backend phone format / phone inputs
  it.each(['0912 345 678', '+886912345678'])('phone %j shows 電話格式為 09XX-XXX-XXX and sends nothing', async (input) => {
    replies.push(me())
    await open('/account/profile/edit')
    await type(field('電話'), input)
    await click(saveButton())
    expect(mainText()).toContain('電話格式為 09XX-XXX-XXX')
    expect(mainText()).toContain('有 1 個欄位格式不符')
    expect(sent).toEqual([])
    // 編輯欄位後錯誤消失
    await type(field('電話'), '0912')
    expect(mainText()).not.toContain('電話格式為 09XX-XXX-XXX')
  })

  // spectra-scenario: account-profile / Same phone in another form
  it('the same number in another accepted form is not a change: 儲存 stays disabled', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    await open('/account/profile/edit')
    await type(field('電話'), '0912345678')
    expect(saveButton().disabled).toBe(true)
    await type(field('電話'), '0912345679')
    expect(saveButton().disabled).toBe(false)
  })

  it('the same number in another form with a new avatar sends only the avatar and the field shows the saved form', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    writes.push({ status: 200, body: { message: 'ok', data: { avatar_url: 'https://files.test/b.jpg' } } })
    await open('/account/profile/edit')
    await type(field('電話'), '0912345678')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['PUT /api/auth/me/avatar'])
    expect(dialog()?.textContent).toContain('頭像已更新')
    expect(field('電話').value).toBe('0912-345-678')
  })

  // spectra-scenario: account-profile / Unchanged phone in an old format
  it('a backend phone in an old format is not checked when only the avatar changes', async () => {
    replies.push(me({ phone: '02-2345-6789' }))
    writes.push({ status: 200, body: { message: 'ok', data: { avatar_url: 'https://files.test/b.jpg' } } })
    await open('/account/profile/edit')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(mainText()).not.toContain('電話格式為 09XX-XXX-XXX')
    expect(sent.map((request) => request.route)).toEqual(['PUT /api/auth/me/avatar'])
    expect(dialog()?.textContent).toContain('頭像已更新')
  })

  // spectra-scenario: account-profile / Cancel editing in backend mode
  it('取消 sends no write and the profile page still shows the backend phone and avatar', async () => {
    replies.push(me({ phone: '0912-345-678', avatar_url: 'https://files.test/a.jpg' }))
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    await click(byText('取消'))
    await settle()
    expect(app.router.state.location.pathname).toBe('/account/profile')
    expect(sent).toEqual([])
    expect(rows()['電話']).toBe('0912-345-678')
    expect(avatarOf()).toBe('https://files.test/a.jpg')
  })

  it('while the profile is loading or has failed, the read-only section shows the same message, there is no phone input, and the avatar stays editable', async () => {
    replies.push('network')
    await open('/account/profile/edit')
    expect(mainText()).toContain('無法讀取個人資料（無法連線到伺服器）')
    expect(byText('重新載入')).toBeTruthy()
    expect(byText('上傳頭像')).toBeTruthy()
    expect(textInputs()).toHaveLength(0)
    expect(mainText()).not.toContain('EMP-000009')
    await chooseAvatar()
    expect(saveButton().disabled).toBe(true)
  })
})

describe('Saving profile changes to the backend', () => {
  // spectra-scenario: account-profile / Save phone and avatar
  it('sends the phone, then the avatar, shows 頭像已更新, and the profile page shows both without another read', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    writes.push(me({ phone: '0987-654-321' }), { status: 200, body: { message: 'ok', data: { avatar_url: 'https://files.test/b.jpg' } } })
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me', 'PUT /api/auth/me/avatar'])
    expect(sent[0].body).toEqual({ phone: '0987-654-321' })
    const file = (sent[1].body as FormData).get('file') as File
    expect(file.type).toBe('image/jpeg')
    expect(dialog()?.textContent).toContain('頭像已更新')
    // 後端模式不寫入 eip.account.v1：帳號資料仍是示範資料的電話、沒有頭像
    expect(app.store.get(9)).toMatchObject({ phone: '0912-345-678', avatar: null })

    await click(byText('返回個人資訊頁'))
    await settle()
    expect(rows()['電話']).toBe('0987-654-321')
    expect(avatarOf()).toBe('https://files.test/b.jpg')
    expect(calls.filter((call) => call === 'GET /api/auth/me')).toHaveLength(1)
  })

  // spectra-scenario: account-profile / Remove the avatar
  it('移除 then 儲存 sends only DELETE, shows 頭像已更新, and every account page shows the initial', async () => {
    replies.push(me({ avatar_url: 'https://files.test/a.jpg' }))
    writes.push({ status: 204 })
    await open('/account/profile/edit')
    await click(byText('移除'))
    await click(saveButton())
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['DELETE /api/auth/me/avatar'])
    expect(dialog()?.textContent).toContain('頭像已更新')
    await click(byText('返回個人資訊頁'))
    await settle()
    expect(avatarOf()).toBe('initial')
    await go(app.router, '/account')
    await settle()
    expect(avatarOf()).toBe('initial')
  })

  // spectra-scenario: account-profile / Avatar fails after the phone is saved
  it('phone saved, avatar 413: 電話已儲存，頭像沒有儲存：頭像檔案超過 2MB; the next 儲存 sends only the avatar', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    writes.push(me({ phone: '0987-654-321' }), { status: 413, body: { message: 'too large', code: 'FILE_TOO_LARGE' } })
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(mainText()).toContain('儲存失敗')
    expect(mainText()).toContain('電話已儲存，頭像沒有儲存：頭像檔案超過 2MB')
    expect(dialog()).toBeNull()
    expect(avatarOf()).toBe('data:image/jpeg;base64,CROPPED')
    expect(field('電話').value).toBe('0987-654-321')

    writes.push({ status: 200, body: { message: 'ok', data: { avatar_url: 'https://files.test/b.jpg' } } })
    await click(saveButton())
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me', 'PUT /api/auth/me/avatar', 'PUT /api/auth/me/avatar'])
    expect(dialog()?.textContent).toContain('頭像已更新')
  })

  // spectra-scenario: account-profile / Avatar result is unknown after the phone is saved
  it('phone saved, avatar cannot reach the server: 電話已儲存，頭像無法確認是否已儲存…', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    writes.push(me({ phone: '0987-654-321' }), 'network')
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(mainText()).toContain('儲存失敗')
    expect(mainText()).toContain('電話已儲存，頭像無法確認是否已儲存，請重新載入確認，或再按一次「儲存」')
    expect(mainText()).not.toContain('頭像沒有儲存')
    expect(avatarOf()).toBe('data:image/jpeg;base64,CROPPED')
  })

  // spectra-scenario: account-profile / Backend rejects the phone
  it('PATCH 400 for phone: the field shows 電話格式為 09XX-XXX-XXX, the avatar is not sent, and the input is kept', async () => {
    replies.push(me())
    writes.push({
      status: 400,
      body: { message: '資料驗證失敗', code: 'VALIDATION_ERROR', errors: [{ field: 'phone', message: 'Invalid' }] },
    })
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me'])
    expect(mainText()).toContain('電話格式為 09XX-XXX-XXX')
    expect(mainText()).not.toContain('儲存失敗')
    expect(field('電話').value).toBe('0987-654-321')
    expect(avatarOf()).toBe('data:image/jpeg;base64,CROPPED')
  })

  // spectra-scenario: account-profile / Result is unknown
  it('PATCH cannot reach the server: 無法確認是否已儲存…, the input is kept, and 儲存 can be clicked again', async () => {
    replies.push(me())
    writes.push('network')
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await click(saveButton())
    await settle()
    expect(mainText()).toContain('儲存失敗')
    expect(mainText()).toContain('無法確認是否已儲存，請重新載入確認，或再按一次「儲存」')
    expect(field('電話').value).toBe('0987-654-321')
    expect(saveButton().disabled).toBe(false)
  })

  it.each([
    ['avatar 415', { status: 415, body: { message: 'x', code: 'UNSUPPORTED_FILE_TYPE' } }, '頭像只支援 JPG / PNG'],
    ['avatar other 400', { status: 400, body: { message: 'x', code: 'INVALID_UPLOAD' } }, '頭像檔案無法上傳，請重新選擇'],
    ['403 PASSWORD_CHANGE_REQUIRED', { status: 403, body: { message: 'x', code: 'PASSWORD_CHANGE_REQUIRED' } }, '請先變更密碼後再修改資料'],
    ['5xx', { status: 503, body: { message: 'x' } }, '伺服器暫時無法儲存，請稍後再試'],
  ])('%s: the 儲存失敗 banner shows its message and keeps the selected avatar', async (_name, reply, message) => {
    replies.push(me())
    writes.push(reply as Reply)
    await open('/account/profile/edit')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(mainText()).toContain('儲存失敗')
    expect(mainText()).toContain(message)
    expect(mainText()).not.toContain('電話已儲存')
    expect(avatarOf()).toBe('data:image/jpeg;base64,CROPPED')
  })

  it('403 PASSWORD_CHANGE_REQUIRED on the phone shows the same message in the banner', async () => {
    replies.push(me())
    writes.push({ status: 403, body: { message: 'x', code: 'PASSWORD_CHANGE_REQUIRED' } })
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await click(saveButton())
    await settle()
    expect(mainText()).toContain('請先變更密碼後再修改資料')
  })

  it('401 shows no message (left to the shared sign-in handling)', async () => {
    replies.push(me())
    writes.push({ status: 401, body: { message: 'expired' } })
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await click(saveButton())
    await settle()
    expect(mainText()).not.toContain('儲存失敗')
    expect(dialog()).toBeNull()
  })

  // spectra-scenario: account-profile / Another user signs in while saving
  // 存電話時另一個分頁登入別人：頭像 API 會用當下的憑證，不能送出，否則改到別人的頭像
  for (const change of ['upload', 'remove'] as const) {
    it(`another user signs in while the phone is saving: the avatar ${change} is not sent and no success is shown`, async () => {
      replies.push(me({ phone: '0912-345-678', avatar_url: 'https://files.test/ming.jpg' }))
      const patch = deferred()
      writes.push(patch.promise)
      await open('/account/profile/edit')
      await type(field('電話'), '0987-654-321')
      if (change === 'upload') await chooseAvatar()
      else await click(byText('移除'))
      await click(saveButton())

      replies.push(me({ id: '10', employee_no: 'E0010', name: '林冠宇', avatar_url: 'https://files.test/lin.jpg' }))
      forgetApiSessionInPage()
      signIn(10, 'tok-10', '林冠宇')
      await app.setUser(10)
      await settle()
      await act(async () => patch.resolve(me({ phone: '0987-654-321' })))
      await settle()
      expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me'])
      expect(dialog()).toBeNull()
      expect(avatarOf('林冠宇')).toBe('https://files.test/lin.jpg')
    })
  }

  it('the same user gets a new access token while the phone is saving: the avatar is not sent', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    const patch = deferred()
    writes.push(patch.promise)
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    await click(saveButton())

    replies.push(me({ phone: '0987-654-321' }))
    signIn(9, 'tok-9b', '王小明')
    await settle()
    await act(async () => patch.resolve(me({ phone: '0987-654-321' })))
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me'])
    expect(dialog()).toBeNull()
  })

  // spectra-scenario: account-profile / Sign-in cannot be read when saving
  it('the sign-in cannot be read when 儲存 is clicked: nothing is sent, a message is shown, and 儲存 works once it can be read', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    const blocked = breakStorageRead()
    await click(saveButton())
    await settle()
    expect(sent).toEqual([])
    expect(mainText()).toContain('暫時無法確認登入狀態，請稍後再按一次「儲存」')
    expect(field('電話').value).toBe('0987-654-321')
    expect(avatarOf()).toBe('data:image/jpeg;base64,CROPPED')
    expect(saveButton().disabled).toBe(false)

    blocked.mockRestore()
    writes.push(me({ phone: '0987-654-321' }), { status: 200, body: { message: 'ok', data: { avatar_url: 'https://files.test/b.jpg' } } })
    await click(saveButton())
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me', 'PUT /api/auth/me/avatar'])
    expect(dialog()?.textContent).toContain('頭像已更新')
  })

  // spectra-scenario: account-profile / Sign-in cannot be read before the avatar is sent
  for (const change of ['upload', 'remove'] as const) {
    it(`the sign-in cannot be read after the phone is saved: the avatar ${change} is not sent, 電話已儲存，頭像尚未送出, and the next 儲存 sends only the avatar`, async () => {
      replies.push(me({ phone: '0912-345-678', avatar_url: 'https://files.test/ming.jpg' }))
      const patch = deferred()
      writes.push(patch.promise)
      await open('/account/profile/edit')
      await type(field('電話'), '0987-654-321')
      if (change === 'upload') await chooseAvatar()
      else await click(byText('移除'))
      await click(saveButton())

      const blocked = breakStorageRead()
      await act(async () => patch.resolve(me({ phone: '0987-654-321', avatar_url: 'https://files.test/ming.jpg' })))
      await settle()
      expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me'])
      expect(mainText()).toContain('電話已儲存，頭像尚未送出。請稍後再按一次「儲存」')
      expect(dialog()).toBeNull()
      expect(field('電話').value).toBe('0987-654-321')
      expect(avatarOf()).toBe(change === 'upload' ? 'data:image/jpeg;base64,CROPPED' : 'initial')

      blocked.mockRestore()
      writes.push(
        change === 'upload' ? { status: 200, body: { message: 'ok', data: { avatar_url: 'https://files.test/b.jpg' } } } : { status: 204 },
      )
      await click(saveButton())
      await settle()
      const avatarRoute = change === 'upload' ? 'PUT /api/auth/me/avatar' : 'DELETE /api/auth/me/avatar'
      expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me', avatarRoute])
      expect(dialog()?.textContent).toContain('頭像已更新')
    })
  }

  it('the sign-in cannot be read after the avatar request is sent: the result is shown, not 尚未送出', async () => {
    replies.push(me({ phone: '0912-345-678' }))
    const put = deferred()
    writes.push(me({ phone: '0987-654-321' }), put.promise)
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await chooseAvatar()
    await click(saveButton())
    await settle()
    expect(sent.map((request) => request.route)).toEqual(['PATCH /api/auth/me', 'PUT /api/auth/me/avatar'])

    const blocked = breakStorageRead()
    await act(async () => put.resolve({ status: 200, body: { message: 'ok', data: { avatar_url: 'https://files.test/b.jpg' } } }))
    await settle()
    expect(mainText()).not.toContain('尚未送出')
    expect(dialog()?.textContent).toContain('頭像已更新')
    blocked.mockRestore()
  })

  it('while saving, 儲存, 取消, the avatar buttons and the phone field are disabled, and a second click sends nothing', async () => {
    replies.push(me({ avatar_url: 'https://files.test/a.jpg' }))
    const pending = deferred()
    writes.push(pending.promise)
    await open('/account/profile/edit')
    await type(field('電話'), '0987-654-321')
    await click(saveButton())
    expect(saveButton().disabled).toBe(true)
    expect((byText('取消') as HTMLButtonElement).disabled).toBe(true)
    expect((byText('更換頭像') as HTMLButtonElement).disabled).toBe(true)
    expect((byText('移除') as HTMLButtonElement).disabled).toBe(true)
    expect(field('電話').disabled).toBe(true)
    await click(saveButton())
    expect(sent).toHaveLength(1)
    await act(async () => pending.resolve(me({ phone: '0987-654-321' })))
    await settle()
    expect(dialog()?.textContent).toContain('資料已更新')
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
