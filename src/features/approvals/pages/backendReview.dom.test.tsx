// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ok, setupBackendPage, type BackendPage } from '../test/backendMount'

/** 業務部主管陳志豪（8）是第一關簽核人 */
const approver = { id: 8, name: '陳志豪', role: 'manager', department: 'sales' } as const

const reviewing = {
  id: '12',
  revision: 3,
  number: 'SF-20261229-001',
  form_type: 'purchase',
  subject: '採購筆電',
  description: '說明',
  status: 'in_review',
  applicant_id: '9',
  applicant_name: '王小明',
  current_stage_index: 0,
  stages: [{ id: '31', name: '部門主管', approver_id: '8', approver_name: '陳志豪' }],
  attachments: [],
  history: [],
  can_review: true,
  submitted_at: '2026-12-29T02:00:00.000Z',
  finished_at: null,
  created_at: '2026-12-29T01:00:00.000Z',
  updated_at: '2026-12-29T02:00:00.000Z',
}

let page: BackendPage

beforeEach(() => {
  page = setupBackendPage()
})

afterEach(async () => {
  await page.cleanup()
})

describe('Reviewing in backend mode: page', () => {
  // spectra-scenario: approval-backend / Server cannot be reached while rejecting
  it('a reject that cannot reach the server shows the network message, keeps the dialog open with the comment, and sends nothing else', async () => {
    const writes: string[] = []
    page.respond = async (url, init) => {
      if (init?.method === 'PUT') {
        writes.push(url)
        throw new TypeError('Failed to fetch')
      }
      return ok(url.includes('box=pending') ? [reviewing] : [])
    }
    await page.open('/approvals/review/12', approver)
    await page.clickButton('駁回')
    await page.fill('[role="dialog"] textarea', '預算不足，本季不採購')
    await page.clickButton('確認駁回')

    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog!.querySelector('textarea')!.value).toBe('預算不足，本季不採購')
    expect(dialog!.textContent).toContain('無法連線到伺服器，這次的操作沒有送出，請稍後再試')
    expect(writes).toEqual(['https://api.test/api/approvals/12/review'])
    // 申請仍在第一關，主管可以再試一次
    expect(page.visible().textContent).toContain('核准')
  })
})
