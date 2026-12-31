// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { json, ok, setupBackendPage, type BackendPage } from '../test/backendMount'

/** 業務部員工（後端的員工 id 和 mock 使用者不同，確認名單真的來自通訊錄） */
const applicant = { id: 109, name: '後端員工', role: 'employee', department: 'sales' } as const

const directory = [
  {
    id: '108',
    employee_no: 'E108',
    name: '業務主管甲',
    email: 'a@x',
    avatar_url: null,
    job_grade: 'manager',
    department_id: '3',
    department: 'sales',
  },
  {
    id: '105',
    employee_no: 'E105',
    name: '財務主管乙',
    email: 'b@x',
    avatar_url: null,
    job_grade: 'manager',
    department_id: '2',
    department: 'finance',
  },
  {
    id: '109',
    employee_no: 'E109',
    name: '後端員工',
    email: 'c@x',
    avatar_url: null,
    job_grade: 'staff',
    department_id: '3',
    department: 'sales',
  },
  {
    id: '112',
    employee_no: 'E112',
    name: '業務同事丙',
    email: 'd@x',
    avatar_url: null,
    job_grade: 'staff',
    department_id: '3',
    department: 'sales',
  },
]

let page: BackendPage

beforeEach(() => {
  page = setupBackendPage()
})

afterEach(async () => {
  await page.cleanup()
})

const stageTexts = () => [...page.visible().querySelectorAll('li')].map((item) => item.textContent ?? '')

describe('Approver directory and default stages in backend mode: form', () => {
  // spectra-scenario: approval-backend / Default stages from the directory
  it('a sales employee choosing 採購申請 gets 部門主管 (the sales manager) and 財務審核 (the finance manager) from the directory', async () => {
    page.respond = async (url) => (url.endsWith('/api/directory') ? ok(directory) : ok([]))
    await page.open('/approvals/new', applicant)
    await page.fill('select', 'purchase')
    const stages = stageTexts()
    expect(stages.some((text) => text.includes('部門主管') && text.includes('業務主管甲'))).toBe(true)
    expect(stages.some((text) => text.includes('財務審核') && text.includes('財務主管乙'))).toBe(true)
  })

  it('the add stage dialog offers directory employees except the applicant', async () => {
    page.respond = async (url) => (url.endsWith('/api/directory') ? ok(directory) : ok([]))
    await page.open('/approvals/new', applicant)
    await page.clickButton('新增關卡')
    const options = [...document.querySelectorAll('[role="dialog"] select option')].map((option) => option.getAttribute('value'))
    expect(options).toEqual(['', '108', '105', '112'])
  })

  it('when the directory cannot be loaded, the dialog shows 無法載入人員名單 with 重新載入, no default stages are added, and retrying loads it', async () => {
    let fail = true
    page.respond = async (url) => {
      if (url.endsWith('/api/directory')) return fail ? json(500, { message: 'Internal server error' }) : ok(directory)
      return ok([])
    }
    await page.open('/approvals/new', applicant)
    await page.fill('select', 'purchase')
    expect(stageTexts()).toEqual([])

    await page.clickButton('新增關卡')
    expect(document.querySelector('[role="dialog"] [role="alert"]')?.textContent).toContain('無法載入人員名單')
    fail = false
    await page.clickButton('重新載入')
    expect(document.querySelector('[role="dialog"] [role="alert"]')).toBeNull()
    expect(document.querySelectorAll('[role="dialog"] select option')).toHaveLength(4)
  })
})

/** 模擬後端的草稿：依送來的內容建立，revision 每次異動加 1 */
function fakeBackend() {
  let draft: Record<string, unknown> | null = null
  let nextAttachment = 41
  const calls: string[] = []
  const dto = () => ({ ...draft })
  const handle = async (url: string, init: RequestInit | undefined): Promise<Response> => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${url.replace('https://api.test', '')}`)
    if (url.endsWith('/api/directory')) return ok(directory)
    if (method === 'POST' && url.endsWith('/api/approvals')) {
      const body = JSON.parse(init!.body as string)
      draft = {
        id: '12',
        revision: 1,
        number: null,
        form_type: body.form_type,
        subject: body.subject,
        description: body.description,
        status: 'draft',
        applicant_id: '109',
        applicant_name: '後端員工',
        current_stage_index: null,
        stages: body.stages.map((stage: { name: string; approver_id: number }, index: number) => ({
          id: String(31 + index),
          name: stage.name,
          approver_id: String(stage.approver_id),
          approver_name: '',
        })),
        attachments: [],
        history: [],
        can_review: false,
        submitted_at: null,
        finished_at: null,
        created_at: '2026-12-29T01:00:00.000Z',
        updated_at: '2026-12-29T01:00:00.000Z',
      }
      return json(201, { message: 'ok', data: dto() })
    }
    if (method === 'POST' && url.endsWith('/attachments')) {
      const file = (init!.body as FormData).get('file') as File
      const attachment = { id: String(nextAttachment++), file_name: file.name, mime_type: file.type, file_size: file.size }
      draft = { ...draft, attachments: [...(draft!.attachments as unknown[]), attachment] }
      hooks.afterUpload?.()
      hooks.afterUpload = undefined
      return json(201, { message: 'ok', data: attachment })
    }
    if (method === 'PUT' && url.endsWith('/submit')) {
      hooks.beforeSubmit?.()
      hooks.beforeSubmit = undefined
      // 和後端一樣核對 attachment_ids：不看順序，和目前的附件不同就回 409、不送出
      const body = JSON.parse(init!.body as string)
      submittedIds.push(body.attachment_ids)
      const current = (draft!.attachments as { id: string }[]).map((item) => item.id).sort()
      if (body.attachment_ids && JSON.stringify([...body.attachment_ids].sort()) !== JSON.stringify(current)) {
        return json(409, { message: 'Attachments have changed', code: 'ATTACHMENTS_CHANGED' })
      }
      draft = {
        ...draft,
        revision: (draft!.revision as number) + 1,
        status: 'in_review',
        current_stage_index: 0,
        number: 'SF-20261229-001',
      }
      return ok(dto())
    }
    if (method === 'PATCH' && url.endsWith('/api/approvals/12')) {
      const body = JSON.parse(init!.body as string)
      draft = { ...draft, ...body, revision: (draft!.revision as number) + 1 }
      return ok(dto())
    }
    if (method === 'DELETE' && url.includes('/api/approvals/12/attachments/')) {
      const attachmentId = url.split('/').pop()
      draft = { ...draft, attachments: (draft!.attachments as { id: string }[]).filter((item) => item.id !== attachmentId) }
      return new Response(null, { status: 204 })
    }
    if (method === 'GET' && url.endsWith('/api/approvals/12')) {
      if (failures.get > 0) {
        failures.get -= 1
        throw new TypeError('Failed to fetch')
      }
      return ok(dto())
    }
    return ok([])
  }
  /** 其他分頁刪掉附件：後端的附件異動不增加 revision */
  const deleteElsewhere = (attachmentId: string) => {
    draft = { ...draft, attachments: (draft!.attachments as { id: string }[]).filter((item) => item.id !== attachmentId) }
  }
  /** 其他分頁新增附件 */
  const addElsewhere = (name: string) => {
    const attachment = { id: String(nextAttachment++), file_name: name, mime_type: 'application/pdf', file_size: 4 }
    draft = { ...draft, attachments: [...(draft!.attachments as unknown[]), attachment] }
  }
  /** 接下來幾次讀單筆申請連不上 */
  const failures = { get: 0 }
  /**
   * afterUpload：下一次上傳完成時執行一次（模擬上傳期間其他分頁的操作）；
   * beforeSubmit：下一次送出、後端核對附件前執行一次（模擬最後一次讀取到送出之間其他分頁的操作）
   */
  const hooks: { afterUpload?: () => void; beforeSubmit?: () => void } = {}
  /** 每次送出帶的 attachment_ids */
  const submittedIds: unknown[] = []
  return { handle, calls, deleteElsewhere, addElsewhere, failures, hooks, submittedIds }
}

async function chooseFiles(names: string[]) {
  const input = page.visible().querySelector<HTMLInputElement>('input[type="file"]')!
  const files = names.map((name) => new File(['%PDF'], name, { type: 'application/pdf' }))
  Object.defineProperty(input, 'files', { configurable: true, value: files })
  const { act } = await import('react')
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  await page.settle()
}

async function fillNewRequest() {
  await page.fill('select', 'purchase')
  await page.fill('input[placeholder="請輸入主旨"]', '採購筆電')
  await page.fill('textarea', '新進人員使用')
}

describe('Partial failure while submitting: form', () => {
  beforeEach(() => {
    URL.createObjectURL = () => 'blob:test'
  })

  // spectra-scenario: approval-backend / Upload fails after the draft is created
  it('the second upload failing shows 已存成草稿，尚未送出, keeps editing the saved draft, and submitting again uploads only the second file', async () => {
    const backend = fakeBackend()
    let failNextUpload = false
    page.respond = async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/attachments')) {
        if (failNextUpload) throw new TypeError('Failed to fetch')
        failNextUpload = true
      }
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await chooseFiles(['報價單.pdf', '規格.pdf'])
    await page.clickButton('送出申請')

    expect(page.visible().querySelector('[role="alert"]')?.textContent).toBe('已存成草稿，尚未送出：無法連線到伺服器')
    expect(page.path()).toBe('/approvals/requests/12/edit')
    expect(page.visible().textContent).toContain('報價單.pdf')
    expect(page.visible().textContent).toContain('規格.pdf')
    expect((page.visible().querySelector('input[placeholder="請輸入主旨"]') as HTMLInputElement).value).toBe('採購筆電')

    failNextUpload = false
    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/approvals/12/attachments'])
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('申請已送出')
  })

  // spectra-scenario: approval-backend / A disabled approver blocks submit
  it('INVALID_APPROVER shows the message under the stages and marks the stage whose approver is 108', async () => {
    const backend = fakeBackend()
    page.respond = async (url, init) => {
      if (init?.method === 'PUT' && url.endsWith('/submit')) {
        return json(400, { message: 'Approvers must be active', code: 'INVALID_APPROVER', data: { employee_ids: ['108'] } })
      }
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await page.clickButton('送出申請')

    const alerts = [...page.visible().querySelectorAll('[role="alert"]')].map((element) => element.textContent)
    expect(alerts).toContain('簽核人帳號已停用或不符合資格，請重新選擇')
    const marked = [...page.visible().querySelectorAll('li[aria-invalid="true"]')].map((item) => item.textContent)
    expect(marked).toHaveLength(1)
    expect(marked[0]).toContain('業務主管甲')
  })

  it('INCOMPLETE from the backend shows the required message under each listed field', async () => {
    const backend = fakeBackend()
    page.respond = async (url, init) => {
      if (init?.method === 'PUT' && url.endsWith('/submit')) {
        return json(400, { message: 'Some fields are required', code: 'INCOMPLETE', data: { fields: ['subject', 'description'] } })
      }
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await page.clickButton('送出申請')
    const alerts = [...page.visible().querySelectorAll('[role="alert"]')].map((element) => element.textContent)
    expect(alerts).toEqual(expect.arrayContaining(['請填寫主旨', '請填寫內容說明']))
  })
})

const removeLabels = () =>
  [...page.visible().querySelectorAll('button[aria-label^="移除 "]')].map((button) => button.getAttribute('aria-label'))

describe('Saving and submitting a saved draft again: form', () => {
  beforeEach(() => {
    URL.createObjectURL = () => 'blob:test'
  })

  // 審查：既有草稿第二次存檔會刪掉剛上傳的附件再重傳
  it('adding a PDF to a saved draft and saving twice uploads it once and deletes nothing; submitting keeps attachment 41', async () => {
    const backend = fakeBackend()
    page.respond = backend.handle
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await page.clickButton('存草稿')
    expect(page.path()).toBe('/approvals/requests/12/edit')

    await chooseFiles(['報價單.pdf'])
    backend.calls.length = 0
    await page.clickButton('存草稿')
    await page.clickButton('存草稿')
    expect(backend.calls.filter((call) => call.includes('/attachments'))).toEqual(['POST /api/approvals/12/attachments'])

    await page.clickButton('送出申請')
    expect(backend.calls.some((call) => call.startsWith('DELETE'))).toBe(false)
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('申請已送出')
  })

  // 審查：儲存或送出期間仍可修改表單
  it('while saving, the form fields, attachments and stage buttons are locked, and unlocked when it finishes', async () => {
    const backend = fakeBackend()
    let release: () => void = () => {}
    page.respond = async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/api/approvals')) await new Promise<void>((resolve) => (release = resolve))
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await page.clickButton('存草稿')

    const subject = page.visible().querySelector<HTMLInputElement>('input[placeholder="請輸入主旨"]')!
    const fieldset = subject.closest('fieldset')!
    expect(fieldset.disabled).toBe(true)
    for (const text of ['選擇檔案', '新增關卡']) {
      const button = [...fieldset.querySelectorAll('button')].find((element) => element.textContent?.trim() === text)
      expect(button?.closest('fieldset')).toBe(fieldset)
    }

    release()
    await page.settle()
    expect(page.path()).toBe('/approvals/requests/12/edit')
    expect(page.visible().querySelector('input[placeholder="請輸入主旨"]')!.closest('fieldset')!.disabled).toBe(false)
  })

  // 審查：收到 INVALID_APPROVER 時重新取得人員名單
  it('INVALID_APPROVER reads the directory again', async () => {
    const backend = fakeBackend()
    page.respond = async (url, init) => {
      if (init?.method === 'PUT' && url.endsWith('/submit')) {
        return json(400, { message: 'Approvers must be active', code: 'INVALID_APPROVER', data: { employee_ids: ['108'] } })
      }
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    const reads = () => backend.calls.filter((call) => call === 'GET /api/directory').length
    const before = reads()
    await page.clickButton('送出申請')
    expect(reads()).toBe(before + 1)
  })

  // 審查：送出途中失敗後重新整理頁面，表單會留著傳不上去的附件
  it('after a partial failure the carried notice is cleared from history; reopening with a file that is gone asks to choose it again and does not upload it', async () => {
    const backend = fakeBackend()
    let failNextUpload = false
    page.respond = async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/attachments')) {
        if (failNextUpload) throw new TypeError('Failed to fetch')
        failNextUpload = true
      }
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await chooseFiles(['報價單.pdf', '規格.pdf'])
    await page.clickButton('送出申請')
    expect(page.path()).toBe('/approvals/requests/12/edit')
    expect(page.visible().querySelector('[role="alert"]')?.textContent).toBe('已存成草稿，尚未送出：無法連線到伺服器')
    // 提示已讀進表單，history state 清掉，重新整理時不會再出現
    expect(page.locationState()).toBeNull()

    // 重新整理：模組重新載入，先前選取的檔案已不在記憶體；舊瀏覽器的 history state 仍帶著沒上傳的附件
    await page.cleanup()
    page = setupBackendPage()
    page.respond = backend.handle
    await page.open(
      {
        pathname: '/approvals/requests/12/edit',
        state: { pendingAttachments: [{ id: 'gone', name: '規格.pdf', mimeType: 'application/pdf', size: 4 }] },
      },
      applicant,
    )
    const alerts = [...page.visible().querySelectorAll('[role="alert"]')].map((element) => element.textContent)
    expect(alerts).toContain('找不到「規格.pdf」的檔案，請移除後重新選擇')
    expect(removeLabels()).toEqual(['移除 報價單.pdf'])

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.some((call) => call.includes('/attachments'))).toBe(false)
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('申請已送出')
  })
})

// 審查：附件檔案缺少記憶體釋放機制
describe('Releasing attachment files: form', () => {
  let revoked: string[]
  beforeEach(async () => {
    // 上一個案例關閉表單時排定的釋放（下一輪才執行）先跑完，不算進這個案例
    await new Promise((resolve) => setTimeout(resolve, 0))
    let next = 0
    revoked = []
    URL.createObjectURL = () => `blob:test-${++next}`
    URL.revokeObjectURL = (url: string) => void revoked.push(url)
  })

  it('removing an attachment that was not saved yet releases its object URL', async () => {
    page.respond = fakeBackend().handle
    await page.open('/approvals/new', applicant)
    await chooseFiles(['報價單.pdf', '規格.pdf'])
    const remove = page.visible().querySelector<HTMLButtonElement>('button[aria-label="移除 規格.pdf"]')!
    const { act } = await import('react')
    await act(async () => remove.click())
    await page.settle()
    expect(revoked).toEqual(['blob:test-2'])
    expect(removeLabels()).toEqual(['移除 報價單.pdf'])
  })

  it('closing the form releases the attachments that were never saved', async () => {
    page.respond = fakeBackend().handle
    await page.open('/approvals/new', applicant)
    await chooseFiles(['報價單.pdf'])
    await page.cleanup()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(revoked).toEqual(['blob:test-1'])
    // afterEach 會再呼叫一次 cleanup
    page = setupBackendPage()
  })

  it('after saving, the uploaded files are released and leaving the form releases nothing more', async () => {
    page.respond = fakeBackend().handle
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await chooseFiles(['報價單.pdf'])
    await page.clickButton('存草稿')
    expect(page.path()).toBe('/approvals/requests/12/edit')
    expect(revoked).toEqual(['blob:test-1'])
    await page.cleanup()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(revoked).toEqual(['blob:test-1'])
    page = setupBackendPage()
  })
})

// 審查（00c9215）：送出途中關閉表單會提前釋放待上傳檔案
describe('Leaving the form while it is saving: form', () => {
  let revoked: string[]
  beforeEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    let next = 0
    revoked = []
    URL.createObjectURL = () => `blob:test-${++next}`
    URL.revokeObjectURL = (url: string) => void revoked.push(url)
  })

  const writes = (calls: string[]) => calls.filter((call) => !call.startsWith('GET'))

  it('leaving while the draft is being created still uploads the file once, then submits, and releases it', async () => {
    const backend = fakeBackend()
    let answer: () => void = () => {}
    page.respond = async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/api/approvals')) await new Promise<void>((resolve) => (answer = resolve))
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await chooseFiles(['wait.pdf'])
    await page.clickButton('送出申請')
    // 離開簽核模組，表單卸載；settle 會跑完延到下一輪的清理
    await page.navigate('/')
    answer()
    await page.settle()
    expect(writes(backend.calls)).toEqual(['POST /api/approvals', 'POST /api/approvals/12/attachments', 'PUT /api/approvals/12/submit'])
    expect(revoked).toEqual(['blob:test-1'])
    expect(page.path()).toBe('/')
  })

  it('leaving while the first of two files is uploading still uploads the second', async () => {
    const backend = fakeBackend()
    let answer: () => void = () => {}
    let uploads = 0
    page.respond = async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/attachments') && uploads++ === 0) {
        await new Promise<void>((resolve) => (answer = resolve))
      }
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await chooseFiles(['報價單.pdf', '規格.pdf'])
    await page.clickButton('送出申請')
    await page.navigate('/')
    answer()
    await page.settle()
    expect(writes(backend.calls)).toEqual([
      'POST /api/approvals',
      'POST /api/approvals/12/attachments',
      'POST /api/approvals/12/attachments',
      'PUT /api/approvals/12/submit',
    ])
    expect([...revoked].sort()).toEqual(['blob:test-1', 'blob:test-2'])
  })

  it('leaving while a new draft is being saved does not bring the user back to the edit page when it finishes', async () => {
    const backend = fakeBackend()
    let answer: () => void = () => {}
    page.respond = async (url, init) => {
      if (init?.method === 'POST' && url.endsWith('/api/approvals')) await new Promise<void>((resolve) => (answer = resolve))
      return backend.handle(url, init)
    }
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await page.clickButton('存草稿')
    await page.navigate('/')
    answer()
    await page.settle()
    expect(writes(backend.calls)).toEqual(['POST /api/approvals'])
    expect(page.path()).toBe('/')
  })
})

// 審查（1aa7333、00c9215）：其他分頁已刪掉的後端附件，舊表單會把它當成本機新檔案上傳
describe('An attachment deleted in another tab: form', () => {
  beforeEach(() => {
    URL.createObjectURL = () => 'blob:test'
  })

  /** 存好有附件 41（old.pdf）的草稿，之後其他分頁刪掉 41，這個表單再加入 new.pdf */
  async function openWithDeletedAttachment() {
    const backend = fakeBackend()
    page.respond = backend.handle
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await chooseFiles(['old.pdf'])
    await page.clickButton('存草稿')
    expect(page.path()).toBe('/approvals/requests/12/edit')
    expect(removeLabels()).toEqual(['移除 old.pdf'])
    backend.deleteElsewhere('41')
    await chooseFiles(['new.pdf'])
    backend.calls.length = 0
    return backend
  }

  const alerts = () => [...page.visible().querySelectorAll('[role=alert]')].map((element) => element.textContent)
  const attachmentCalls = (calls: string[]) => calls.filter((call) => call.includes('/attachments'))

  it('saving with only a new file says old.pdf was deleted, keeps new.pdf, and saving again uploads it once', async () => {
    const backend = await openWithDeletedAttachment()
    await page.clickButton('存草稿')
    expect(alerts()).toContain('附件「old.pdf」已在其他地方刪除，表單已移除。這次沒有異動附件，請確認後再操作一次')
    expect(removeLabels()).toEqual(['移除 new.pdf'])
    expect(attachmentCalls(backend.calls)).toEqual([])

    await page.clickButton('存草稿')
    expect(attachmentCalls(backend.calls)).toEqual(['POST /api/approvals/12/attachments'])
    expect(removeLabels()).toEqual(['移除 new.pdf'])
    expect(backend.calls.some((call) => call.startsWith('DELETE'))).toBe(false)
  })

  it('submitting with the subject also changed saves the subject, keeps the edit and new.pdf, and submitting again uploads it once', async () => {
    const backend = await openWithDeletedAttachment()
    await page.fill('input[placeholder=請輸入主旨]', '採購兩台筆電')
    await page.clickButton('送出申請')
    expect(alerts()).toContain(
      '附件「old.pdf」已在其他地方刪除，表單已移除。其他修改已存成草稿，這次沒有異動附件，也沒有送出，請確認後再操作一次',
    )
    expect(backend.calls.filter((call) => call.startsWith('PATCH'))).toEqual(['PATCH /api/approvals/12'])
    expect(attachmentCalls(backend.calls)).toEqual([])
    expect(backend.calls.some((call) => call.endsWith('/submit'))).toBe(false)
    expect((page.visible().querySelector('input[placeholder=請輸入主旨]') as HTMLInputElement).value).toBe('採購兩台筆電')
    expect(removeLabels()).toEqual(['移除 new.pdf'])

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(attachmentCalls(backend.calls)).toEqual(['POST /api/approvals/12/attachments'])
    expect(backend.calls.some((call) => call.startsWith('DELETE'))).toBe(false)
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('申請已送出')
  })
})

// 審查（cc284a8 andy）：沒改內容直接送出漏查附件；兩個分頁各刪一份附件後，表單放回使用者剛移除的附件
describe('Checking attachments before submitting, and attachments removed in two tabs: form', () => {
  beforeEach(() => {
    URL.createObjectURL = () => 'blob:test'
  })

  const alerts = () => [...page.visible().querySelectorAll('[role=alert]')].map((element) => element.textContent)
  const submitted = () => document.querySelector('[role=dialog]')?.textContent?.includes('申請已送出') ?? false
  async function removeAttachment(name: string) {
    const remove = page.visible().querySelector<HTMLButtonElement>(`button[aria-label="移除 ${name}"]`)!
    const { act } = await import('react')
    await act(async () => remove.click())
    await page.settle()
  }

  /** 存好附件 41、42（a.pdf、b.pdf）的草稿 */
  async function openSavedDraft(names: string[]) {
    const backend = fakeBackend()
    page.respond = backend.handle
    await page.open('/approvals/new', applicant)
    await fillNewRequest()
    await chooseFiles(names)
    await page.clickButton('存草稿')
    expect(page.path()).toBe('/approvals/requests/12/edit')
    backend.calls.length = 0
    return backend
  }

  // spectra-scenario: approval-backend / Submitting unchanged after another tab deleted an attachment
  it('submitting without any change after another tab deleted the only attachment: reads only, says so, and submits once after confirming', async () => {
    const backend = await openSavedDraft(['quote.pdf'])
    backend.deleteElsewhere('41')
    await page.clickButton('送出申請')
    expect(alerts()).toContain('附件「quote.pdf」已在其他地方刪除，表單已移除。這次沒有異動附件，也沒有送出，請確認後再操作一次')
    expect(backend.calls).toEqual(['GET /api/approvals/12'])
    expect(removeLabels()).toEqual([])
    expect(submitted()).toBe(false)

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.filter((call) => call.endsWith('/submit'))).toEqual(['PUT /api/approvals/12/submit'])
    expect(submitted()).toBe(true)
  })

  it('submitting without any change when the latest request cannot be read: nothing is submitted, and trying again works', async () => {
    const backend = await openSavedDraft(['quote.pdf'])
    backend.failures.get = 1
    await page.clickButton('送出申請')
    expect(alerts().some((text) => text?.startsWith('無法確認這筆申請的最新內容'))).toBe(true)
    expect(backend.calls.some((call) => call.endsWith('/submit'))).toBe(false)
    expect(removeLabels()).toEqual(['移除 quote.pdf'])

    await page.clickButton('送出申請')
    expect(backend.calls.filter((call) => call.endsWith('/submit'))).toEqual(['PUT /api/approvals/12/submit'])
    expect(submitted()).toBe(true)
  })

  // spectra-scenario: approval-backend / Each tab removed a different attachment
  it('this form removed b.pdf while another tab deleted a.pdf: neither comes back, and saving again deletes only b.pdf', async () => {
    const backend = await openSavedDraft(['a.pdf', 'b.pdf'])
    backend.deleteElsewhere('41')
    await removeAttachment('b.pdf')
    await page.clickButton('存草稿')
    expect(alerts()).toContain('附件「a.pdf」已在其他地方刪除，表單已移除。這次沒有異動附件，請確認後再操作一次')
    expect(removeLabels()).toEqual([])
    expect(backend.calls.some((call) => call.startsWith('DELETE'))).toBe(false)

    backend.calls.length = 0
    await page.clickButton('存草稿')
    expect(backend.calls.filter((call) => call.startsWith('DELETE'))).toEqual(['DELETE /api/approvals/12/attachments/42'])
    expect(removeLabels()).toEqual([])
  })

  // 審查（#139 ke 1）：其他分頁新增的附件，可能未經使用者確認就一起送簽
  // spectra-scenario: approval-backend / Submitting after another tab added an attachment
  it('submitting without any change after another tab added internal.pdf: stops, shows it on the form, and submits once after confirming', async () => {
    const backend = await openSavedDraft(['quote.pdf'])
    backend.addElsewhere('internal.pdf')
    await page.clickButton('送出申請')
    expect(alerts()).toContain('其他地方新增了附件「internal.pdf」，已加到表單上。這次沒有異動附件，也沒有送出，請確認後再操作一次')
    expect(backend.calls).toEqual(['GET /api/approvals/12'])
    expect(removeLabels()).toEqual(['移除 quote.pdf', '移除 internal.pdf'])
    expect(submitted()).toBe(false)

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.filter((call) => call.endsWith('/submit'))).toEqual(['PUT /api/approvals/12/submit'])
    expect(backend.calls.some((call) => call.startsWith('DELETE'))).toBe(false)
    expect(submitted()).toBe(true)
  })

  it('removing internal.pdf after the notice and submitting again deletes it and submits', async () => {
    const backend = await openSavedDraft(['quote.pdf'])
    backend.addElsewhere('internal.pdf')
    await page.clickButton('送出申請')
    await removeAttachment('internal.pdf')
    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.filter((call) => call.startsWith('DELETE'))).toEqual(['DELETE /api/approvals/12/attachments/42'])
    expect(submitted()).toBe(true)
  })

  // 審查（#139 ke 2）：最後一次核對附件到實際送簽之間，仍可能漏件
  // spectra-scenario: approval-backend / Another tab deleted an attachment while this form uploaded
  it('another tab deleting quote.pdf while c.pdf uploads: not submitted, c.pdf stays saved, and submitting again does not upload it again', async () => {
    const backend = await openSavedDraft(['quote.pdf'])
    await chooseFiles(['c.pdf'])
    backend.hooks.afterUpload = () => backend.deleteElsewhere('41')
    await page.clickButton('送出申請')
    expect(alerts()).toContain('附件「quote.pdf」已在其他地方刪除，表單已移除。附件的異動已存成草稿，這次沒有送出，請確認後再操作一次')
    expect(removeLabels()).toEqual(['移除 c.pdf'])
    expect(backend.calls.some((call) => call.endsWith('/submit'))).toBe(false)

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.some((call) => call.startsWith('POST') && call.includes('/attachments'))).toBe(false)
    expect(backend.calls.filter((call) => call.endsWith('/submit'))).toEqual(['PUT /api/approvals/12/submit'])
    expect(submitted()).toBe(true)
  })

  it('the same with a new c.pdf: c.pdf stays for the retry and is uploaded once', async () => {
    const backend = await openSavedDraft(['a.pdf', 'b.pdf'])
    backend.deleteElsewhere('41')
    await removeAttachment('b.pdf')
    await chooseFiles(['c.pdf'])
    await page.clickButton('送出申請')
    expect(removeLabels()).toEqual(['移除 c.pdf'])
    expect(backend.calls.some((call) => call.startsWith('DELETE') || call.includes('/attachments'))).toBe(false)

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.filter((call) => call.startsWith('DELETE'))).toEqual(['DELETE /api/approvals/12/attachments/42'])
    expect(backend.calls.filter((call) => call.startsWith('POST') && call.includes('/attachments'))).toHaveLength(1)
    expect(submitted()).toBe(true)
  })

  // #164：送出時帶上確認要送出的附件，讓後端核對
  it('submitting sends the attachments the form kept plus the ones just uploaded as attachment_ids', async () => {
    const backend = await openSavedDraft(['a.pdf', 'b.pdf'])
    await removeAttachment('b.pdf')
    await chooseFiles(['c.pdf'])
    await page.clickButton('送出申請')
    expect(backend.submittedIds).toEqual([['41', '43']])
    expect(submitted()).toBe(true)
  })

  // spectra-scenario: approval-backend / Another tab deleted an attachment right before the submit
  it('another tab deleting quote.pdf after the last read: the backend answers 409, the form removes it, and submitting again submits once', async () => {
    const backend = await openSavedDraft(['quote.pdf'])
    backend.hooks.beforeSubmit = () => backend.deleteElsewhere('41')
    await page.clickButton('送出申請')
    expect(alerts()).toContain('附件「quote.pdf」已在其他地方刪除，表單已移除。這次沒有異動附件，也沒有送出，請確認後再操作一次')
    expect(backend.calls).toEqual(['GET /api/approvals/12', 'PUT /api/approvals/12/submit', 'GET /api/approvals/12'])
    expect(removeLabels()).toEqual([])
    expect(submitted()).toBe(false)

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.submittedIds.at(-1)).toEqual([])
    expect(submitted()).toBe(true)
  })

  // spectra-scenario: approval-backend / Another tab added an attachment right before the submit
  it('another tab adding internal.pdf after c.pdf was uploaded and checked: not submitted, both are on the form, and submitting again does not upload c.pdf again', async () => {
    const backend = await openSavedDraft(['quote.pdf'])
    await chooseFiles(['c.pdf'])
    backend.hooks.beforeSubmit = () => backend.addElsewhere('internal.pdf')
    await page.clickButton('送出申請')
    expect(alerts()).toContain('其他地方新增了附件「internal.pdf」，已加到表單上。附件的異動已存成草稿，這次沒有送出，請確認後再操作一次')
    expect(removeLabels()).toEqual(['移除 quote.pdf', '移除 c.pdf', '移除 internal.pdf'])
    expect(submitted()).toBe(false)

    backend.calls.length = 0
    await page.clickButton('送出申請')
    expect(backend.calls.some((call) => call.startsWith('POST') && call.includes('/attachments'))).toBe(false)
    expect(backend.calls.filter((call) => call.endsWith('/submit'))).toEqual(['PUT /api/approvals/12/submit'])
    expect(submitted()).toBe(true)
  })
})
