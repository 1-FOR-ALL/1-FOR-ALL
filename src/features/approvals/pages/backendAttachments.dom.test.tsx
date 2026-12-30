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

/** 點下載時先開的空白分頁：記下顯示的文字、導向的網址與是否被關閉 */
interface FakeTab {
  opener: unknown
  closed: boolean
  document: { title: string; body: { textContent: string } }
  location: { replace(url: string): void }
  close(): void
}
let tabs: FakeTab[]
/** false：瀏覽器不允許開新分頁（window.open 回傳 null） */
let canOpen: boolean

beforeEach(() => {
  page = setupBackendPage()
  opened = []
  tabs = []
  canOpen = true
  vi.spyOn(window, 'open').mockImplementation(() => {
    if (!canOpen) return null
    const tab: FakeTab = {
      opener: window,
      closed: false,
      document: { title: '', body: { textContent: '' } },
      location: { replace: (url) => opened.push(url) },
      close() {
        tab.closed = true
      },
    }
    tabs.push(tab)
    return tab as unknown as Window
  })
  // 不能先開分頁時改用 <a target="_blank"> 開啟；記下開啟的網址，不真的換頁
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
    expect(tabs).toHaveLength(1)
    expect(tabs[0].opener).toBeNull()
  })

  // 審查：後端剛喚醒時下載可能被當成彈出視窗擋下
  it('the tab opens as soon as 下載 is clicked and shows 準備下載中… until the backend answers, then goes to the file', async () => {
    let answer: () => void = () => {}
    page.respond = async (url) => {
      if (url.endsWith('/download')) {
        await new Promise<void>((resolve) => (answer = resolve))
        return ok({ url: 'https://files.test/signed/41' })
      }
      if (url.includes('box=mine')) return ok([requestDto('in_review')])
      return ok([])
    }
    await page.open('/approvals/requests/12', applicant)
    await act(async () => downloadButton('報價單.pdf')!.click())
    await page.settle()
    // 還在等後端：分頁已在點擊當下開好，按鈕顯示準備中並停用，不會重複送出
    expect(tabs).toHaveLength(1)
    expect(tabs[0].document.body.textContent).toBe('準備下載中…')
    const button = downloadButton('報價單.pdf')!
    expect(button.textContent).toBe('準備下載中…')
    expect(button.disabled).toBe(true)
    expect(opened).toEqual([])

    answer()
    await page.settle()
    expect(opened).toEqual(['https://files.test/signed/41'])
    expect(downloadButton('報價單.pdf')!.textContent).toBe('下載')
  })

  it('when the browser does not allow opening the tab first, the file is opened with a link once the URL arrives', async () => {
    canOpen = false
    page.respond = async (url) => {
      if (url.endsWith('/api/approvals/12/attachments/41/download')) return ok({ url: 'https://files.test/signed/41' })
      if (url.includes('box=mine')) return ok([requestDto('in_review')])
      return ok([])
    }
    await page.open('/approvals/requests/12', applicant)
    await act(async () => downloadButton('報價單.pdf')!.click())
    await page.settle()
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
    // 先開的空白分頁關掉，不留下空白頁
    expect(tabs.map((tab) => tab.closed)).toEqual([true])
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
