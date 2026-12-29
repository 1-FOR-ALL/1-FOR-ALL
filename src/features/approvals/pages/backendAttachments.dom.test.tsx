// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { json, ok, setupBackendPage, type BackendPage } from '../test/backendMount'

const applicant = { id: 9, name: '王小明', role: 'employee', department: 'sales' } as const

function requestDto(status: 'draft' | 'in_review') {
  return {
    id: '12',
    revision: 3,
    number: status === 'draft' ? null : 'SF-20261229-001',
    form_type: 'purchase',
    subject: '採購筆電',
    description: '說明',
    status,
    applicant_id: '9',
    applicant_name: '王小明',
    current_stage_index: status === 'draft' ? null : 0,
    stages: [{ id: '31', name: '部門主管', approver_id: '8', approver_name: '陳志豪' }],
    attachments: [
      { id: '41', file_name: '報價單.pdf', mime_type: 'application/pdf', file_size: 2048 },
      { id: '42', file_name: '規格.pdf', mime_type: 'application/pdf', file_size: 1024 },
    ],
    history: [],
    can_review: false,
    submitted_at: status === 'draft' ? null : '2026-12-29T02:00:00.000Z',
    finished_at: null,
    created_at: '2026-12-29T01:00:00.000Z',
    updated_at: '2026-12-29T02:00:00.000Z',
  }
}

let page: BackendPage
let opened: string[]

beforeEach(() => {
  page = setupBackendPage()
  opened = []
  // 下載用 <a target="_blank"> 開啟；記下開啟的網址，不真的換頁
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    opened.push(this.href)
  })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await page.cleanup()
})

const downloadButton = (name: string) => page.visible().querySelector<HTMLButtonElement>(`button[aria-label="下載 ${name}"]`)

describe('Attachments in backend mode', () => {
  // spectra-scenario: approval-backend / Download after reload
  it('clicking 下載 on a submitted request asks the backend for the URL and opens it', async () => {
    page.respond = async (url) => {
      if (url.endsWith('/api/approvals/12/attachments/41/download')) return ok({ url: 'https://files.test/signed/41' })
      if (url.includes('box=mine')) return ok([requestDto('in_review')])
      return ok([])
    }
    await page.open('/approvals/requests/12', applicant)
    const button = downloadButton('報價單.pdf')
    expect(button).not.toBeNull()
    await act(async () => button!.click())
    await page.settle()
    expect(page.fetchMock.mock.calls.map(([url]) => String(url))).toContain('https://api.test/api/approvals/12/attachments/41/download')
    expect(opened).toEqual(['https://files.test/signed/41'])
  })

  it('a failed download URL request shows 無法下載附件，請稍後再試 and opens nothing', async () => {
    page.respond = async (url) => {
      if (url.endsWith('/download')) return json(500, { message: 'Internal server error' })
      if (url.includes('box=mine')) return ok([requestDto('in_review')])
      return ok([])
    }
    await page.open('/approvals/requests/12', applicant)
    await act(async () => downloadButton('報價單.pdf')!.click())
    await page.settle()
    expect(page.visible().querySelector('[role="alert"]')?.textContent).toBe('無法下載附件，請稍後再試')
    expect(opened).toEqual([])
  })

  // spectra-scenario: approval-backend / Removing an attachment from a draft
  it('removing one of two attachments from a saved draft and saving sends DELETE for it and keeps the other', async () => {
    let draft = requestDto('draft')
    const writes: string[] = []
    page.respond = async (url, init) => {
      const method = init?.method ?? 'GET'
      if (method !== 'GET') writes.push(`${method} ${url.replace('https://api.test', '')}`)
      if (method === 'DELETE') {
        draft = { ...draft, revision: draft.revision + 1, attachments: draft.attachments.filter((item) => item.id !== '41') }
        return ok(null)
      }
      if (method === 'PATCH') return ok(draft)
      if (url.includes('box=mine')) return ok([draft])
      if (url.endsWith('/api/approvals/12')) return ok(draft)
      return ok([])
    }
    await page.open('/approvals/requests/12/edit', applicant)
    const remove = page.visible().querySelector<HTMLButtonElement>('button[aria-label="移除 報價單.pdf"]')!
    await act(async () => remove.click())
    await page.settle()
    await page.clickButton('存草稿')

    expect(writes).toEqual(['DELETE /api/approvals/12/attachments/41'])
    expect(page.visible().textContent).toContain('規格.pdf')
    expect(page.visible().textContent).not.toContain('報價單.pdf')
  })
})
