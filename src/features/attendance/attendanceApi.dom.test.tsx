// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { AttendanceCard } from '../home/AttendanceCard'
import { readApiSession } from '../../auth/apiSession'
import { CurrentUserContext } from '../../auth/currentUserContext'
import * as apiClient from '../../lib/api/client'
import { ApiError } from '../../lib/api/client'
import { mockUsers } from '../../mocks/users'
import { CompanyRecords } from './CompanyRecords'
import { API_PROOF_LIMIT, readProof } from './proof'
import { AttendanceProvider } from './AttendanceProvider'
import { AttendanceContext, useAttendance } from './attendanceContext'
import { attendanceError, createApiAttendanceStore } from './attendanceApi'
import { LeaveDialog } from './LeaveDialog'
import { createAttendanceStore } from './storage'
import { submitCorrection } from './actions'
import * as attachments from './attachments'
import { EmployeeAttendance } from './EmployeeAttendance'
import { ManagerAttendance } from './ManagerAttendance'
import { attendanceForEmployee } from './queries'

const request = vi.hoisted(() => vi.fn<(path: string) => Promise<unknown>>())
vi.mock('../../auth/authApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/authApi')>()),
  authorizedRequest: request,
}))
vi.mock('../../auth/apiSession', () => ({ readApiSession: vi.fn() }))

const admin = mockUsers.find((user) => user.role === 'admin')!
const pendingLeaves = '/api/leaves?status=pending'
const pendingCorrections = '/api/attendance/corrections?status=pending'
const personalCorrections = '/api/attendance/corrections/me'
const personalLeaves = '/api/leaves/me'
const leave = {
  id: '11',
  employee_id: '2',
  name: '測試申請人',
  status: 'pending',
  leave_type: '事假',
  start_at: '2026-11-10T09:00:00+08:00',
  end_at: '2026-11-10T10:00:00+08:00',
  created_at: '2026-11-09T00:00:00Z',
}
const correction = {
  id: '21',
  employee_id: '1',
  status: 'pending',
  attendance_date: '2026-11-08',
  requested_clock_in_time: '2026-11-08T09:00:00+08:00',
  created_at: leave.created_at,
}
const responses: Record<string, unknown[]> = {
  '/api/leaves/types': [{ id: '1', name: '事假' }],
  [personalLeaves]: [{ ...leave, id: '12', employee_id: '1' }],
  [personalCorrections]: [correction],
  [pendingLeaves]: [leave],
  [pendingCorrections]: [{ ...correction, id: '22', employee_id: '2' }],
  '/api/attendance/me': [{ employee_id: '1', attendance_date: '2026-11-09', clock_in_time: leave.start_at, clock_out_time: null }],
}

function setup() {
  const store = createApiAttendanceStore(admin)
  function display(review: boolean) {
    return (
      <CurrentUserContext.Provider value={{ currentUser: admin, setCurrentUserId: vi.fn() }}>
        <AttendanceContext.Provider value={store}>
          {review ? (
            <ManagerAttendance leaveOnly={false} onShowAll={vi.fn()} />
          ) : (
            <EmployeeAttendance showPending={false} leaveOnly={false} onClosePending={vi.fn()} />
          )}
        </AttendanceContext.Provider>
      </CurrentUserContext.Provider>
    )
  }
  return { store, display }
}

beforeEach(() => {
  request.mockReset()
  vi.mocked(readApiSession).mockReturnValue({ token: 'test', expiresAt: Date.now() + 60000, user: admin })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it.each(['leave', 'correction'])('撤銷 %s 先同步，晚到的核准與舊歷史清單不能再覆寫結果', async (kind) => {
  const { store } = setup()
  const pending = kind === 'leave' ? pendingLeaves : pendingCorrections
  const url = kind === 'leave' ? '/api/leaves' : '/api/attendance/corrections'
  const row = { ...(kind === 'leave' ? leave : correction), id: '11', employee_id: leave.employee_id }
  const cancelledAt = '2026-11-11T08:15:16Z'
  let finish!: (value: unknown) => void
  const response = new Promise((resolve) => {
    finish = resolve
  })
  let status = 'pending'
  request.mockImplementation(async (path) => {
    if (path === pending && status === 'pending') return [row]
    if (path.endsWith('/review')) return response
    if (path === url + '?status=processed' && status !== 'pending') {
      return [{ ...row, status, cancelled_at: status === 'cancelled' ? cancelledAt : null }]
    }
    return []
  })
  await store.refresh()
  const approve = store.remote!.review(kind + '-11', { status: 'approved' })
  status = 'cancelled'
  await store.refresh()
  const decision = () => store.getState().snapshot.requests[0]?.decision
  expect(decision()).toEqual({ status: 'withdrawn', decidedAt: cancelledAt })
  status = 'approved'
  finish({ ...row, status })
  await approve
  expect(decision()).toEqual({ status: 'withdrawn', decidedAt: cancelledAt })
  await store.refresh()
  expect(decision()).toEqual({ status: 'withdrawn', decidedAt: cancelledAt })
})

function openParentalLeave(demo = false) {
  const currentUser = mockUsers.find((user) => user.department === 'hr' && user.role === 'manager')!
  const store = demo ? createAttendanceStore({ transact: vi.fn() }) : createApiAttendanceStore(currentUser)
  render(
    <MemoryRouter>
      <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: vi.fn() }}>
        <AttendanceContext.Provider value={store}>
          <LeaveDialog onClose={vi.fn()} />
        </AttendanceContext.Provider>
      </CurrentUserContext.Provider>
    </MemoryRouter>,
  )
  if (demo) fireEvent.click(screen.getByRole('button', { name: '更多假別' }))
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '育嬰留職停薪申請' }))
}

const self = { id: '2', name: '本人', department: 'hr', job_grade: 'manager' }
const colleague = { id: '71', name: '通訊錄同事', department: 'hr', job_grade: 'staff' }
const manager = { id: '72', name: '通訊錄主管', department: ' HR ', job_grade: ' Manager ' }
const departmentOnly = /再聯絡人資部確認.*搜尋人資部的同事/

it.each([
  { scenario: '優先找其他人資主管', directory: [self, colleague, manager], expected: /人資部的通訊錄主管.*搜尋「通訊錄主管」/ },
  { scenario: '排除本人後找第一位同事', directory: [self, colleague], expected: /人資部的通訊錄同事.*搜尋「通訊錄同事」/ },
  { scenario: '只有本人', directory: [self], expected: departmentOnly },
  { scenario: '只有其他部門', directory: [{ ...manager, department: 'it' }], expected: departmentOnly },
  { scenario: '讀取失敗', directory: null, expected: departmentOnly },
])('育嬰留停通訊錄：$scenario', async ({ directory, expected }) => {
  let finish!: () => void
  const pending = new Promise((resolve, reject) => {
    finish = () => (directory ? resolve(directory) : reject(new Error('offline')))
  })
  request.mockReturnValue(pending)
  openParentalLeave()
  expect(request).toHaveBeenCalledWith('/api/directory', expect.anything())
  expect(screen.getByRole('dialog').textContent).toMatch(departmentOnly)
  await act(async () => finish())
  expect(screen.getByRole('dialog').textContent).toMatch(expected)
})

it('示範模式的人資主管看到其他示範同事，無須讀取通訊錄', () => {
  openParentalLeave(true)
  expect(screen.getByRole('dialog').textContent).toMatch(/人資部的黃怡君.*搜尋「黃怡君」/)
  expect(request).not.toHaveBeenCalled()
})

it('證明甲無權下載，乙成功也不能核准，甲重試成功才解除限制', async () => {
  const { store, display } = setup()
  const files = [
    { id: '31', file_name: 'first.png' },
    { id: '32', file_name: 'second.pdf' },
  ]
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [{ ...leave, requires_attachment: true, attachment_count: 2 }]
    if (path.endsWith('/attachments')) return files
    return []
  })
  const link = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.spyOn(attachments, 'downloadAttachment')
    .mockRejectedValueOnce(new ApiError(403, 'Forbidden'))
    .mockResolvedValue('https://example.invalid/proof')
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  const first = await screen.findByText('first.png')
  const disabled = () => screen.getByRole('button', { name: '核准' }).hasAttribute('disabled')
  await act(async () => {
    fireEvent.click(first)
  })
  expect(disabled()).toBe(true)
  await act(async () => {
    fireEvent.click(screen.getByText('second.pdf'))
  })
  expect(link).toHaveBeenCalledTimes(1)
  expect(disabled()).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: '關閉' }))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  const reopened = await screen.findByText('first.png')
  expect(disabled()).toBe(true)
  expect(await store.remote!.review('leave-11', { status: 'approved' })).not.toBe('')
  expect(request.mock.calls.some(([path]) => path.endsWith('/review'))).toBe(false)
  expect(screen.getByRole('dialog').textContent).toContain('權限')
  await act(async () => {
    fireEvent.click(reopened)
  })
  expect(disabled()).toBe(false)
  expect(screen.getByRole('dialog').textContent).not.toContain('權限')
})

it('後端確認已補登後刷新兩個來源，資料仍落後也不再送同日相同方向', async () => {
  const { store, display } = setup()
  const post = '/api/attendance/corrections'
  let synced = false
  let status = ''
  request.mockImplementation(async (path) => {
    if (path === personalCorrections && status) return [{ ...correction, employee_id: String(admin.id), status }]
    if (path.startsWith('/api/attendance/me?'))
      return [
        {
          ...missingPunches,
          status: 'absent',
          clock_in_time: synced ? correction.requested_clock_in_time : null,
        },
      ]
    if (path === post) throw new ApiError(409, 'Conflict', 'ALREADY_CORRECTED')
    return []
  })
  await store.refresh()
  render(display(false))
  const buttons = () => screen.queryAllByRole('button', { name: /申請補登.*上班/ })
  fireEvent.click(buttons()[0])
  const dialog = screen.getByRole('dialog')
  fireEvent.change(dialog.querySelector('input[type="time"]')!, { target: { value: '09:00' } })
  fireEvent.change(dialog.querySelector('input[maxlength="500"]')!, { target: { value: '忘記打卡' } })
  request.mockClear()
  const send = () => fireEvent.click(screen.getByRole('button', { name: '送出申請' }))
  await act(async () => {
    send()
  })
  expect(dialog.textContent).toContain('已完成補登')
  expect(request.mock.calls.some(([path]) => path.startsWith('/api/attendance/me?'))).toBe(true)
  expect(request.mock.calls.some(([path]) => path === personalCorrections)).toBe(true)
  expect(screen.getByRole('button', { name: '送出申請' }).hasAttribute('disabled')).toBe(true)
  await act(async () => {
    send()
  })
  expect(request.mock.calls.filter(([path]) => path === post)).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(buttons()).toHaveLength(0)
  expect(screen.getAllByRole('button', { name: /申請補登.*下班/ }).length).toBeGreaterThan(0)
  synced = true
  status = 'approved'
  await act(async () => store.refresh())
  expect(store.getState().snapshot.records[0].clockIn).toBe('09:00')
  expect(buttons()).toHaveLength(0)
  synced = false
  await act(async () => store.refresh())
  expect(store.getState().snapshot.records[0].clockIn).toBe('09:00')
  expect(buttons()).toHaveLength(0)
  expect(
    await store.remote!.submit({
      type: 'correction',
      date: correction.attendance_date,
      punch: 'clockIn',
      time: '09:00',
      reason: '忘記打卡',
    }),
  ).toContain('已完成補登')
  expect(request.mock.calls.filter(([path]) => path === post)).toHaveLength(1)
  status = 'cancelled'
  await act(async () => store.remote!.retry('personalCorrections'))
  expect(store.getState().snapshot.records[0].clockIn).toBeNull()
  expect(buttons().length).toBeGreaterThan(0)
})

it('補登回覆已有待審申請，清單仍空時鎖定同一天的打卡方向，駁回後解除', async () => {
  const { store, display } = setup()
  const post = '/api/attendance/corrections'
  let status = ''
  const previous = { ...correction, employee_id: String(admin.id), id: '99', status: 'rejected' }
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return [{ ...missingPunches, status: 'absent' }]
    if (path === post) throw new ApiError(409, 'Conflict', 'CORRECTION_PENDING')
    if (path === personalCorrections) {
      return status ? [previous, { ...correction, employee_id: String(admin.id), status }] : [previous]
    }
    return []
  })
  await store.refresh()
  render(display(false))
  const buttons = () => screen.queryAllByRole('button', { name: /申請補登.*上班/ })
  fireEvent.click(buttons()[0])
  const dialog = screen.getByRole('dialog')
  fireEvent.change(dialog.querySelector('input[type="time"]')!, { target: { value: '09:00' } })
  fireEvent.change(dialog.querySelector('input[maxlength="500"]')!, { target: { value: '忘記打卡' } })
  const send = () => fireEvent.click(screen.getByRole('button', { name: '送出申請' }))
  await act(async () => {
    send()
  })
  expect(dialog.textContent).toContain('這次打卡已有待審核的補登申請，請勿重複送件。若申請已審核完成，請重新整理頁面。')
  expect(screen.getByRole('button', { name: '送出申請' }).hasAttribute('disabled')).toBe(true)
  await act(async () => {
    send()
  })
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  await act(async () => store.refresh())
  expect(buttons()).toHaveLength(0)
  expect(screen.getAllByRole('button', { name: /申請補登.*下班/ }).length).toBeGreaterThan(0)
  expect(request.mock.calls.filter(([path]) => path === post)).toHaveLength(1)
  status = 'pending'
  await act(async () => store.remote!.retry('personalCorrections'))
  expect(buttons()).toHaveLength(0)
  status = 'rejected'
  await act(async () => store.remote!.retry('personalCorrections'))
  expect(buttons().length).toBeGreaterThan(0)
})

it('補登回傳完整待審單但持續未列入清單，停止沿用送件副本；重新同步時採用伺服器結果', async () => {
  const { store } = setup()
  const row = { ...correction, employee_id: String(admin.id) }
  let synced = false
  request.mockImplementation(async (path) => {
    if (path === '/api/attendance/corrections') return row
    if (path === personalCorrections && synced) return [{ ...row, status: 'approved' }]
    return []
  })
  await store.refresh()
  await store.remote!.submit({ type: 'correction', date: row.attendance_date, punch: 'clockIn', time: '09:00', reason: '忘記打卡' })
  const read = () => store.remote!.retry('personalCorrections')
  await read()
  await read()
  expect(store.getState().snapshot.requests).toHaveLength(1)
  await read()
  expect(store.getState().snapshot.requests).toHaveLength(0)
  synced = true
  await read()
  expect(store.getState().snapshot.requests[0]?.decision?.status).toBe('approved')
})

it('補登只有單號時出勤及申請清單均標示同步中，讀取失敗不計次，確認持續漏列後釋放缺卡', async () => {
  const { store, display } = setup()
  let offline = false
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return responses['/api/attendance/me']
    if (path === '/api/attendance/corrections') return { id: correction.id }
    if (path === personalCorrections && offline) throw new Error('offline')
    return []
  })
  await store.refresh()
  await store.remote!.submit({ type: 'correction', date: '2026-11-09', punch: 'clockOut', time: '18:00', reason: '忘記打卡' })
  render(display(false))
  const buttons = () => screen.queryAllByRole('button', { name: /申請補登.*下班/ })
  const read = () => store.remote!.retry('personalCorrections')
  expect(screen.getAllByText('補登狀態暫時無法確認').length).toBeGreaterThan(0)
  expect(screen.queryByText('補登待審核')).toBeNull()
  expect(screen.getByRole('button', { name: '待審核申請' }).textContent).toMatch(/0 筆.*1 筆狀態同步中/)
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  expect(screen.getByRole('dialog').textContent).toMatch(/共 0 筆.*1 筆狀態同步中/)
  expect(screen.getByRole('dialog').textContent).toContain('暫時無法確認')
  expect(screen.queryByText('待審核')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '關閉' }))
  offline = true
  await act(async () => read())
  offline = false
  await act(async () => read())
  expect(buttons()).toHaveLength(0)
  await act(async () => read())
  expect(store.getState().snapshot.requests).toHaveLength(0)
  expect(buttons().length).toBeGreaterThan(0)
})

it.each(['leave', 'correction'])('撤回 %s 的時間與紀錄容許一次成功漏列，連續兩次漏列才移除', async (kind) => {
  const { store, display } = setup()
  const source = kind === 'leave' ? personalLeaves : personalCorrections
  const entry = {
    ...(kind === 'leave' ? leave : correction),
    employee_id: String(admin.id),
    status: 'cancelled',
    cancelled_at: '2026-11-12T10:00:00Z',
  }
  let missing = false
  request.mockImplementation(async (path) => (path === source && !missing ? [entry] : []))
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '查看撤回紀錄' }))
  const history = () => screen.getByRole('dialog').textContent
  const reload = () => store.remote!.retry(kind === 'leave' ? 'personalLeaves' : 'personalCorrections')
  missing = true
  await act(async () => reload())
  expect(history()).toContain('2026/11/12 18:00:00')
  missing = false
  await act(async () => reload())
  expect(store.getState().snapshot.requests).toHaveLength(1)
  missing = true
  await act(async () => reload())
  await act(async () => reload())
  expect(store.getState().snapshot.requests).toHaveLength(0)
})

it.each([
  [409, 'ALREADY_REVIEWED'],
  [409, 'NOT_PENDING'],
  [403, 'SELF_REVIEW'],
] as const)('審核收到 %s %s 後，舊待審清單不能讓主管再次送件', async (status, code) => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [leave]
    if (path.endsWith('/review')) throw new ApiError(status, 'Conflict', code)
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認核准' }))
  })
  await act(async () => store.refresh())
  expect(screen.queryByRole('button', { name: '確認核准' })).toBeNull()
  expect(screen.getByRole('dialog').textContent).toContain('這筆申請已無法審核')
  expect(screen.queryByRole('button', { name: '查看詳情' })).toBeNull()
  expect(await store.remote!.review('leave-11', { status: 'approved' })).not.toBe('')
  expect(request.mock.calls.filter(([path]) => path.endsWith('/review'))).toHaveLength(1)
})

it.each(['leave', 'correction'])('撤回 %s 的寫入回應晚到且缺時間，保留清單已確認的實際時間', async (kind) => {
  const { store } = setup()
  const source = kind === 'leave' ? personalLeaves : personalCorrections
  const mine = { ...(kind === 'leave' ? leave : correction), id: '11', employee_id: String(admin.id) }
  const cancelledAt = '2026-11-13T09:00:13Z'
  let finish!: (value: unknown) => void
  const cancellation = new Promise((resolve) => {
    finish = resolve
  })
  let status = 'pending'
  request.mockImplementation(async (path) => {
    if (path.endsWith('/cancel')) return cancellation
    if (path === source) return [{ ...mine, status, cancelled_at: status === 'cancelled' ? cancelledAt : null }]
    return []
  })
  await store.refresh()
  const withdraw = store.remote!.withdraw(kind + '-11')
  status = 'cancelled'
  await store.refresh()
  const decision = () => store.getState().snapshot.requests[0]?.decision
  expect(decision()?.decidedAt).toBe(cancelledAt)
  status = 'pending'
  finish({ status: 'cancelled' })
  expect(await withdraw).toBe('')
  await store.refresh()
  expect(decision()).toEqual({ status: 'withdrawn', decidedAt: cancelledAt })
})

it.each(['leave', 'correction'])('撤回 %s 收到 ALREADY_REVIEWED 時，不再以舊清單重送撤回', async (kind) => {
  const { store, display } = setup()
  const source = kind === 'leave' ? personalLeaves : personalCorrections
  const mine = { ...(kind === 'leave' ? leave : correction), id: '11', employee_id: String(admin.id) }
  let status = 'pending'
  request.mockImplementation(async (path) => {
    if (path.endsWith('/cancel')) throw new ApiError(409, 'Conflict', 'ALREADY_REVIEWED')
    return path === source ? [{ ...mine, status }] : []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  fireEvent.click(screen.getByRole('button', { name: /撤回(請假|補登)/ }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認撤回' }))
  })
  expect(screen.queryByRole('button', { name: '確認撤回' })).toBeNull()
  expect(screen.getByRole('dialog').textContent).toContain('已經審核')
  await act(async () => {
    expect(await store.remote!.withdraw(kind + '-11')).not.toBe('')
  })
  expect(request.mock.calls.filter(([path]) => path.endsWith('/cancel'))).toHaveLength(1)
  status = 'approved'
  await act(async () => store.refresh())
  expect(store.getState().snapshot.requests[0].decision?.status).toBe('approved')
})

it('待審權限恢復後以新清單為準；真正已處理的單據仍不可操作', async () => {
  const { store } = setup()
  let denied = false
  let restored = false
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) {
      if (denied) throw new ApiError(403, 'Forbidden')
      return [leave]
    }
    if (path.endsWith('/review')) {
      if (!restored) throw new ApiError(403, 'Forbidden', 'NOT_REVIEWER')
      return { ...leave, status: 'approved' }
    }
    return []
  })
  await store.refresh()
  const approve = () => store.remote!.review('leave-11', { status: 'approved' })
  expect(await approve()).not.toBe('')
  expect(store.getState().snapshot.requests).toHaveLength(0)
  expect(await approve()).not.toBe('')
  denied = true
  await store.remote!.retry('pendingLeaves')
  expect(store.getState().snapshot.requests).toHaveLength(0)
  denied = false
  restored = true
  await store.remote!.retry('pendingLeaves')
  expect(store.getState().snapshot.requests[0]?.id).toBe('leave-11')
  expect(await approve()).toBe('')
  await store.refresh()
  expect(await approve()).not.toBe('')
  expect(request.mock.calls.filter(([path]) => path.endsWith('/review'))).toHaveLength(2)
})

it('假單只回傳單號且清單延遲時，待審申請仍提示必傳附件', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/types') return [{ id: '1', name: leave.leave_type, requires_attachment: true }]
    if (path === '/api/leaves') return { id: leave.id }
    return []
  })
  await store.refresh()
  expect(
    await store.remote!.submit({
      type: 'leave',
      leaveType: '事假',
      leaveTypeId: '1',
      start: '2026-11-10T09:00',
      end: '2026-11-10T10:00',
      reason: '事由',
      proof: null,
    }),
  ).toBe('')
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  expect(screen.getByRole('dialog').textContent).toContain('尚缺必要證明文件')
})

it('已在清單確認的補登連續兩次成功漏列才移除，斷線不算漏列，缺卡可再次申請', async () => {
  const { store, display } = setup()
  const mine = {
    ...correction,
    employee_id: String(admin.id),
    attendance_date: '2026-11-09',
    requested_clock_in_time: null,
    requested_clock_out_time: '2026-11-09T18:00:00+08:00',
  }
  let sent = false
  let offline = false
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return responses['/api/attendance/me']
    if (path === '/api/attendance/corrections') {
      sent = true
      return { id: mine.id }
    }
    if (path === personalCorrections) {
      if (offline) throw new Error('offline')
      return sent ? [mine] : []
    }
    return []
  })
  await store.refresh()
  await store.remote!.submit({ type: 'correction', date: mine.attendance_date, punch: 'clockOut', time: '18:00', reason: '忘記打卡' })
  const read = () => store.remote!.retry('personalCorrections')
  await read()
  render(display(false))
  const buttons = () => screen.queryAllByRole('button', { name: /申請補登.*下班/ })
  sent = false
  await act(async () => read())
  expect(buttons()).toHaveLength(0)
  offline = true
  await act(async () => read())
  expect(store.getState().snapshot.requests).toHaveLength(1)
  offline = false
  await act(async () => read())
  expect(store.getState().snapshot.requests).toHaveLength(0)
  expect(buttons().length).toBeGreaterThan(0)
})

it('假別讀取失敗可在確認視窗重試，保留草稿並在送件後顯示該單最新結果', async () => {
  const { store, display } = setup()
  let offline = false
  let sent = false
  let rejected = false
  let denied = false
  let synced = false
  request.mockImplementation(async (path) => {
    if (path === personalLeaves && denied) throw new ApiError(403, 'Forbidden')
    if (path === '/api/leaves/types') {
      if (offline) throw new Error('offline')
      return responses[path]
    }
    if (path === '/api/leaves') {
      sent = true
      return { id: leave.id }
    }
    if (path === personalLeaves && sent && synced)
      return [
        { ...leave, id: '99', employee_id: String(admin.id), status: 'approved' },
        { ...leave, employee_id: String(admin.id), status: rejected ? 'rejected' : 'pending', review_comment: '日期有誤' },
      ]
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '請假申請' }))
  fireEvent.click(screen.getByLabelText('假別'))
  fireEvent.click(screen.getByRole('option', { name: leave.leave_type }))
  for (const [field, value] of Object.entries({ start: '2026-11-10', end: '2026-11-10', 'start-hour': '09', 'end-hour': '10' })) {
    fireEvent.change(document.querySelector('[name="' + field + '"]')!, { target: { value } })
  }
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '保留原因' } })
  fireEvent.submit(document.querySelector('form')!)
  offline = true
  await act(async () => store.refresh())
  const confirm = () => screen.getByRole('button', { name: '確定送出' })
  expect(confirm().hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('dialog').textContent).not.toContain('假別已變更')
  offline = false
  await act(async () => {
    fireEvent.click(screen.getByRole('dialog').querySelector('button[aria-label^="重新讀取"]')!)
  })
  await act(async () => {
    fireEvent.click(confirm())
  })
  expect(request).toHaveBeenCalledWith('/api/leaves', expect.objectContaining({ body: expect.objectContaining({ reason: '保留原因' }) }))
  expect(screen.getByRole('dialog').textContent).toContain('暫時無法確認')
  expect(screen.getByRole('dialog').textContent).not.toContain('待審核')
  synced = true
  await act(async () => store.remote!.retry('personalLeaves'))
  expect(screen.getByRole('dialog').textContent).toContain('待審核')
  rejected = true
  await act(async () => store.remote!.retry('personalLeaves'))
  expect(screen.getByRole('dialog').textContent).toContain('已駁回')
  expect(screen.getByRole('dialog').textContent).not.toContain('待審核')
  denied = true
  await act(async () => store.remote!.retry('personalLeaves'))
  expect(screen.getByRole('dialog').textContent).toContain('暫時無法確認')
  expect(screen.getByRole('dialog').textContent).not.toContain('待審核')
})

it('補登送出後無權讀取個人清單，完成視窗不推測狀態，重試後顯示核准結果', async () => {
  const { store, display } = setup()
  let sent = false
  let denied = true
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?'))
      return [{ ...missingPunches, attendance_date: correction.attendance_date, status: 'absent' }]
    if (path === '/api/attendance/corrections') {
      sent = true
      return { id: correction.id }
    }
    if (path === personalCorrections && sent) {
      if (denied) throw new ApiError(403, 'Forbidden')
      return [{ ...correction, employee_id: String(admin.id), status: 'approved' }]
    }
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getAllByRole('button', { name: /申請補登.*上班/ })[0])
  const dialog = screen.getByRole('dialog')
  fireEvent.change(dialog.querySelector('input[type="time"]')!, { target: { value: '09:00' } })
  fireEvent.change(dialog.querySelector('input[maxlength="500"]')!, { target: { value: '忘記打卡' } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '送出申請' }))
  })
  expect(screen.getByRole('dialog').textContent).toContain('暫時無法確認')
  expect(screen.getByRole('dialog').textContent).not.toMatch(/待審核|申請將由/)
  denied = false
  await act(async () => store.remote!.retry('personalCorrections'))
  expect(screen.getByRole('dialog').textContent).toContain('已核准')
  expect(screen.getByRole('dialog').textContent).not.toContain('待審核')
})

it('駁回後收到不完整的歷史資料，保留審核時間、審核人和駁回原因', async () => {
  const { store } = setup()
  const reviewed = { ...leave, status: 'rejected', reviewed_at: '2026-11-14T09:00:00Z', approver_id: '1', review_comment: '先補件' }
  let partial = false
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves?status=processed') {
      return [partial ? { ...reviewed, reviewed_at: null, approver_id: null, review_comment: null } : reviewed]
    }
    return []
  })
  await store.refresh()
  partial = true
  await store.refresh()
  expect(store.getState().snapshot.requests[0].decision).toEqual({
    status: 'rejected',
    reviewerId: 1,
    decidedAt: reviewed.reviewed_at,
    reason: '先補件',
  })
})

it('核准假單暫時漏列仍保留出勤，重新出現不重複，撤銷與失去權限立即生效', async () => {
  const { store } = setup()
  const mine = { ...leave, status: 'approved', employee_id: String(admin.id) }
  let rows = [mine]
  request.mockImplementation(async (path) => (path === personalLeaves ? rows : []))
  const read = () => store.remote!.retry('personalLeaves')
  const records = () => attendanceForEmployee(store.getState().snapshot, admin.id).records.count
  await read()
  expect(records()).toBeGreaterThan(0)
  rows = []
  await read()
  expect(records()).toBeGreaterThan(0)
  rows = [mine]
  await read()
  expect(store.getState().snapshot.requests).toHaveLength(1)
  rows = [{ ...mine, status: 'cancelled' }]
  await read()
  expect(records()).toBe(0)
  expect(store.getState().snapshot.requests[0].decision?.status).toBe('withdrawn')
  rows = [{ ...mine, id: '90' }]
  await read()
  request.mockRejectedValue(new ApiError(403, 'Forbidden'))
  await read()
  expect(store.getState().snapshot.requests).toHaveLength(0)
})

it('管理員補登審核清單回傳 403，仍可查看假單與個人資料，重試只讀取失敗的清單', async () => {
  const { store, display } = setup()
  const blocked = new Set([pendingCorrections, '/api/attendance/corrections?status=processed'])
  request.mockImplementation(async (path) => {
    if (blocked.has(path)) throw new ApiError(403, 'Forbidden')
    return responses[path.split('?from=')[0]] ?? []
  })
  await store.refresh()
  const page = render(display(true))
  expect(screen.getByText(/沒有權限讀取待審核補登清單/)).toBeTruthy()
  expect(screen.getByText(/沒有權限讀取補登審核紀錄/)).toBeTruthy()
  expect(screen.getAllByText('測試申請人').length).toBeGreaterThan(0)
  expect(store.getState().snapshot.requests.map((row) => row.id)).toContain('correction-21')
  page.rerender(display(false))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('button', { name: '待審核申請' }).textContent).toContain('2 筆')
  expect(screen.getByRole('button', { name: '請假申請' }).hasAttribute('disabled')).toBe(false)
  expect(screen.getAllByText('09:00').length).toBeGreaterThan(0)

  page.rerender(display(true))
  blocked.delete(pendingCorrections)
  request.mockClear()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '重新讀取待審核補登清單' }))
  })
  expect(request.mock.calls).toEqual([[pendingCorrections]])
  expect(screen.queryByText(/沒有權限讀取待審核補登清單/)).toBeNull()
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(store.getState().snapshot.requests).toHaveLength(4)
})

it('打卡與假別讀取失敗時，仍可開啟請假與補登清單，不顯示錯誤的出勤統計', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?') || path === '/api/leaves/types') throw new Error('offline')
    return responses[path] ?? []
  })
  await store.refresh()
  render(display(false))
  expect(screen.getAllByRole('alert')).toHaveLength(2)
  expect(screen.getByRole('button', { name: '請假申請' }).hasAttribute('disabled')).toBe(true)
  expect(screen.queryByText('0 天')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  expect(screen.getByRole('dialog').textContent).toMatch(/事假/)
  expect(screen.getByRole('dialog').textContent).toMatch(/補登/)
})

it('請假 API 尚未回應時即可讀取補登與出勤，舊回應也不會覆蓋新資料', async () => {
  const { store, display } = setup()
  let finish!: (rows: unknown[]) => void
  const slow = new Promise<unknown[]>((resolve) => {
    finish = resolve
  })
  let first = true
  request.mockImplementation(async (path) => {
    if (path === personalLeaves && first) {
      first = false
      return slow
    }
    return responses[path.split('?from=')[0]] ?? []
  })
  const refresh = store.refresh()
  render(display(false))
  await screen.findByText(/正在讀取我的請假申請/)
  await screen.findAllByText('09:00')
  expect(screen.getByRole('button', { name: '待審核申請' }).textContent).toContain('已載入 1 筆')
  await act(async () => {
    await store.refresh()
    finish([])
    await refresh
  })
  expect(screen.getByRole('button', { name: '待審核申請' }).textContent).toContain('2 筆')
})

it('讀取請假失敗時仍可查看補登，待審核清單不顯示空白結論', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/leaves?') || path === personalLeaves) throw new Error('offline')
    return responses[path.split('?from=')[0]] ?? []
  })
  await store.refresh()
  const page = render(display(true))
  expect(screen.getAllByText(/補登｜上班/).length).toBeGreaterThan(0)
  expect(screen.queryByText(/目前沒有待審核申請/)).toBeNull()
  page.rerender(display(false))
  expect(screen.getAllByText('09:00').length).toBeGreaterThan(0)
  expect(screen.getByRole('button', { name: '待審核申請' }).textContent).toContain('已載入 1 筆')
})

it('補登讀取失敗時仍能核准假單，更新請假待審核與審核紀錄', async () => {
  const { store } = setup()
  let approved = false
  request.mockImplementation(async (path) => {
    if (path.includes('/corrections')) throw new ApiError(403, 'Forbidden')
    if (path === '/api/leaves/11/review') {
      approved = true
      return {}
    }
    if (approved && path === pendingLeaves) return []
    if (approved && path === '/api/leaves?status=processed') return [{ ...leave, status: 'approved', approver_id: '1' }]
    return responses[path] ?? []
  })
  await store.refresh()
  request.mockClear()
  expect(await store.remote!.review('leave-11', { status: 'approved' })).toBe('')
  expect(request.mock.calls.map(([path]) => path).sort()).toEqual(['/api/leaves/11/review', pendingLeaves, '/api/leaves?status=processed'])
  expect(store.getState().snapshot.requests.find((row) => row.id === 'leave-11')?.decision?.status).toBe('approved')
  expect(store.getState().issues?.pendingCorrections).toBe('denied')
})

it('一般員工只讀取個人資料，補登清單失敗仍可送出請假申請', async () => {
  const employee = mockUsers.find((user) => user.role === 'employee')!
  vi.mocked(readApiSession).mockReturnValue({ token: 'test', expiresAt: Date.now() + 60000, user: employee })
  const store = createApiAttendanceStore(employee)
  request.mockImplementation(async (path) => {
    if (path === personalCorrections) throw new Error('offline')
    if (path === '/api/leaves') return { id: '13' }
    return responses[path] ?? []
  })
  await store.refresh()
  expect(request.mock.calls).toHaveLength(4)
  expect(request.mock.calls.some(([path]) => path.includes('?status='))).toBe(false)
  request.mockClear()
  expect(
    await store.remote!.submit({
      type: 'leave',
      leaveType: '事假',
      leaveTypeId: '1',
      start: '2026-11-09T09:00',
      end: '2026-11-09T10:00',
      reason: '測試',
      proof: null,
    }),
  ).toBe('')
  expect(request.mock.calls.map(([path]) => path)).toEqual(['/api/leaves', personalLeaves])
  expect(store.getState().issues?.personalCorrections).toBe('error')
})

const both = { ...correction, requested_clock_out_time: correction.attendance_date + 'T18:00:00+08:00' }
const missingPunches = { employee_id: '1', attendance_date: correction.attendance_date, clock_in_time: null, clock_out_time: null }

function waitForResponse() {
  let finish!: () => void
  const response = new Promise<void>((resolve) => {
    finish = resolve
  })
  return { response, finish }
}

const proofLeave = { ...leave, attachment_count: 1, requires_attachment: true }
const originalFile = { id: '7', file_name: 'before.png' }
const replacement = { id: '8', file_name: 'after.png' }

it('移除附件須再次確認，取消或按 Esc 會回到待審核清單並保留檔案', async () => {
  const { store, display } = setup()
  const remove = vi.spyOn(attachments, 'removeAttachment').mockResolvedValue(undefined)
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [{ ...proofLeave, employee_id: String(admin.id) }]
    if (path.endsWith('/attachments')) return [originalFile]
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  const trigger = await screen.findByRole('button', { name: '移除附件' })
  trigger.focus()
  fireEvent.click(trigger)
  expect(screen.getByRole('dialog', { name: '確定移除附件？' }).textContent).toContain(originalFile.file_name)
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.getByRole('dialog', { name: '待審核申請' })).toBeTruthy()
  expect(document.activeElement).toBe(trigger)
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect(remove).not.toHaveBeenCalled()
  fireEvent.click(trigger)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認移除' }))
  })
  expect(remove).toHaveBeenCalledOnce()
  expect(remove).toHaveBeenCalledWith(leave.id, originalFile.id, admin.id)
  expect(screen.queryByText(originalFile.file_name)).toBeNull()
})

it.each(['approved', 'rejected'] as const)(
  '主管確認 %s 時，新增的附件還未出現在待審清單也要擋下送出，回到詳情查看新檔',
  async (decision) => {
    const { store, display } = setup()
    const approve = decision === 'approved'
    let uploaded = false
    request.mockImplementation(async (path) => {
      if (path === pendingLeaves) return [{ ...leave, requires_attachment: !approve, attachment_count: Number(uploaded) }]
      if (path.endsWith('/attachments')) return uploaded ? [originalFile] : []
      if (path.endsWith('/review')) return { ...leave, status: decision }
      return []
    })
    await store.refresh()
    render(display(true))
    fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
    fireEvent.click(screen.getByRole('button', { name: approve ? '核准' : '駁回' }))
    if (!approve) {
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '尚未提供證明文件' } })
      fireEvent.click(screen.getByRole('button', { name: '確認駁回' }))
    }
    uploaded = true
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: approve ? '確認核准' : '確定駁回' }))
    })
    expect(request.mock.calls.some(([path]) => path.endsWith('/review'))).toBe(false)
    await screen.findByText(originalFile.file_name)
    expect(screen.getByRole('dialog').textContent).toContain('證明文件已變更')
  },
)

it('選填附件由零件變一件時，確認核准立即失效，返回詳情查看後才能再送', async () => {
  const { store, display } = setup()
  let uploaded = false
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [{ ...leave, requires_attachment: false, attachment_count: Number(uploaded) }]
    if (path.endsWith('/attachments')) return uploaded ? [originalFile] : []
    if (path.endsWith('/review')) return { ...leave, status: 'approved', attachment_count: 1 }
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  const approve = () => fireEvent.click(screen.getByRole('button', { name: '核准' }))
  const confirm = () => screen.getByRole('button', { name: '確認核准' })
  approve()
  uploaded = true
  await act(async () => store.refresh())
  expect(confirm().hasAttribute('disabled')).toBe(true)
  fireEvent.click(confirm())
  expect(request.mock.calls.some(([path]) => path.endsWith('/review'))).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  await screen.findByText(originalFile.file_name)
  approve()
  await act(async () => {
    fireEvent.click(confirm())
  })
  expect(request.mock.calls.filter(([path]) => path.endsWith('/review'))).toHaveLength(1)
})

it('申請人補傳期間關閉再開，阻止重複上傳和撤回，同一清單其他假單仍可操作', async () => {
  const { store, display } = setup()
  const delayed = waitForResponse()
  const upload = vi.spyOn(attachments, 'uploadProof').mockReturnValue(delayed.response)
  const reader = await import('./proof')
  const proof = { name: 'work.png', type: 'image/png', data: '' } as const
  vi.spyOn(reader, 'readProof').mockResolvedValue(proof)
  const row = { ...leave, employee_id: String(admin.id), attachment_count: 0, requires_attachment: true }
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [row, { ...row, id: '12' }]
    if (path.endsWith('/attachments')) return [originalFile]
    return []
  })
  await store.refresh()
  render(display(false))
  const open = () => fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  const rowFor = (id: string) => document.querySelector<HTMLButtonElement>('[data-request-id="leave-' + id + '"]')!
  const file = () => rowFor(leave.id).closest('li')!.querySelector<HTMLInputElement>('input[type=file]')!
  open()
  await act(async () => {
    fireEvent.change(file(), { target: { files: [new File(['a'], proof.name, { type: proof.type })] } })
  })
  expect(upload).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: '關閉' }))
  await act(async () => store.refresh())
  open()
  expect(file().disabled).toBe(true)
  expect(rowFor(leave.id).disabled).toBe(true)
  expect(rowFor('12').disabled).toBe(false)
  expect(await store.remote!.attach('leave-11', proof)).toContain('上傳中')
  expect(await store.remote!.withdraw('leave-11')).toContain('上傳中')
  expect(upload).toHaveBeenCalledTimes(1)
  expect(request.mock.calls.some(([path]) => path.endsWith('/cancel'))).toBe(false)
  await act(async () => delayed.finish())
  await screen.findByText(originalFile.file_name)
  expect(rowFor(leave.id).disabled).toBe(false)
})

it('撤回期間不接受補傳，失敗後可以重試，檔案驗證失敗也會解除鎖定', async () => {
  const { store } = setup()
  const delayed = waitForResponse()
  const upload = vi.spyOn(attachments, 'uploadProof').mockResolvedValue(undefined)
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [{ ...leave, employee_id: String(admin.id), attachment_count: 0 }]
    if (path.endsWith('/cancel')) {
      await delayed.response
      throw new ApiError(503, 'Offline')
    }
    return []
  })
  await store.refresh()
  const id = 'leave-11'
  const proof = { name: 'work.png', type: 'image/png', data: '' } as const
  const withdrawal = store.remote!.withdraw(id)
  expect(await store.remote!.attach(id, proof)).toContain('撤回中')
  expect(upload).not.toHaveBeenCalled()
  delayed.finish()
  expect(await withdrawal).not.toBe('')
  expect(await store.remote!.attach(id, new File(['invalid'], 'bad.png'))).not.toBe('')
  upload.mockRejectedValueOnce(new ApiError(503, 'Offline'))
  expect(await store.remote!.attach(id, proof)).not.toBe('')
  expect(store.getState().leaveOperations?.has(id)).toBe(false)
  expect(await store.remote!.attach(id, proof)).toBe('')
  expect(upload).toHaveBeenCalledTimes(2)
})

it('主管失去清單權限後若同筆重新出現，提示仍保留，必須關閉並重新選擇', async () => {
  const { store, display } = setup()
  let denied = false
  request.mockImplementation(async (path) => {
    if (path !== pendingLeaves) return []
    if (denied) throw new ApiError(403, 'Forbidden')
    return [leave]
  })
  await store.refresh()
  render(display(true))
  const details = () => fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  details()
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  denied = true
  await act(async () => store.refresh())
  expect(screen.getByRole('dialog').textContent).toContain('清單已變更')
  denied = false
  await act(async () => store.refresh())
  expect(screen.getByRole('dialog').textContent).toContain('清單已變更')
  expect(screen.queryByRole('button', { name: '核准' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '返回審核清單' }))
  details()
  expect(screen.getByRole('button', { name: '核准' })).toBeTruthy()
})

it.each(['leave', 'correction'] as const)(
  '建單 %s 按後端 HTTP 201 的 message、data 讀取完整單據，個人清單未同步時不必再送件',
  async (kind) => {
    const { store } = setup()
    const isLeave = kind === 'leave'
    const post = isLeave ? '/api/leaves' : '/api/attendance/corrections'
    const meta = {
      employee_id: String(admin.id),
      status: 'pending',
      approver_id: null,
      reviewed_at: null,
      review_comment: null,
      cancelled_at: null,
      reason: '實際原因',
    }
    const data = isLeave
      ? {
          ...leave,
          ...meta,
          leave_type_id: '1',
          hours: 1,
          attachment_count: 0,
          requires_attachment: true,
          revoked_at: null,
          revoked_by: null,
          revoke_reason: null,
        }
      : { ...correction, ...meta, attendance_id: '9', requested_clock_out_time: null }
    const message = isLeave ? 'Leave request submitted successfully' : 'Correction request submitted successfully'
    vi.stubEnv('VITE_API_BASE_URL', 'https://example.invalid')
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ message, data }, { status: 201 }))
    try {
      request.mockImplementation(async (path) => {
        if (path === '/api/leaves/types') return responses[path]
        if (path === post) return apiClient.apiRequest(path, { method: 'POST' })
        return []
      })
      await store.refresh()
      const result = await store.remote!.submit(
        isLeave
          ? {
              type: 'leave',
              leaveType: '事假',
              leaveTypeId: '1',
              start: '2026-11-10T09:00',
              end: '2026-11-10T10:00',
              reason: meta.reason,
              proof: null,
            }
          : { type: 'correction', date: correction.attendance_date, punch: 'clockIn', time: '09:00', reason: meta.reason },
      )
      expect(result).toBe('')
      await store.refresh()
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(store.getState().snapshot.requests).toHaveLength(1)
      expect(store.getState().snapshot.requests[0]).toMatchObject({
        id: kind + '-' + data.id,
        decision: null,
        employeeId: admin.id,
        application: isLeave
          ? { type: 'leave', leaveType: leave.leave_type, start: '2026-11-10T09:00', end: '2026-11-10T10:00' }
          : { type: 'correction', date: correction.attendance_date, punch: 'clockIn', time: '09:00' },
      })
    } finally {
      vi.unstubAllEnvs()
    }
  },
)

it('補班日全日假已核准，行事曆未完成或失敗時只封鎖受影響日期，送件也要檢查', async () => {
  const { store, display } = setup()
  const calendar = waitForResponse()
  const date = '2026-11-07'
  let unavailable = true
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?'))
      return [date, '2026-11-06'].map((day) => ({
        ...missingPunches,
        employee_id: String(admin.id),
        attendance_date: day,
        status: 'absent',
      }))
    if (path.startsWith('/api/holidays?')) {
      await calendar.response
      if (unavailable) throw new Error('offline')
      return [{ special_date: date, is_workday: true }]
    }
    if (path === personalLeaves)
      return [
        {
          ...leave,
          employee_id: String(admin.id),
          status: 'approved',
          start_at: date + 'T09:00:00+08:00',
          end_at: date + 'T18:00:00+08:00',
        },
      ]
    return []
  })
  const loading = store.refresh()
  await waitFor(() => expect(store.getState().snapshot.requests).toHaveLength(1))
  render(display(false))
  const form = { type: 'correction', date, punch: 'clockIn', time: '09:00', reason: '忘記打卡' } as const
  const buttons = (day: string) => screen.queryAllByRole('button', { name: new RegExp('申請補登.*' + day) })
  expect(buttons('11/07')).toHaveLength(0)
  expect(buttons('11/06').length).toBeGreaterThan(0)
  expect(await submitCorrection(store, admin, form)).toContain('行事曆')
  await act(async () => {
    calendar.finish()
    await loading
  })
  expect(store.getState().issues?.holidays).toBe('error')
  expect(await submitCorrection(store, admin, form)).toContain('行事曆')
  unavailable = false
  await act(async () => store.remote!.retry('holidays'))
  expect(buttons('11/07')).toHaveLength(0)
  expect(await submitCorrection(store, admin, form)).toContain('出勤狀態已變更')
  expect(request.mock.calls.some(([path]) => path === '/api/attendance/corrections')).toBe(false)
})

it.each([
  ['同秒駁回，後端省略毫秒', { status: 'rejected', reviewed_at: '2026-11-09T03:02:00Z' }, true],
  ['首次讀到一分鐘前駁回的舊單', { status: 'rejected', reviewed_at: '2026-11-09T03:01:00Z' }, false],
  ['首次讀到兩分鐘前駁回的舊單', { status: 'rejected', reviewed_at: '2026-11-09T03:00:00Z' }, false],
  ['首次讀到一分鐘前撤回的舊單', { status: 'cancelled', cancelled_at: '2026-11-09T03:01:00Z' }, false],
] as const)('待審衝突後%s', async (_, outcome, resolved) => {
  const { store, display } = setup()
  const date = correction.attendance_date
  const post = '/api/attendance/corrections'
  const row = { ...correction, employee_id: String(admin.id), ...outcome }
  let visible = false
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-09T03:02:00.600Z'))
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return [{ ...missingPunches, status: 'absent' }]
    if (path === post) throw new ApiError(409, 'Conflict', 'CORRECTION_PENDING')
    if (path === personalCorrections && visible) return [row]
    return []
  })
  await store.refresh()
  const form = { type: 'correction', date, punch: 'clockIn', time: '09:00', reason: '忘記打卡' } as const
  const pendingMessage = await store.remote!.submit(form)
  render(display(false))
  const buttons = () => screen.queryAllByRole('button', { name: /申請補登.*上班/ })
  expect(buttons()).toHaveLength(0)
  visible = true
  await act(async () => store.refresh())
  if (resolved) {
    expect(buttons().length).toBeGreaterThan(0)
    return
  }
  expect(buttons()).toHaveLength(0)
  await act(async () => store.refresh())
  expect(pendingMessage).toContain('待審核')
  expect(await store.remote!.submit(form)).toBe(pendingMessage)
  expect(request.mock.calls.filter(([path]) => path === post)).toHaveLength(1)
  expect(buttons()).toHaveLength(0)
})

it('審核收到沒有錯誤代碼的 403，停止操作並重讀清單，舊回應不能立刻重新開放核准', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [leave]
    if (path.endsWith('/review')) throw new ApiError(403, 'Forbidden')
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認核准' }))
  })
  expect(screen.queryByRole('button', { name: '確認核准' })).toBeNull()
  expect(screen.queryByRole('button', { name: '查看詳情' })).toBeNull()
  expect(request.mock.calls.filter(([path]) => path === pendingLeaves)).toHaveLength(2)
  expect(request.mock.calls.filter(([path]) => path.endsWith('/review'))).toHaveLength(1)
  await act(async () => store.refresh())
  expect(store.getState().snapshot.requests.find((row) => row.id === 'leave-11')?.decision).toBeNull()
})

it.each([false, true])('附件清單刷新慢於下載連結時，需等清單驗證後才開啟，已換檔 %s', async (changed) => {
  const { store, display } = setup()
  const list = waitForResponse()
  const download = waitForResponse()
  let refreshing = false
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [proofLeave]
    if (path.endsWith('/attachments')) {
      if (refreshing) await list.response
      return [refreshing && changed ? replacement : originalFile]
    }
    return []
  })
  const link = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.spyOn(attachments, 'downloadAttachment').mockImplementation(async () => {
    await download.response
    return 'https://example.invalid/proof'
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(await screen.findByText(originalFile.file_name))
  refreshing = true
  await act(async () => store.refresh())
  await act(async () => download.finish())
  expect(link).not.toHaveBeenCalled()
  await act(async () => list.finish())
  expect(link).toHaveBeenCalledTimes(changed ? 0 : 1)
  expect(screen.getByText(changed ? replacement.file_name : originalFile.file_name)).toBeTruthy()
  expect(screen.getByRole('button', { name: '核准' }).hasAttribute('disabled')).toBe(false)
})

it.each(['新增附件', '同件數換檔', '沒有變更'])('確認核准時待審清單刷新，重新檢查 %s', async (change) => {
  const { store, display } = setup()
  const delayed = waitForResponse()
  let checking = false
  let changed = false
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [{ ...proofLeave, attachment_count: changed && change === '新增附件' ? 2 : 1 }]
    if (path.endsWith('/attachments')) {
      if (checking && !changed) await delayed.response
      else if (changed && change === '新增附件') return [originalFile, replacement]
      else if (changed && change === '同件數換檔') return [replacement]
      return [originalFile]
    }
    if (path.endsWith('/review')) return { ...leave, status: 'approved' }
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  await screen.findByText(originalFile.file_name)
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  checking = true
  fireEvent.click(screen.getByRole('button', { name: '確認核准' }))
  changed = true
  await act(async () => store.refresh())
  if (change === '新增附件') {
    expect(screen.getByRole('dialog').textContent).toContain('請返回申請詳情')
  }
  await act(async () => delayed.finish())
  const sent = request.mock.calls.filter(([path]) => path.endsWith('/review'))
  expect(sent).toHaveLength(change === '沒有變更' ? 1 : 0)
  if (change !== '沒有變更') await screen.findByText(replacement.file_name)
})

it('員工開啟待審核申請時，同件數換檔後更新檔名與下載目標', async () => {
  const { store, display } = setup()
  let file = originalFile
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [{ ...proofLeave, employee_id: String(admin.id) }]
    if (path.endsWith('/attachments')) return [file]
    return []
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const download = vi.spyOn(attachments, 'downloadAttachment').mockResolvedValue('https://example.invalid/proof')
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  await screen.findByText(originalFile.file_name)
  file = replacement
  await act(async () => store.refresh())
  expect(screen.queryByText(originalFile.file_name)).toBeNull()
  await act(async () => {
    fireEvent.click(screen.getByText(replacement.file_name))
  })
  expect(download).toHaveBeenCalledWith(leave.id, replacement.id)
})

it.each([false, true])('下載期間刷新待審清單，只有原附件仍在才開啟下載，已換檔 %s', async (changed) => {
  const { store, display } = setup()
  const delayed = waitForResponse()
  let file = originalFile
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [proofLeave]
    if (path.endsWith('/attachments')) return [file]
    return []
  })
  const link = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.spyOn(attachments, 'downloadAttachment').mockImplementation(async () => {
    await delayed.response
    return 'https://example.invalid/proof'
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(await screen.findByText(originalFile.file_name))
  if (changed) file = replacement
  await act(async () => store.refresh())
  await act(async () => delayed.finish())
  expect(link).toHaveBeenCalledTimes(changed ? 0 : 1)
  expect(screen.getByRole('button', { name: '核准' }).hasAttribute('disabled')).toBe(false)
  expect(screen.getByRole('dialog').textContent).not.toContain('上次下載尚未確認')
})

it('反覆讀到舊駁回單或缺少審核時間的駁回單不能解除待審衝突，該次補登駁回後才重新開放同方向', async () => {
  const { store, display } = setup()
  const row = { ...correction, employee_id: String(admin.id) }
  let rows: Array<typeof row & { reviewed_at?: string }> = []
  const post = '/api/attendance/corrections'
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return [{ ...missingPunches, status: 'absent' }]
    if (path === post) throw new ApiError(409, 'Conflict', 'CORRECTION_PENDING')
    if (path === personalCorrections) return rows
    return []
  })
  await store.refresh()
  const form = { type: 'correction', date: row.attendance_date, punch: 'clockIn', time: '09:00', reason: '忘記打卡' } as const
  await store.remote!.submit(form)
  render(display(false))
  const buttons = () => screen.queryAllByRole('button', { name: /申請補登.*上班/ })
  expect(buttons()).toHaveLength(0)
  // 衝突後才同步的歷史單，即使多次查到相同駁回結果，也不是這次待審的單。
  rows = [{ ...row, id: '19', status: 'rejected', reviewed_at: new Date(Date.now() - 86400000).toISOString() }]
  for (let read = 0; read < 3; read++) {
    await act(async () => store.refresh())
    expect(buttons()).toHaveLength(0)
  }
  expect(await store.remote!.submit(form)).toContain('待審核')
  expect(request.mock.calls.filter(([path]) => path === post)).toHaveLength(1)
  rows = [{ ...row, id: '20', status: 'rejected' }]
  await act(async () => store.refresh())
  await act(async () => store.refresh())
  expect(buttons()).toHaveLength(0)
  rows.push(row)
  await act(async () => store.refresh())
  expect(buttons()).toHaveLength(0)
  // 清單已確認同一張待審單，員工電腦快兩分鐘也能在駁回後重新申請。
  rows = [{ ...row, status: 'rejected', reviewed_at: new Date(Date.now() - 120000).toISOString() }]
  await act(async () => store.refresh())
  expect(buttons().length).toBeGreaterThan(0)
  // 本次補登也可能在清單同步前已駁回，跳過待審狀態直接回傳審核時間。
  await act(async () => {
    await store.remote!.submit(form)
  })
  expect(buttons()).toHaveLength(0)
  // 衝突前就知道的舊單，即使重讀兩次也不能解除新衝突。
  await act(async () => store.refresh())
  expect(buttons()).toHaveLength(0)
  rows = [{ ...row, id: '23', status: 'rejected', reviewed_at: new Date().toISOString() }]
  await act(async () => store.refresh())
  expect(buttons().length).toBeGreaterThan(0)
})

it('出勤 API 較舊時保留已確認的下班時間，完成出勤後不再顯示出勤中', async () => {
  const { store, display } = setup()
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
  const row = { ...missingPunches, employee_id: String(admin.id), attendance_date: date }
  let record: Record<string, unknown> = { ...row, status: 'absent' }
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return [record]
    if (path === '/api/attendance/corrections') throw new ApiError(409, 'Conflict', 'ALREADY_CORRECTED')
    return []
  })
  await store.refresh()
  const started = { ...row, clock_in_time: date + 'T09:00:00+08:00', status: 'in_progress' }
  record = { ...started, status: 'normal', clock_out_time: date + 'T11:00:00+08:00' }
  await store.remote!.submit({ type: 'correction', date, punch: 'clockOut', time: '11:00', reason: '忘記打卡' })
  record = started
  await store.refresh()
  render(display(false))
  const summary = attendanceForEmployee(store.getState().snapshot, admin.id)
  expect(summary.completedDays).toBe(1)
  expect(summary.records.slice(0, 1)[0]).toMatchObject({ clockOut: '11:00', inProgress: false })
  expect(screen.queryAllByText('出勤中')).toHaveLength(0)
})

it('撤回確認期間清單權限失效，恢復後留在清單，重新點選才開啟確認', async () => {
  const { store, display } = setup()
  let denied = false
  request.mockImplementation(async (path) => {
    if (path !== personalLeaves) return []
    if (denied) throw new ApiError(403, 'Forbidden')
    return [{ ...leave, employee_id: String(admin.id) }]
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  const withdraw = () => fireEvent.click(screen.getByRole('button', { name: /撤回請假/ }))
  withdraw()
  denied = true
  await act(async () => store.refresh())
  expect(screen.queryByRole('button', { name: '確認撤回' })).toBeNull()
  denied = false
  await act(async () => store.refresh())
  expect(screen.queryByRole('button', { name: '確認撤回' })).toBeNull()
  withdraw()
  expect(screen.getByRole('button', { name: '確認撤回' })).toBeTruthy()
})

it('同一筆補登的上班、下班時間都顯示在主管審核與個人待審核清單，兩個方向都不能重送', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path === personalCorrections) return [both]
    if (path === pendingCorrections) return [{ ...both, id: '22', employee_id: '2' }]
    if (path.startsWith('/api/attendance/me?')) return [missingPunches]
    return []
  })
  await store.refresh()
  const page = render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  expect(screen.getByRole('dialog').textContent).toMatch(/上班 09:00.*下班 18:00/)
  fireEvent.click(screen.getByRole('button', { name: '關閉' }))
  page.rerender(display(false))
  expect(screen.queryAllByRole('button', { name: /申請補登/ })).toHaveLength(0)
  expect(screen.getAllByText('補登待審核').length).toBeGreaterThanOrEqual(2)
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  expect(screen.getByRole('dialog').textContent).toMatch(/上班 09:00.*下班 18:00/)
})

it('雙向補登核准後補齊兩個時間，保留已有的打卡時間', async () => {
  const { store } = setup()
  request.mockImplementation(async (path) => {
    if (path === personalCorrections) return [{ ...both, status: 'approved' }]
    if (path.startsWith('/api/attendance/me?')) return [missingPunches]
    return []
  })
  await store.refresh()
  const { snapshot } = store.getState()
  const summary = attendanceForEmployee(snapshot, admin.id, '2026-11')
  expect(summary.records.slice(0, 1)[0]).toMatchObject({ clockIn: '09:00', clockOut: '18:00', corrected: true })
  expect(summary.anomalies).toBe(0)
  const existing = { ...snapshot, records: [{ ...snapshot.records[0], clockIn: '08:55' }] }
  expect(attendanceForEmployee(existing, admin.id).records.slice(0, 1)[0]).toMatchObject({ clockIn: '08:55', clockOut: '18:00' })
})

it('個人出勤與異常筆數依同一月份計算，跨月紀錄仍能查看', async () => {
  const { store } = setup()
  request.mockImplementation(async (path) => {
    if (!path.startsWith('/api/attendance/me?')) return []
    return [
      missingPunches,
      { ...missingPunches, attendance_date: '2026-10-30' },
      {
        ...missingPunches,
        attendance_date: '2026-11-09',
        status: 'leave',
        clock_in_time: leave.start_at,
        clock_out_time: leave.end_at,
      },
    ]
  })
  await store.refresh()
  const current = { ...store.getState().snapshot, month: '2026-11' }
  const november = attendanceForEmployee(current, admin.id)
  expect(november.records.count).toBe(3)
  expect(november.completedDays).toBe(1)
  expect(november.anomalies).toBe(1)
  expect(attendanceForEmployee(current, admin.id, '2026-10').anomalies).toBe(1)
})

it('核准後直接顯示結果，審核紀錄較慢回來時對話框不會關閉或自行重開', async () => {
  const { store, display } = setup()
  const approved = { ...leave, status: 'approved', approver_id: '1' }
  let finish!: (items: unknown[]) => void
  const history = new Promise<unknown[]>((resolve) => {
    finish = resolve
  })
  let reviewed = false
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/11/review') {
      reviewed = true
      return approved
    }
    if (path === pendingLeaves && !reviewed) return [leave]
    if (path === '/api/leaves?status=processed' && reviewed) return history
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認核准' }))
  })
  expect(screen.getByRole('dialog').textContent).toContain('已核准')
  expect(store.getState().snapshot.requests).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: '返回審核清單' }))
  await act(async () => {
    finish([approved])
  })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(store.getState().snapshot.requests).toHaveLength(1)
})

it('審核紀錄讀取失敗仍保留這次的駁回結果與原因，不再顯示待審核', async () => {
  const { store } = setup()
  let saved = false
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/11/review') {
      saved = true
      return { ...leave, status: 'rejected', review_comment: '時段有誤', approver_id: '1' }
    }
    if (path === pendingLeaves) return saved ? [] : [leave]
    if (path === '/api/leaves?status=processed') throw new Error('offline')
    return []
  })
  await store.refresh()
  expect(await store.remote!.review('leave-11', { status: 'rejected', reason: '時段有誤' })).toBe('')
  expect(store.getState().snapshot.requests[0]?.decision).toMatchObject({ status: 'rejected', reason: '時段有誤' })
  await waitFor(() => expect(store.getState().issues?.processedLeaves).toBe('stale'))
})

it('送件後個人清單斷線仍保留舊單與新單，重讀成功後不重複，權限失效時清空', async () => {
  const { store, display } = setup()
  const created = { ...leave, id: '13', employee_id: '1' }
  let failure = 0
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves') {
      failure = 500
      return created
    }
    if (path === personalLeaves && failure) throw new ApiError(failure, 'unavailable')
    return responses[path.split('?from=')[0]] ?? []
  })
  await store.refresh()
  const application = {
    type: 'leave',
    leaveType: '事假',
    leaveTypeId: '1',
    start: '2026-11-10T09:00',
    end: '2026-11-10T10:00',
    reason: '',
    proof: null,
  } as const
  expect(await store.remote!.submit(application)).toBe('')
  const personal = () => store.getState().snapshot.requests.filter((r) => r.employeeId === admin.id && r.application.type === 'leave')
  expect(
    personal()
      .map((row) => row.id)
      .sort(),
  ).toEqual(['leave-12', 'leave-13'])
  const page = render(display(false))
  await screen.findByText(/我的請假申請更新失敗/)
  failure = 0
  request.mockImplementation(async (path) => (path === personalLeaves ? [...responses[path], created] : []))
  await act(async () => {
    await store.remote!.retry('personalLeaves')
  })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(personal()).toHaveLength(2)
  page.unmount()
  request.mockRejectedValue(new ApiError(403, 'Forbidden'))
  await store.remote!.retry('personalLeaves')
  expect(personal()).toHaveLength(0)
})

it('送出補登後清單暫時連不上，原有申請與新補登都保留，缺下班打卡不會再出現申請按鈕', async () => {
  const { store, display } = setup()
  let sent = false
  const created = {
    ...correction,
    id: '27',
    attendance_date: '2026-11-09',
    requested_clock_in_time: null,
    requested_clock_out_time: '2026-11-09T18:00:00+08:00',
  }
  request.mockImplementation(async (path) => {
    if (path === '/api/attendance/corrections') {
      sent = true
      return created
    }
    if (sent && path === personalCorrections) throw new Error('offline')
    return responses[path.split('?from=')[0]] ?? []
  })
  await store.refresh()
  render(display(false))
  expect(screen.getAllByRole('button', { name: /申請補登.*下班/ }).length).toBeGreaterThan(0)
  await act(async () => {
    const message = await store.remote!.submit({
      type: 'correction',
      date: created.attendance_date,
      punch: 'clockOut',
      time: '18:00',
      reason: '忘記打卡',
    })
    expect(message).toBe('')
  })
  await screen.findByText(/我的補登申請更新失敗/)
  expect(screen.queryAllByRole('button', { name: /申請補登.*下班/ })).toHaveLength(0)
  expect(screen.getAllByText('補登待審核').length).toBeGreaterThan(0)
  const mine = store.getState().snapshot.requests.filter((row) => row.employeeId === admin.id)
  expect(mine.map((row) => row.id).sort()).toEqual(['correction-21', 'correction-27', 'leave-12'])
})

it('撤回後即使清單短暫回傳舊的待審核資料，也保留已撤回結果', async () => {
  const { store } = setup()
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/12/cancel') return { ...leave, id: '12', status: 'cancelled' }
    return responses[path.split('?from=')[0]] ?? []
  })
  await store.refresh()
  expect(await store.remote!.withdraw('leave-12')).toBe('')
  await waitFor(() => expect(store.getState().snapshot.requests.find((item) => item.id === 'leave-12')?.decision?.status).toBe('withdrawn'))
  const personal = attendanceForEmployee(store.getState().snapshot, admin.id)
  expect(personal.pending.map((row) => row.id)).toEqual(['correction-21'])
  expect(personal.withdrawn).toHaveLength(1)
})

it('首次送出補登後收到較舊空清單，仍然保留伺服器回傳的申請', async () => {
  const { store } = setup()
  request.mockImplementation(async (path) => {
    if (path === '/api/attendance/corrections') return correction
    return []
  })
  await store.refresh()
  await act(async () => {
    expect(
      await store.remote!.submit({
        type: 'correction',
        date: correction.attendance_date,
        punch: 'clockIn',
        time: '09:00',
        reason: '忘記打卡',
      }),
    ).toBe('')
  })
  expect(store.getState().snapshot.requests.map((item) => item.id)).toEqual(['correction-21'])
})

it('審核詳情開啟期間若權限被撤銷，關閉審核操作且不再顯示申請內容', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => (path === pendingLeaves ? [leave] : []))
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  request.mockRejectedValue(new ApiError(403, 'Forbidden'))
  await act(async () => {
    await store.remote!.retry('pendingLeaves')
  })
  expect(screen.getByRole('dialog').textContent).toMatch(/清單已變更/)
  expect(screen.getByRole('dialog').textContent).not.toContain(leave.name)
  expect(screen.queryByRole('button', { name: '核准' })).toBeNull()
})

it('連送兩張假單後，清單多次落後也不會弄丟已建立的單號，伺服器審核結果仍優先', async () => {
  const { store } = setup()
  const mine = (id: string) => ({ ...leave, id, employee_id: String(admin.id) })
  let lastId = 30
  let rows: unknown[] = []
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves') return mine(String(++lastId))
    if (path === personalLeaves) return rows
    return path === '/api/leaves/types' ? responses[path] : []
  })
  await store.refresh()
  for (const date of ['2026-11-10', '2026-11-11']) {
    const result = await store.remote!.submit({
      type: 'leave',
      leaveType: '事假',
      leaveTypeId: '1',
      start: date + 'T09:00',
      end: date + 'T10:00',
      reason: '',
      proof: null,
    })
    expect(result).toBe('')
  }
  await store.refresh()
  const mineIds = () =>
    store
      .getState()
      .snapshot.requests.map(({ id }) => id)
      .sort()
  expect(mineIds()).toEqual(['leave-31', 'leave-32'])
  rows = [{ ...mine('31'), status: 'approved' }]
  await store.refresh()
  expect(mineIds()).toEqual(['leave-31', 'leave-32'])
  expect(store.getState().snapshot.requests.find((row) => row.id === 'leave-31')?.decision?.status).toBe('approved')
  const approved = rows
  rows = [...approved, mine('32')]
  await store.refresh()
  rows = approved
  await store.refresh()
  expect(mineIds()).toEqual(['leave-31', 'leave-32'])
})

it('切回視窗後，舊清單不能再為已送出的補登顯示送件按鈕', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path === '/api/attendance/corrections')
      return {
        ...correction,
        attendance_date: '2026-11-09',
        requested_clock_in_time: null,
        requested_clock_out_time: '2026-11-09T18:00:00+08:00',
      }
    return path.startsWith('/api/attendance/me?') ? responses['/api/attendance/me'] : []
  })
  await store.refresh()
  await store.remote!.submit({ type: 'correction', date: '2026-11-09', punch: 'clockOut', time: '18:00', reason: '忘記打卡' })
  await store.refresh()
  render(display(false))
  expect(screen.getAllByText('補登待審核').length).toBeGreaterThan(0)
  expect(screen.queryAllByRole('button', { name: /申請補登.*下班/ })).toHaveLength(0)
})

it.each([true, false])('核准成功後審核紀錄回傳 403，保留成功提示並隱藏申請內容，原先已拒絕讀取 %s', async (denied) => {
  const { store, display } = setup()
  let done = false
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves && !done) return [leave]
    if (path.endsWith('/review')) {
      done = true
      return { ...leave, status: 'approved' }
    }
    if (path === '/api/leaves?status=processed' && (denied || done)) throw new ApiError(403, 'Forbidden')
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認核准' }))
  })
  expect(store.getState().issues?.processedLeaves).toBe('denied')
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain('已核准')
  expect(dialog.textContent).toContain('已成功送出審核結果')
  expect(dialog.textContent).not.toContain('已無法審核')
  expect(document.body.textContent).not.toContain(leave.name)
})

it('員工開著審核結果，最後一筆駁回紀錄移除後顯示更新提示', async () => {
  const { store, display } = setup()
  let present = true
  request.mockImplementation(async (path) => {
    if (path === personalLeaves && present)
      return [
        {
          ...leave,
          employee_id: String(admin.id),
          status: 'rejected',
          review_comment: '先補件',
          reviewed_at: leave.created_at,
        },
      ]
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '查看審核結果' }))
  present = false
  await act(async () => store.refresh())
  expect(screen.getByRole('dialog').textContent).toContain('先補件')
  await act(async () => store.refresh())
  expect(screen.getByRole('dialog').textContent).toContain('目前沒有可顯示的紀錄')
  expect(screen.getByRole('dialog').textContent).not.toContain('先補件')
})

it('審核歷史權限不足且清單回傳舊資料，已核准的申請不能再次進入待審核', async () => {
  const { store, display } = setup()
  let done = false
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/11/review') {
      done = true
      return { ...leave, status: 'approved', approver_id: '1' }
    }
    if (path === pendingLeaves) return [leave]
    if (done && path === '/api/leaves?status=processed') throw new ApiError(403, 'Forbidden')
    return []
  })
  await store.refresh()
  expect(await store.remote!.review('leave-11', { status: 'approved' })).toBe('')
  await store.refresh()
  render(display(true))
  expect(store.getState().issues?.processedLeaves).toBe('denied')
  expect(screen.queryByText(leave.name)).toBeNull()
  expect(screen.queryByRole('button', { name: '查看詳情' })).toBeNull()
  expect(await store.remote!.review('leave-11', { status: 'approved' })).not.toBe('')
  expect(request.mock.calls.filter(([path]) => path === '/api/leaves/11/review')).toHaveLength(1)
})

it('出勤中、遲到、早退與缺卡依後端狀態顯示；下班前不開放補登或列為缺卡', async () => {
  const { store, display } = setup()
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
  const [lateDate, earlyDate] = ['01', '02', '03'].map((day) => today.slice(0, 8) + day).filter((date) => date !== today)
  const row = {
    employee_id: String(admin.id),
    attendance_date: today,
    clock_in_time: leave.start_at,
    clock_out_time: null,
    status: 'in_progress',
  }
  request.mockImplementation(async (path) => {
    if (!path.startsWith('/api/attendance/me?')) return []
    return [
      row,
      { ...row, attendance_date: lateDate, clock_out_time: leave.end_at, status: 'late' },
      { ...row, attendance_date: earlyDate, clock_out_time: leave.end_at, status: 'early_leave' },
    ]
  })
  await store.refresh()
  render(display(false))
  const summary = attendanceForEmployee(store.getState().snapshot, admin.id)
  expect(summary.anomalies).toBe(2)
  expect(screen.getAllByText('出勤中').length).toBeGreaterThan(0)
  expect(screen.getAllByText('遲到').length).toBeGreaterThan(0)
  expect(screen.getAllByText('早退').length).toBeGreaterThan(0)
  expect(screen.queryByText('正常')).toBeNull()
  expect(screen.queryAllByRole('button', { name: /申請補登/ })).toHaveLength(0)
})

it('附件清單載入中、讀取失敗或件數不符不能核准，重試成功可核准', async () => {
  const { store, display } = setup()
  let tries = 0
  let fail!: () => void
  const first = new Promise<unknown[]>((_, reject) => {
    fail = () => reject(new Error('offline'))
  })
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [{ ...leave, attachment_count: 1, requires_attachment: true }]
    if (path === '/api/leaves/11/attachments') {
      tries++
      if (tries === 1) return first
      if (tries === 2) return []
      return [{ id: '4', file_name: 'proof.png' }]
    }
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  const approval = () => screen.getByRole('button', { name: '核准' }).hasAttribute('disabled')
  expect(approval()).toBe(true)
  await act(async () => fail())
  expect(approval()).toBe(true)
  expect(screen.getByRole('button', { name: '駁回' }).hasAttribute('disabled')).toBe(false)
  const retry = () => fireEvent.click(screen.getByRole('button', { name: '重新讀取證明文件' }))
  await act(async () => {
    retry()
  })
  expect(approval()).toBe(true)
  await act(async () => {
    retry()
  })
  expect(screen.getByText('proof.png')).toBeTruthy()
  expect(approval()).toBe(false)
})

it('補傳附件已成功，更新清單失敗或回傳舊的零件數時不會再提示缺件', async () => {
  const { store, display } = setup()
  const upload = vi.spyOn(attachments, 'uploadProof').mockResolvedValue(undefined)
  let offline = false
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) {
      if (offline) throw new Error('offline')
      return [{ ...leave, id: '12', employee_id: '1', attachment_count: 0, requires_attachment: true }]
    }
    if (path === '/api/leaves/12/attachments') return [{ id: '1', file_name: 'proof.png' }]
    return []
  })
  await store.refresh()
  const proof = { name: 'proof.png', data: '', type: 'image/png' } as const
  offline = true
  expect(await store.remote!.attach('leave-12', proof)).toBe('')
  await waitFor(() => expect(store.getState().issues?.personalLeaves).toBe('stale'))
  offline = false
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  await screen.findByText('proof.png')
  expect(screen.getByRole('dialog').textContent).not.toMatch(/尚缺|補傳證明文件/)
  expect(await store.remote!.attach('leave-12', proof)).not.toBe('')
  expect(upload).toHaveBeenCalledTimes(1)
})

it('下班補登早於打卡或另一張待審核的上班補登時，直接擋下，不呼叫送件 API', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return [...responses['/api/attendance/me'], missingPunches]
    return responses[path] ?? []
  })
  await store.refresh()
  const mockSubmit = vi.spyOn(store.remote!, 'submit').mockResolvedValue('')
  render(display(false))
  fireEvent.click(screen.getAllByRole('button', { name: /申請補登.*下班/ })[0])
  const dialog = screen.getByRole('dialog')
  fireEvent.change(dialog.querySelector('input[type="time"]')!, { target: { value: '08:50' } })
  fireEvent.change(dialog.querySelector('input[maxlength="500"]')!, { target: { value: '忘記打卡' } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '送出申請' }))
  })
  expect(dialog.textContent).toMatch(/下班時間不能早於上班時間/)
  const result = await submitCorrection(store, admin, {
    type: 'correction',
    punch: 'clockOut',
    time: '08:50',
    date: correction.attendance_date,
    reason: '補登',
  })
  expect(result).toMatch(/下班時間不能早於上班時間/)
  expect(mockSubmit).not.toHaveBeenCalled()
})

it('補登審核遇到 409 時優先提示需要先核准上班打卡', async () => {
  const { store } = setup()
  request.mockImplementation(async (path) => {
    if (path === pendingCorrections) return responses[path]
    if (path === '/api/attendance/corrections/22/review') throw new ApiError(409, 'Conflict', 'CLOCK_IN_REQUIRED')
    return []
  })
  await store.refresh()
  expect(await store.remote!.review('correction-22', { status: 'approved' })).toMatch(/先核准.*上班補登/)
  expect(attendanceError(new ApiError(400, 'invalid', 'CORRECTION_INVALID'))).toMatch(/下班時間不能早於上班時間/)
  expect(attendanceError(new ApiError(409, 'pending', 'CORRECTION_PENDING'))).toMatch(/待審核/)
})

it('個人已核准與主管已處理的單據，不會因下次清單落後而再次待審核', async () => {
  const { store, display } = setup()
  const mine = { ...correction, employee_id: String(admin.id) }
  let stale = false
  request.mockImplementation(async (path) => {
    if (path === personalCorrections) return [{ ...mine, status: stale ? 'pending' : 'approved' }]
    if (path === pendingLeaves) return [leave]
    if (path === '/api/leaves?status=processed' && !stale) return [{ ...leave, status: 'approved' }]
    return []
  })
  await store.refresh()
  stale = true
  await store.refresh()
  const { snapshot } = store.getState()
  expect(attendanceForEmployee(snapshot, admin.id).pending).toHaveLength(0)
  expect(snapshot.requests.find((row) => row.id === 'correction-21')?.decision?.status).toBe('approved')
  render(display(true))
  expect(screen.queryByRole('button', { name: '查看詳情' })).toBeNull()
  expect(await store.remote!.review('leave-11', { status: 'approved' })).not.toBe('')
  expect(request.mock.calls.some(([path]) => path.endsWith('/review'))).toBe(false)
})

it('下班補登核准早於出勤同步，能顯示補登時間且停止顯示出勤中', async () => {
  const { store } = setup()
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date())
  let empty = false
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?') && !empty)
      return [
        {
          employee_id: String(admin.id),
          attendance_date: date,
          clock_in_time: date + 'T09:00:00+08:00',
          clock_out_time: null,
          status: 'in_progress',
        },
      ]
    if (path === personalCorrections)
      return [
        {
          ...correction,
          employee_id: String(admin.id),
          attendance_date: date,
          requested_clock_in_time: null,
          requested_clock_out_time: date + 'T11:00:00+08:00',
          status: 'approved',
        },
      ]
    return []
  })
  await store.refresh()
  const summary = () => attendanceForEmployee(store.getState().snapshot, admin.id)
  expect(summary().records.slice(0, 1)[0]).toMatchObject({ clockIn: '09:00', clockOut: '11:00', inProgress: false, corrected: true })
  expect(summary().completedDays).toBe(1)
  empty = true
  await store.refresh()
  expect(summary().records.slice(0, 1)[0]).toMatchObject({ clockIn: null, clockOut: '11:00', corrected: true })
  expect(summary().completedDays).toBe(0)
})

it('假單 API 失敗時仍顯示出勤 API 的整日請假，不計缺卡或提供補登', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) throw new Error('offline')
    if (path.startsWith('/api/attendance/me?')) return [{ ...missingPunches, status: 'leave' }]
    return []
  })
  await store.refresh()
  const summary = attendanceForEmployee(store.getState().snapshot, admin.id, '2026-11')
  expect(summary.records.count).toBe(1)
  expect(summary.anomalies).toBe(0)
  render(display(false))
  expect(screen.getAllByText('請假').length).toBeGreaterThan(0)
  expect(screen.queryByRole('button', { name: /申請補登/ })).toBeNull()
})

it('跨週末假單依行事曆處理放假與補班，重試只讀取行事曆，產假仍計入週末', async () => {
  const { store } = setup()
  let offline = true
  const approved = {
    ...leave,
    status: 'approved',
    employee_id: String(admin.id),
    start_at: '2026-11-13T09:00:00+08:00',
    end_at: '2026-11-16T18:00:00+08:00',
  }
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [approved]
    if (path === '/api/holidays?year=2026') {
      if (offline) throw new Error('offline')
      return [
        { special_date: '2026-11-14', is_workday: true },
        { special_date: '2026-11-16', is_workday: false },
      ]
    }
    return []
  })
  await store.refresh()
  const records = () => attendanceForEmployee(store.getState().snapshot, admin.id).records
  expect(store.getState().issues?.holidays).toBe('error')
  expect(
    records()
      .slice(0, 5)
      .map((row) => row.date),
  ).toEqual(['2026-11-16', '2026-11-13'])
  offline = false
  request.mockClear()
  await store.remote!.retry('holidays')
  expect(request.mock.calls).toEqual([['/api/holidays?year=2026']])
  expect(records().count).toBe(2)
  expect(records().indexOf('2026-11-16')).toBe(-1)
  expect(records().indexOf('2026-11-14')).toBe(0)
  expect(records().slice(1, 1)[0].date).toBe('2026-11-13')
  request.mockImplementation(async (path) => (path === personalLeaves ? [{ ...approved, leave_type: '產假' }] : []))
  await store.refresh()
  expect(records().count).toBe(4)
})

it('個人可確認撤回補登，清單重讀後缺卡可重新送件，撤回時間缺值不顯示送件日', async () => {
  const { store, display } = setup()
  const path = '/api/attendance/corrections/21/cancel'
  let cancelled = false
  request.mockImplementation(async (url) => {
    if (url === path) cancelled = true
    if (url === path || url === personalCorrections) {
      const row = { ...correction, employee_id: String(admin.id), status: cancelled ? 'cancelled' : 'pending' }
      return url === path ? row : [row]
    }
    if (url.startsWith('/api/attendance/me?')) return [missingPunches]
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  fireEvent.click(screen.getByRole('button', { name: /撤回補登/ }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認撤回' }))
  })
  expect(request).toHaveBeenCalledWith(path, { method: 'PUT' })
  expect(screen.getByRole('dialog').textContent).toContain('補登已撤回')
  expect(screen.getByRole('dialog').textContent).toMatch(/撤回時間\s*未提供/)
  fireEvent.click(screen.getByRole('button', { name: '關閉' }))
  expect(screen.getAllByRole('button', { name: /申請補登.*上班/ }).length).toBeGreaterThan(0)
})

it('個人請假與補登撤回紀錄依台灣時間顯示至秒，跨年午夜保留原始時間戳', async () => {
  const { store, display } = setup()
  const mine = { employee_id: String(admin.id), status: 'cancelled' }
  const instant = '2026-12-31T16:05:07.987Z'
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [{ ...leave, ...mine, cancelled_at: instant }]
    if (path === personalCorrections) return [{ ...correction, ...mine, cancelled_at: '2026-11-12T15:09:42+08:00' }]
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '查看撤回紀錄' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain('撤回時間 2027/01/01 00:05:07（台灣時間）')
  expect(dialog.textContent).toContain('撤回時間 2026/11/12 15:09:42（台灣時間）')
  expect(dialog.querySelector('time')?.getAttribute('datetime')).toBe(instant)
})

it('主管查看已撤銷假單時，顯示實際撤銷時間至秒', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) =>
    path === '/api/leaves?status=processed'
      ? [{ ...leave, status: 'cancelled', revoked_at: '2026-11-12T17:02:03Z', reviewed_at: leave.created_at }]
      : [],
  )
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看撤回紀錄' })[0])
  expect(screen.getByRole('dialog').textContent).toContain('撤回時間 2026/11/13 01:02:03（台灣時間）')
})

it('撤回紀錄只使用申請人撤回時間或主管撤銷時間，缺值時保留空值', async () => {
  const { store } = setup()
  const time = '2026-11-13T09:00:00+08:00'
  request.mockImplementation(async (path) =>
    path === personalLeaves
      ? [
          { ...leave, status: 'cancelled', reviewed_at: leave.created_at, revoked_at: time },
          { ...leave, id: '12', status: 'cancelled', cancelled_at: time },
          { ...leave, id: '13', status: 'cancelled', reviewed_at: leave.created_at },
        ]
      : [],
  )
  await store.refresh()
  expect(store.getState().snapshot.requests.map((row) => row.decision?.decidedAt)).toEqual([time, time, null])
})

it('必要附件同件數換檔，詳情刷新後更新，確認核准前再次換檔或讀取失敗均不送出', async () => {
  const { store, display } = setup()
  let file = { id: '31', file_name: 'first.pdf' }
  let offline = false
  let approved = false
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves && !approved) return [{ ...leave, attachment_count: 1, requires_attachment: true }]
    if (path.endsWith('/attachments')) {
      if (offline) throw new Error('offline')
      return [file]
    }
    if (path.endsWith('/review')) {
      approved = true
      return { ...leave, status: 'approved' }
    }
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  await screen.findByText('first.pdf')
  file = { id: '32', file_name: 'second.pdf' }
  await act(async () => store.refresh())
  await screen.findByText('second.pdf')
  expect(screen.queryByText('first.pdf')).toBeNull()
  expect(screen.getByRole('dialog').textContent).toContain('請確認最新附件')
  const approve = () => fireEvent.click(screen.getByRole('button', { name: '核准' }))
  const confirm = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '確認核准' }))
    })
  }
  approve()
  file = { id: '33', file_name: 'second.pdf' }
  await confirm()
  expect(screen.getByRole('dialog').textContent).toContain('證明文件已變更')
  expect(approved).toBe(false)
  await screen.findByText('second.pdf')
  approve()
  offline = true
  await confirm()
  expect(screen.getByRole('dialog').textContent).toContain('無法確認最新證明文件')
  expect(approved).toBe(false)
  offline = false
  await act(async () => {
    fireEvent.click(screen.getByText('重新讀取證明文件'))
  })
  approve()
  await confirm()
  expect(approved).toBe(true)
  expect(request.mock.calls.filter(([path]) => path.endsWith('/review'))).toHaveLength(1)
})

it('必要附件件數從 1 變成 0 再變回 1，須重新取得清單後才能核准', async () => {
  const { store, display } = setup()
  let count = 1
  let resolve!: (value: unknown[]) => void
  const later = new Promise<unknown[]>((done) => {
    resolve = done
  })
  let calls = 0
  request.mockImplementation(async (path) => {
    if (path === pendingLeaves) return [{ ...leave, attachment_count: count, requires_attachment: true }]
    if (path === '/api/leaves/11/attachments') return ++calls === 1 ? [{ id: '1', file_name: 'first.png' }] : later
    return []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  await screen.findByText('first.png')
  const disabled = () => screen.getByRole('button', { name: '核准' }).hasAttribute('disabled')
  expect(disabled()).toBe(false)
  count = 0
  await act(async () => store.refresh())
  expect(disabled()).toBe(true)
  count = 1
  await act(async () => store.refresh())
  expect(disabled()).toBe(true)
  expect(screen.queryByText('first.png')).toBeNull()
  await act(async () => resolve([{ id: '2', file_name: 'second.png' }]))
  expect(screen.getByText('second.png')).toBeTruthy()
  expect(disabled()).toBe(false)
})

it('審核確認期間待審清單失敗，禁止送出，重新讀取成功後才可繼續', async () => {
  const { store, display } = setup()
  let offline = false
  request.mockImplementation(async (path) => {
    if (path !== pendingLeaves) return []
    if (offline) throw new Error('offline')
    return [leave]
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  offline = true
  await act(async () => store.refresh())
  const confirm = () => screen.getByRole('button', { name: '確認核准' })
  expect(confirm().hasAttribute('disabled')).toBe(true)
  const modal = screen.getByRole('dialog')
  expect(modal.textContent).toContain('待審核請假清單')
  fireEvent.click(confirm())
  expect(await store.remote!.review('leave-11', { status: 'rejected', reason: '原因' })).not.toBe('')
  expect(request.mock.calls.some(([path]) => path.endsWith('/review'))).toBe(false)
  offline = false
  await act(async () => {
    fireEvent.click(modal.querySelector('button[aria-label^="重新讀取"]')!)
  })
  expect(confirm().hasAttribute('disabled')).toBe(false)
})

it('主管撤銷後，舊核准回應不能恢復員工的請假時段或改寫主管審核紀錄', async () => {
  const { store } = setup()
  const reviewed = { ...leave, status: 'approved', reviewed_at: leave.created_at }
  let current: typeof reviewed & { revoked_at?: string } = reviewed
  const history = '/api/leaves?status=processed'
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [{ ...current, employee_id: String(admin.id) }]
    if (path === history) return [{ ...current, id: '77' }]
    return []
  })
  await store.refresh()
  const records = () => attendanceForEmployee(store.getState().snapshot, admin.id).records
  expect(records().count).toBe(1)
  const time = '2026-11-13T09:00:00Z'
  current = { ...reviewed, status: 'cancelled', revoked_at: time }
  await store.refresh()
  current = reviewed
  await store.refresh()
  expect(records().count).toBe(0)
  const decisions = store.getState().snapshot.requests.map((row) => row.decision)
  expect(decisions).toHaveLength(2)
  for (const decision of decisions) expect(decision).toEqual({ status: 'withdrawn', decidedAt: time })
})

it('已核准的全日假覆蓋缺勤紀錄，半日假仍保留缺卡及補登入口', async () => {
  const { store, display } = setup()
  let end = '18:00'
  let afternoon = false
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return [{ ...missingPunches, attendance_date: '2026-11-10', status: 'absent' }]
    if (path === personalLeaves) {
      const first = { ...leave, employee_id: String(admin.id), status: 'approved', end_at: '2026-11-10T' + end + ':00+08:00' }
      const second = { ...first, id: '33', start_at: '2026-11-10T13:00:00+08:00', end_at: '2026-11-10T18:00:00+08:00' }
      return afternoon ? [second, first] : [first]
    }
    return []
  })
  await store.refresh()
  const summary = () => attendanceForEmployee(store.getState().snapshot, admin.id, '2026-11')
  const buttons = () => screen.queryAllByRole('button', { name: /申請補登/ })
  render(display(false))
  expect(summary().anomalies).toBe(0)
  expect(summary().completedDays).toBe(0)
  expect(buttons()).toHaveLength(0)
  expect(screen.getAllByText('請假').length).toBeGreaterThan(0)
  end = '12:00'
  await act(async () => store.refresh())
  expect(summary().anomalies).toBe(1)
  expect(buttons().length).toBeGreaterThan(0)
  afternoon = true
  await act(async () => store.refresh())
  expect(summary().anomalies).toBe(0)
  expect(buttons()).toHaveLength(0)
})

it('補傳成功後核准狀態先到，保留核准結果和附件，等件數同步', async () => {
  const { store, display } = setup()
  vi.spyOn(attachments, 'uploadProof').mockResolvedValue(undefined)
  let approved = false
  request.mockImplementation(async (path) => {
    if (path === personalLeaves)
      return [
        {
          ...leave,
          employee_id: String(admin.id),
          status: approved ? 'approved' : 'pending',
          attachment_count: 0,
          requires_attachment: true,
        },
      ]
    if (path === '/api/leaves/11/attachments') return [{ id: '1', file_name: 'saved.png' }]
    return []
  })
  await store.refresh()
  expect(await store.remote!.attach('leave-11', { name: 'saved.png', data: '', type: 'image/png' })).toBe('')
  approved = true
  await store.refresh()
  await store.refresh()
  expect(store.getState().snapshot.requests[0].decision?.status).toBe('approved')
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '查看審核結果' }))
  expect(await screen.findByText('saved.png')).toBeTruthy()
  expect(screen.getByRole('dialog').textContent).not.toMatch(/尚缺|補傳證明文件/)
})

it('撤回成功時收到的時間不會被清單內缺少時間的撤回紀錄覆蓋', async () => {
  const { store } = setup()
  const cancelledAt = '2026-11-13T09:00:00Z'
  let cancelled = false
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/11/cancel') {
      cancelled = true
      return { ...leave, status: 'cancelled', cancelled_at: cancelledAt }
    }
    if (path === personalLeaves) return [{ ...leave, employee_id: String(admin.id), status: cancelled ? 'cancelled' : 'pending' }]
    return []
  })
  await store.refresh()
  expect(await store.remote!.withdraw('leave-11')).toBe('')
  await store.refresh()
  expect(store.getState().snapshot.requests[0].decision).toEqual({ status: 'withdrawn', decidedAt: cancelledAt })
})

it('審核送出後失去清單權限，晚到的成功回應不能重新顯示申請人或寫回審核紀錄', async () => {
  const { store, display } = setup()
  let finish!: (value: unknown) => void
  const review = new Promise((resolve) => {
    finish = resolve
  })
  let denied = false
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/11/review') return review
    if (denied && (path === pendingLeaves || path === '/api/leaves?status=processed')) throw new ApiError(403, 'Forbidden')
    return path === pendingLeaves ? [leave] : []
  })
  await store.refresh()
  render(display(true))
  fireEvent.click(screen.getAllByRole('button', { name: '查看詳情' })[0])
  fireEvent.click(screen.getByRole('button', { name: '核准' }))
  fireEvent.click(screen.getByRole('button', { name: '確認核准' }))
  await waitFor(() => expect(request.mock.calls.some(([path]) => path.endsWith('/review'))).toBe(true))
  denied = true
  await act(async () => store.refresh())
  const hidden = () => {
    expect(store.getState().snapshot.requests).toHaveLength(0)
    expect(screen.getByRole('dialog').textContent).toContain('清單已變更')
    expect(document.body.textContent).not.toContain(leave.name)
  }
  hidden()
  const calls = request.mock.calls.length
  await act(async () => finish({ ...leave, status: 'approved' }))
  hidden()
  expect(request.mock.calls.length).toBe(calls)
})

it.each(['approved', 'cancelled'])('補傳附件較慢時不能覆蓋已同步的假單狀態 %s', async (status) => {
  const { store } = setup()
  let finish!: () => void
  const upload = new Promise<void>((resolve) => {
    finish = resolve
  })
  vi.spyOn(attachments, 'uploadProof').mockReturnValue(upload)
  let settled = false
  let delayed = false
  let release!: () => void
  const list = new Promise<void>((resolve) => {
    release = resolve
  })
  request.mockImplementation(async (path) => {
    if (path !== personalLeaves) return []
    if (delayed) {
      await list
      return []
    }
    return [{ ...leave, employee_id: String(admin.id), attachment_count: 0, status: settled ? status : 'pending' }]
  })
  await store.refresh()
  const saving = store.remote!.attach('leave-11', { name: 'proof.png', data: '', type: 'image/png' })
  settled = true
  await store.refresh()
  const item = () => store.getState().snapshot.requests[0]
  const expected = status === 'approved' ? 'approved' : 'withdrawn'
  expect(item().decision?.status).toBe(expected)
  delayed = true
  finish()
  expect(await saving).toBe('')
  expect(item().decision?.status).toBe(expected)
  expect(item().remote?.attachmentCount).toBe(1)
  release()
  await store.refresh()
  expect(item().decision?.status).toBe(expected)
})

it('申請補登視窗開著時全日假核准，送件前會再檢查假單', async () => {
  const { store, display } = setup()
  let approved = false
  const date = '2026-11-10'
  request.mockImplementation(async (path) => {
    if (path.startsWith('/api/attendance/me?')) return [{ ...missingPunches, attendance_date: date, status: 'absent' }]
    if (path === personalLeaves && approved) {
      return [{ ...leave, employee_id: String(admin.id), status: 'approved', end_at: date + 'T18:00:00+08:00' }]
    }
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getAllByRole('button', { name: /申請補登.*上班/ })[0])
  const dialog = screen.getByRole('dialog')
  fireEvent.change(dialog.querySelector('input[type="time"]')!, { target: { value: '09:00' } })
  fireEvent.change(dialog.querySelector('input[maxlength="500"]')!, { target: { value: '忘記打卡' } })
  approved = true
  await act(async () => store.refresh())
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '送出申請' }))
  })
  expect(dialog.textContent).toContain('出勤狀態已變更')
  expect(request.mock.calls.some(([path]) => path === '/api/attendance/corrections')).toBe(false)
})

it('台北時間跨月時自動更新出勤，關閉頁面後停止排程', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-11-30T23:59:59+08:00'))
    vi.spyOn(apiClient, 'isApiEnabled').mockReturnValue(true)
    const day = '2026-11-30'
    request.mockImplementation(async (path) =>
      path.startsWith('/api/attendance/me?')
        ? [
            {
              employee_id: String(admin.id),
              attendance_date: day,
              clock_in_time: day + 'T09:00:00+08:00',
              clock_out_time: null,
              status: 'in_progress',
            },
          ]
        : [],
    )
    function Summary() {
      const { snapshot } = useAttendance()
      return (
        <div>
          {snapshot.month} {snapshot.records[0]?.inProgress ? '出勤中' : '已跨日'}
        </div>
      )
    }
    const page = render(
      <CurrentUserContext.Provider value={{ currentUser: admin, setCurrentUserId: vi.fn() }}>
        <AttendanceProvider>
          <Summary />
        </AttendanceProvider>
      </CurrentUserContext.Provider>,
    )
    await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(page.container.textContent).toBe('2026-11 出勤中')
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(page.container.textContent).toBe('2026-12 已跨日')
    expect(request.mock.calls.filter(([path]) => path.includes('to=2026-12-01'))).toHaveLength(1)
    page.unmount()
    request.mockClear()
    await vi.advanceTimersByTimeAsync(86400000)
    expect(request).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it('撤回紀錄顯示清單更新異常及部分筆數，重試成功後再顯示總數', async () => {
  const { store, display } = setup()
  let offline = false
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [{ ...leave, status: 'cancelled', employee_id: String(admin.id) }]
    if (path === personalCorrections) {
      if (offline) throw new Error('offline')
      return [{ ...correction, status: 'cancelled', employee_id: String(admin.id) }]
    }
    return []
  })
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '查看撤回紀錄' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain('共 2 筆')
  offline = true
  await act(async () => store.refresh())
  expect(dialog.textContent).toContain('已載入 2 筆')
  expect(dialog.textContent).toMatch(/我的補登申請更新失敗/)
  offline = false
  request.mockClear()
  await act(async () => {
    fireEvent.click(dialog.querySelector('button[aria-label^="重新讀取"]')!)
  })
  expect(request.mock.calls).toEqual([[personalCorrections]])
  expect(dialog.textContent).toContain('共 2 筆')
  expect(dialog.textContent).not.toContain('更新失敗')
})

it('同帳號降權或調部門會清空原本審核清單，恢復審核角色後重新讀取', async () => {
  vi.spyOn(apiClient, 'isApiEnabled').mockReturnValue(true)
  request.mockImplementation(async (path) => (path === pendingLeaves ? [leave] : []))
  function Summary() {
    const { snapshot } = useAttendance()
    return <div>{snapshot.requests.filter((row) => row.remote?.reviewer).length}</div>
  }
  function session(user: typeof admin) {
    vi.mocked(readApiSession).mockReturnValue({ token: 'test', expiresAt: Date.now() + 60000, user })
    return (
      <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: vi.fn() }}>
        <AttendanceProvider>
          <Summary />
        </AttendanceProvider>
      </CurrentUserContext.Provider>
    )
  }
  const page = render(session(admin))
  await waitFor(() => expect(page.container.textContent).toBe('1'))
  request.mockClear()
  await act(async () => page.rerender(session({ ...admin, role: 'employee' })))
  expect(page.container.textContent).toBe('0')
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
  })
  expect(request.mock.calls.some(([path]) => path.includes('?status='))).toBe(false)
  await act(async () => page.rerender(session({ ...admin, role: 'manager', department: 'hr' })))
  expect(page.container.textContent).toBe('1')
  request.mockClear()
  await act(async () => page.rerender(session({ ...admin, role: 'manager', department: 'sales' })))
  expect(page.container.textContent).toBe('0')
  expect(request.mock.calls.some(([path]) => path.includes('?status='))).toBe(false)
})

it.each(['leave', 'correction'])('撤回 %s 收到 NOT_PENDING 後，空清單、待審舊資料都不再開放撤回，仍可讀取實際結果', async (kind) => {
  const { store, display } = setup()
  const isLeave = kind === 'leave'
  const source = isLeave ? personalLeaves : personalCorrections
  const url = isLeave ? '/api/leaves' : '/api/attendance/corrections'
  const id = kind + '-11'
  const mine = { ...(isLeave ? leave : correction), id: '11', employee_id: String(admin.id) }
  let status = 'empty'
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/types') return responses[path]
    if (path === url) return mine
    if (path === url + '/11/cancel') throw new ApiError(409, 'Conflict', 'NOT_PENDING')
    if (path === source && status !== 'empty') return [{ ...mine, status }]
    return []
  })
  await store.refresh()
  const application = isLeave
    ? ({
        type: 'leave',
        leaveType: '事假',
        leaveTypeId: '1',
        start: '2026-11-10T09:00',
        end: '2026-11-10T10:00',
        reason: '',
        proof: null,
      } as const)
    : ({ type: 'correction', date: correction.attendance_date, punch: 'clockIn', time: '09:00', reason: '忘記打卡' } as const)
  expect(await store.remote!.submit(application)).toBe('')
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '待審核申請' }))
  fireEvent.click(screen.getByRole('button', { name: /撤回(請假|補登)/ }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確認撤回' }))
  })
  expect(screen.getByRole('dialog').textContent).toContain('已不在待審核清單')
  expect(screen.queryByRole('button', { name: /撤回(請假|補登)/ })).toBeNull()
  status = 'pending'
  await act(async () => store.refresh())
  expect(store.getState().snapshot.requests).toHaveLength(0)
  await act(async () => {
    expect(await store.remote!.withdraw(id)).not.toBe('')
  })
  expect(request.mock.calls.filter(([path]) => path.endsWith('/cancel'))).toHaveLength(1)
  status = 'approved'
  await act(async () => store.refresh())
  expect(store.getState().snapshot.requests[0].decision?.status).toBe('approved')
})

it('上傳與核准均已同步後，舊的附件件數仍不得讓審核結果顯示缺件', async () => {
  const { store, display } = setup()
  vi.spyOn(attachments, 'uploadProof').mockResolvedValue(undefined)
  let approved = false
  let count = 0
  request.mockImplementation(async (path) => {
    if (path === personalLeaves)
      return [
        {
          ...leave,
          employee_id: String(admin.id),
          status: approved ? 'approved' : 'pending',
          attachment_count: count,
          requires_attachment: true,
        },
      ]
    if (path === '/api/leaves/11/attachments') return [{ id: '4', file_name: 'confirmed.pdf' }]
    return []
  })
  await store.refresh()
  await store.remote!.attach('leave-11', { name: 'confirmed.pdf', data: '', type: 'application/pdf' })
  approved = true
  count = 1
  await store.refresh()
  render(display(false))
  fireEvent.click(screen.getByRole('button', { name: '查看審核結果' }))
  await screen.findByText('confirmed.pdf')
  count = 0
  await act(async () => store.refresh())
  expect(screen.getByText('confirmed.pdf')).toBeTruthy()
  expect(screen.getByRole('dialog').textContent).not.toMatch(/尚缺|補傳證明文件/)
})

it('首頁已完成上下班打卡，部分時段請假仍顯示出勤和假別時段', async () => {
  const { store } = setup()
  request.mockImplementation(async (path) => {
    if (path === personalLeaves) return [{ ...leave, employee_id: String(admin.id), status: 'approved' }]
    if (path.startsWith('/api/attendance/me?'))
      return [
        {
          employee_id: String(admin.id),
          attendance_date: '2026-11-10',
          clock_in_time: leave.end_at,
          clock_out_time: '2026-11-10T18:00:00+08:00',
          status: 'normal',
        },
      ]
    return []
  })
  await store.refresh()
  const today = attendanceForEmployee(store.getState().snapshot, admin.id).records.slice(0, 1)[0]
  render(
    <MemoryRouter>
      <AttendanceCard today={today} />
    </MemoryRouter>,
  )
  expect(screen.getByText('正常出勤')).toBeTruthy()
  expect(screen.getByText(/事假 09:00–10:00/)).toBeTruthy()
})

function fillPersonalLeave() {
  fireEvent.click(screen.getByRole('button', { name: '請假申請' }))
  function selectType() {
    fireEvent.click(screen.getByLabelText('假別'))
    fireEvent.click(screen.getByRole('option', { name: leave.leave_type }))
  }
  selectType()
  function setValue(field: string, value: string) {
    fireEvent.change(document.querySelector('[name="' + field + '"]')!, { target: { value } })
  }
  setValue('start', '2026-11-10')
  setValue('end', '2026-11-10')
  setValue('start-hour', '09')
  setValue('end-hour', '10')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '保留草稿' } })
  return { selectType, submit: () => fireEvent.submit(document.querySelector('form')!) }
}

it.each([
  ['回應逾時', 0],
  ['閘道逾時', 504],
] as const)('假單已建立但%s，重讀個人假單並停止重送', async (_, status) => {
  const { store, display } = setup()
  let created = false
  const upload = vi.spyOn(attachments, 'uploadProof')
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves') {
      created = true
      throw new ApiError(status, '伺服器沒有回應')
    }
    if (path === personalLeaves && created) return [{ ...leave, id: '650', employee_id: String(admin.id), reason: '保留草稿' }]
    if (path === '/api/leaves/types') return [{ id: '1', name: leave.leave_type, code: 'PERSONAL', requires_attachment: false }]
    return []
  })
  await store.refresh()
  render(display(false))
  const { submit } = fillPersonalLeave()
  const reader = await import('./proof')
  vi.spyOn(reader, 'readProof').mockResolvedValue({ name: 'proof.png', type: 'image/png', data: '' })
  await act(async () => {
    const file = new File(['x'], 'proof.png', { type: 'image/png' })
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } })
  })
  submit()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '確定送出' })))
  expect(screen.queryByRole('button', { name: '確定送出' })).toBeNull()
  expect(screen.getByRole('dialog').textContent).toContain('送件結果待確認')
  expect(screen.getByRole('dialog').textContent).toContain('附件尚未上傳')
  expect(upload).not.toHaveBeenCalled()
  expect(store.getState().snapshot.requests.some((item) => item.id === 'leave-650')).toBe(true)
  expect(request.mock.calls.filter(([path]) => path === '/api/leaves')).toHaveLength(1)
})

it('假單回應遺失且清單暫時離線，重試只查詢清單，不再建單', async () => {
  const { store, display } = setup()
  let offline = false
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves') {
      offline = true
      return undefined
    }
    if (path === personalLeaves && offline) throw new ApiError(0, '離線')
    if (path === '/api/leaves/types') return responses[path]
    return []
  })
  await store.refresh()
  render(display(false))
  fillPersonalLeave().submit()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '確定送出' })))
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain('送件結果待確認')
  offline = false
  await act(async () => fireEvent.click(dialog.querySelector('button[aria-label^="重新讀取"]')!))
  expect(dialog.querySelector('button[aria-label^="重新讀取"]')).toBeNull()
  expect(screen.queryByRole('button', { name: '確定送出' })).toBeNull()
  expect(request.mock.calls.filter(([path]) => path === '/api/leaves')).toHaveLength(1)
})

it('後端明確拒絕請假時，仍能返回原草稿修改', async () => {
  const { store, display } = setup()
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves') throw new ApiError(400, '請調整請假時間')
    return responses[path] ?? []
  })
  await store.refresh()
  render(display(false))
  fillPersonalLeave().submit()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '確定送出' })))
  expect(screen.getByRole('dialog').textContent).toContain('請調整請假時間')
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('保留草稿')
})

it('確認送出前同名假別改成新單號時，保留草稿並要求重新選擇，不擅自替換 ID', async () => {
  const { store, display } = setup()
  let typeId = '1'
  request.mockImplementation(async (path) => {
    if (path === '/api/leaves/types') return [{ id: typeId, name: leave.leave_type, code: 'PERSONAL', requires_attachment: false }]
    if (path === '/api/leaves') return { id: '88' }
    return []
  })
  await store.refresh()
  render(display(false))
  const { selectType, submit } = fillPersonalLeave()
  submit()
  expect(screen.getByRole('button', { name: '確定送出' })).toBeTruthy()
  typeId = '99'
  await act(async () => store.refresh())
  expect(screen.queryByRole('button', { name: '確定送出' })).toBeNull()
  expect(screen.getByRole('dialog').textContent).toContain('請重新選擇假別')
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('保留草稿')
  const invalid = await store.remote!.submit({
    type: 'leave',
    leaveType: '事假',
    leaveTypeId: '1',
    start: '2026-11-10T09:00',
    end: '2026-11-10T10:00',
    reason: '',
    proof: null,
  })
  expect(invalid).not.toBe('')
  expect(request.mock.calls.some(([path]) => path === '/api/leaves')).toBe(false)
  selectType()
  submit()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '確定送出' }))
  })
  expect(request).toHaveBeenCalledWith(
    '/api/leaves',
    expect.objectContaining({
      body: expect.objectContaining({ leave_type_id: 99, reason: '保留草稿', start_at: '2026-11-10T09:00', end_at: '2026-11-10T10:00' }),
    }),
  )
})

it('申請建立一次，多檔上傳中斷保留成功件數及失敗檔名', async () => {
  const { store } = setup()
  request.mockImplementation(async (path) => (path === '/api/leaves' ? { id: '55' } : (responses[path] ?? [])))
  const upload = vi
    .spyOn(attachments, 'uploadProof')
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new ApiError(413, 'File too large', 'FILE_TOO_LARGE'))
  await store.refresh()
  const application = {
    type: 'leave',
    leaveType: '事假',
    leaveTypeId: '1',
    start: '2026-11-10T09:00',
    end: '2026-11-10T10:00',
    reason: '',
    proof: null,
  } as const
  const files = ['a.png', 'b.png', 'c.png'].map((name) => ({ name, type: 'image/png' as const, data: '' }))
  const message = await store.remote!.submit(application, undefined, files)
  expect(message).toContain('b.png')
  expect(message).toContain('5 MB')
  expect(upload).toHaveBeenCalledTimes(2)
  expect(store.getState().snapshot.requests.find((row) => row.id === 'leave-55')?.remote?.attachmentCount).toBe(1)
  expect(await store.remote!.submit(application, undefined, [...files, ...files])).toContain('5')
  expect(request.mock.calls.filter(([path]) => path === '/api/leaves')).toHaveLength(1)
})

it('待審本人假單可新增和移除附件，舊件數無法重複操作', async () => {
  const { store } = setup()
  let count = 1
  request.mockImplementation(async (path) =>
    path === personalLeaves ? [{ ...leave, employee_id: String(admin.id), attachment_count: count }] : [],
  )
  const upload = vi.spyOn(attachments, 'uploadProof').mockImplementation(async () => {
    count++
  })
  const remove = vi.spyOn(attachments, 'removeAttachment').mockImplementation(async () => {
    count--
  })
  await store.refresh()
  const proof = { name: 'second.png', type: 'image/png', data: '' } as const
  const api = store.remote!
  expect(await api.attach('leave-11', proof, 1)).toBe('')
  expect(await api.attach('leave-11', proof, 1)).not.toBe('')
  expect(upload).toHaveBeenCalledTimes(1)
  expect(await api.removeProof('leave-11', '22', 2)).toBe('')
  expect(await api.removeProof('leave-11', '22', 2)).not.toBe('')
  expect(remove).toHaveBeenCalledOnce()
  await store.refresh()
  expect(store.getState().snapshot.requests[0].remote?.attachmentCount).toBe(1)
})

it('個人假單達上限時提示部分資料，下次完整讀取後解除', async () => {
  const { store } = setup()
  const rows = Array.from({ length: 100 }, (_, index) => ({ ...leave, id: String(index + 1), employee_id: String(admin.id) }))
  request.mockImplementation(async (path) => (path === personalLeaves ? rows : []))
  await store.refresh()
  expect(store.getState().limited?.personalLeaves).toBe(true)
  rows.pop()
  await store.remote!.retry('personalLeaves')
  expect(store.getState().limited?.personalLeaves).toBe(false)
})

it('管理員切換日期後，較晚收到的前一天資料不會覆蓋新的打卡紀錄', async () => {
  const previous = waitForResponse()
  const row = {
    employee_id: '31',
    employee_no: 'E001',
    name: '測試員工',
    department: '人資',
    clock_in_time: '2026-01-02T01:30:00Z',
    clock_out_time: null,
    status: 'normal',
  }
  request.mockImplementation(async (path) => {
    if (path === '/api/attendance?from=2026-01-02&to=2026-01-02') return [row]
    await previous.response
    return [{ ...row, name: '前一天員工' }]
  })
  render(<CompanyRecords />)
  fireEvent.change(screen.getByLabelText('出勤日期'), { target: { value: '2026-01-02' } })
  await screen.findByText('測試員工')
  await act(async () => previous.finish())
  expect(screen.queryByText('前一天員工')).toBeNull()
  expect(screen.getByText('09:30')).toBeTruthy()
})

it.each([
  ['hr', '人資部'],
  ['it', '資訊部'],
  ['研發中心', '研發中心'],
  [null, '—'],
])('全公司打卡紀錄將部門 %s 顯示為 %s', async (department, label) => {
  request.mockResolvedValue([{ employee_id: '31', employee_no: 'E001', name: '測試員工', department, status: 'normal' }])
  render(<CompanyRecords />)
  const row = (await screen.findByText('測試員工')).closest('tr')!
  expect(row.cells[2].textContent).toBe(label)
})

it('API 附件可超過示範模式上限，超出 5 MB 就攔下', async () => {
  const bytes = new Uint8Array(300 * 1024)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  const file = new File([bytes], 'proof.png', { type: 'image/png' })
  vi.stubGlobal('createImageBitmap', async () => ({ close: () => {} }))
  try {
    await expect(readProof(file)).rejects.toThrow('256')
    await expect(readProof(file, API_PROOF_LIMIT)).resolves.toMatchObject({ name: file.name })
    await expect(readProof(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png'), API_PROOF_LIMIT)).rejects.toThrow('5 MB')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('檔案與請假規則錯誤優先顯示中文代碼說明', () => {
  for (const code of [
    'LEAVE_NOT_YET_AVAILABLE',
    'WHOLE_DAYS_REQUIRED',
    'PERIOD_TOO_LONG',
    'SPANS_TWO_YEARS',
    'NO_WORKING_HOURS',
    'WHOLE_HOURS_REQUIRED',
    'INVALID_LEAVE_TYPE',
    'FIXED_QUOTA',
    'FILE_REQUIRED',
    'UNSUPPORTED_FILE_TYPE',
    'FILE_TOO_LARGE',
    'TOO_MANY_ATTACHMENTS',
  ]) {
    expect(attendanceError(new ApiError(400, 'Invalid input', code))).toMatch(/[\u4e00-\u9fff]/)
  }
  expect(attendanceError(new ApiError(409, 'Conflict', 'TOO_MANY_ATTACHMENTS'))).toContain('5')
})
