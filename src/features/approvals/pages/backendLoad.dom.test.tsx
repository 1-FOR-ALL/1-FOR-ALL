// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { json, ok, setupBackendPage, type BackendPage } from '../test/backendMount'

/** 王小明（員工）以後端模式登入 */
const user = { id: 9, name: '王小明', role: 'employee', department: 'sales' } as const

const draftDto = {
  id: '12',
  revision: 1,
  number: null,
  form_type: 'purchase',
  subject: '後端的草稿',
  description: '說明',
  status: 'draft',
  applicant_id: '9',
  applicant_name: '王小明',
  current_stage_index: null,
  stages: [],
  attachments: [],
  history: [],
  can_review: false,
  submitted_at: null,
  finished_at: null,
  created_at: '2026-12-29T01:00:00.000Z',
  updated_at: '2026-12-29T01:00:00.000Z',
}

const serverError = () => json(500, { message: 'Internal server error' })

let page: BackendPage

beforeEach(() => {
  page = setupBackendPage()
})

afterEach(async () => {
  await page.cleanup()
})

describe('Loading approval lists from the backend: page states', () => {
  it('shows a loading status while the first load is in progress', async () => {
    page.respond = () => new Promise(() => {})
    await page.open('/approvals/mine', user)
    expect(page.visible().querySelector('[role="status"]')?.textContent).toContain('載入中')
  })

  it('a failed first load shows the error with 重新載入, and pressing it loads the lists', async () => {
    let fail = true
    page.respond = async () => (fail ? serverError() : ok([draftDto]))
    await page.open('/approvals/mine', user)
    expect(page.visible().querySelector('[role="alert"]')?.textContent).toContain('無法載入簽核資料')

    fail = false
    await page.clickButton('重新載入')
    expect(page.visible().querySelector('[role="alert"]')).toBeNull()
    expect(page.visible().textContent).toContain('後端的草稿')
  })

  // 審查：fetchBox 只要有一筆格式不符就整份清單失敗
  it('a request in the wrong format is left out with a notice, and the other requests are shown', async () => {
    page.respond = async (url) => (url.includes('box=mine') ? ok([draftDto, { ...draftDto, id: '13', stages: null }]) : ok([]))
    await page.open('/approvals/mine', user)
    expect(page.visible().querySelector('[role="alert"]')).toBeNull()
    expect(page.visible().textContent).toContain('後端的草稿')
    expect(document.querySelector('main')?.textContent).toContain('有申請的資料格式不正確，暫時無法顯示')
  })

  // spectra-scenario: approval-backend / Opening an unknown request id
  it('opening /approvals/requests/999 that the backend answers with 404 shows the not-found page', async () => {
    page.respond = async (url) => (url.endsWith('/api/approvals/999') ? json(404, { message: 'Approval request not found' }) : ok([]))
    await page.open('/approvals/requests/999', user)
    expect(page.fetchMock.mock.calls.map(([url]) => String(url))).toContain('https://api.test/api/approvals/999')
    expect(page.visible().querySelector('h1')?.textContent).toBe('找不到此申請')
  })

  it('a request opened by URL that is not in the lists is loaded by id and shown', async () => {
    page.respond = async (url) => (url.endsWith('/api/approvals/12') ? ok(draftDto) : ok([]))
    await page.open('/approvals/requests/12', user)
    expect(page.visible().textContent).toContain('後端的草稿')
  })

  it('a request that fails to load by id shows the error with 重新載入, and retrying shows it', async () => {
    let fail = true
    page.respond = async (url) => {
      if (!url.endsWith('/api/approvals/12')) return ok([])
      return fail ? serverError() : ok(draftDto)
    }
    await page.open('/approvals/requests/12', user)
    expect(page.visible().querySelector('[role="alert"]')?.textContent).toContain('無法載入簽核資料')
    fail = false
    await page.clickButton('重新載入')
    expect(page.visible().textContent).toContain('後端的草稿')
  })
})
