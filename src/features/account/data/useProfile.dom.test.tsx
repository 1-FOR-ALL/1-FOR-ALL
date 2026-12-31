// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetApiSessionInPage, writeApiSession } from '../../../auth/apiSession'
import { memoryStorage } from '../test/memoryStorage'
import { createAccountStore, setAccountStore } from './accountStore'
import { forgetProfileInPage, useProfile, type ProfileView } from './useProfile'

/*
 * 後端模式的個人資料（GET /api/auth/me）：同一位登入者、同一份登入憑證只讀一次，多個畫面共用；
 * 重新載入才重讀；換帳號或換憑證時丟掉前一份，晚到的舊回應不採用；401 交給共用登入流程。
 * 示範模式沿用帳號資料（mock 與 eip.account.v1）。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type Reply = { status: number; body?: unknown } | 'network' | Promise<{ status: number; body?: unknown }>
let replies: Reply[]
let calls: { authorization: string | undefined }[]

const me = (employeeNo: string, phone: string | null = '0912-345-678') => ({
  status: 200,
  body: {
    message: 'ok',
    data: { id: '9', employee_no: employeeNo, name: '王小明', job_title: '業務專員', email: 'ming@company.test', phone },
  },
})
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
function deferred() {
  let resolve!: (reply: { status: number; body?: unknown }) => void
  const promise = new Promise<{ status: number; body?: unknown }>((done) => (resolve = done))
  return { promise, resolve }
}
const signIn = (id: number, token: string) =>
  writeApiSession({
    token,
    expiresAt: Date.now() + 600_000,
    user: { id, name: id === 9 ? '王小明' : '林冠宇', role: 'employee', department: 'sales' },
  })

/** 掛上用 useProfile 的畫面；views[i] 記下第 i 個畫面最後一次看到的值 */
let root: Root
let container: HTMLElement
let views: (ProfileView & { retry: () => void })[]
function Probe({ index, userId }: { index: number; userId: number }) {
  const view = useProfile(userId)
  useEffect(() => {
    views[index] = view
  })
  return null
}
async function render(userIds: number[]) {
  await act(async () => root.render(userIds.map((userId, index) => <Probe key={index} index={index} userId={userId} />)))
  await settle()
}

beforeEach(() => {
  localStorage.clear()
  forgetApiSessionInPage()
  forgetProfileInPage()
  setAccountStore(createAccountStore(memoryStorage()))
  replies = []
  calls = []
  views = []
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (!url.endsWith('/api/auth/me')) throw new Error(`測試沒有設定 ${url} 的回應`)
    calls.push({ authorization: (init.headers as Record<string, string> | undefined)?.Authorization })
    const reply = replies.shift()
    if (!reply) throw new Error('測試沒有準備 GET /api/auth/me 的回應')
    if (reply === 'network') throw new TypeError('Failed to fetch')
    const { status, body } = await reply
    return new Response(JSON.stringify(body), { status })
  })
  signIn(9, 'tok-9')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('useProfile in backend mode', () => {
  it('two screens of the same user share one request, and the data comes from the backend', async () => {
    replies.push(me('E0009'))
    await render([9, 9])
    expect(calls).toHaveLength(1)
    expect(calls[0].authorization).toBe('Bearer tok-9')
    for (const view of views) {
      expect(view).toMatchObject({ status: 'ready', profile: { employeeNo: 'E0009', phone: '0912-345-678' } })
    }

    // 換到另一個畫面（重新掛載）也不再送請求
    await act(async () => root.render(null))
    await render([9])
    expect(calls).toHaveLength(1)
  })

  // spectra-scenario: account-profile / Loading and failure
  it('loading, then a failure with the reason, and retry reads again', async () => {
    const pending = deferred()
    replies.push(pending.promise)
    await render([9])
    expect(views[0].status).toBe('loading')

    await act(async () => pending.resolve({ status: 500, body: { message: 'boom' } }))
    await settle()
    expect(views[0].status).toBe('failed')

    replies.push('network')
    await act(async () => views[0].retry())
    await settle()
    expect(views[0]).toMatchObject({ status: 'failed', error: '無法連線到伺服器' })

    const last = deferred()
    replies.push(last.promise)
    await act(async () => views[0].retry())
    expect(views[0].status).toBe('loading')
    await act(async () => last.resolve(me('E0009')))
    await settle()
    expect(views[0]).toMatchObject({ status: 'ready', profile: { employeeNo: 'E0009' } })
    expect(calls).toHaveLength(3)
  })

  it('a response in the wrong format is a failure: 伺服器回應的格式不正確', async () => {
    replies.push({ status: 200, body: { message: 'ok', data: { id: '9', name: '王小明' } } })
    await render([9])
    expect(views[0]).toMatchObject({ status: 'failed', error: '伺服器回應的格式不正確' })
  })

  it('401 is left to the shared sign-in handling: no failure message', async () => {
    replies.push({ status: 401, body: { message: 'expired' } })
    await render([9])
    expect(views[0].status).toBe('loading')
  })

  // spectra-scenario: account-profile / Another user signs in
  it("another user signs in while the first request is pending: the first user's late response is never shown", async () => {
    const first = deferred()
    replies.push(first.promise, me('E0010', '0922-000-111'))
    await render([9])

    forgetApiSessionInPage()
    signIn(10, 'tok-10')
    await render([10])
    expect(calls.map((call) => call.authorization)).toEqual(['Bearer tok-9', 'Bearer tok-10'])

    await act(async () => first.resolve(me('E0009')))
    await settle()
    expect(views[0]).toMatchObject({ status: 'ready', profile: { employeeNo: 'E0010', phone: '0922-000-111' } })
  })

  it('a new access token for the same user drops the old data and reads again', async () => {
    replies.push(me('E0009'), me('E0009-new'))
    await render([9])
    signIn(9, 'tok-9b')
    await settle()
    expect(calls.map((call) => call.authorization)).toEqual(['Bearer tok-9', 'Bearer tok-9b'])
    expect(views[0]).toMatchObject({ status: 'ready', profile: { employeeNo: 'E0009-new' } })
  })
})

describe('useProfile in demo mode', () => {
  it('uses the account data (mock and eip.account.v1) and sends no request', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    await render([9])
    expect(calls).toHaveLength(0)
    expect(views[0]).toMatchObject({
      status: 'ready',
      profile: { employeeNo: 'EMP-000009', jobTitle: '業務專員', email: 'xiaoming.wang@company.com', phone: '0912-345-678' },
    })
  })
})
