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
