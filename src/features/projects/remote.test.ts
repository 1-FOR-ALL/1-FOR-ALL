import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api/client'
import * as remote from './remote'
import { createBackend, RAW_DEPARTMENTS, rawProject, type Backend } from './test/fakeBackend'
import type { ProjectFormValues } from './types'

/*
 * 後端 /api/projects 的呼叫：回應怎麼轉成前端的格式、寫入送出什麼、各種失敗怎麼轉成頁面看得懂的結果。
 * 後端由假的 authorizedRequest 扮演。
 */

let backend: Backend
vi.mock('../../auth/authApi', () => ({
  authorizedRequest: (path: string, options?: object) => backend.handle(path, options),
}))

beforeEach(() => {
  backend = createBackend()
  backend.on('GET', '/api/departments', () => RAW_DEPARTMENTS)
  remote.forgetDepartments()
})

const VALUES: ProjectFormValues = {
  name: ' 年終檔期 ',
  department: 'sales',
  description: '',
  startDate: '2026-12-01',
  endDate: '2026-12-31',
}
const OFFLINE = new ApiError(0, '無法連線到伺服器')
const reject = (error: unknown) => () => Promise.reject(error)

describe('讀取與轉換', () => {
  // spectra-scenario: project-api / 轉換一筆專案
  // spectra-scenario: project-api / 轉換一筆專案 / 欄位對應
  it('後端的一筆專案轉成前端的 Project', () => {
    const project = remote.toProject({
      id: '12',
      name: '官網改版',
      description: '',
      department_id: '3',
      department: 'sales',
      start_date: '2026-12-01',
      end_date: '2027-01-31',
      created_by: '8',
      created_by_name: '陳志豪',
      created_at: '2026-12-01T01:00:00.000Z',
      updated_at: '2026-12-02T01:00:00.000Z',
      archived_at: null,
      archived_by: null,
      archived_by_name: null,
      members: [
        { employee_id: '8', name: '陳志豪', department: 'sales', role: 'owner' },
        { employee_id: '9', name: '王小明', department: 'sales', role: 'member' },
      ],
      my_role: 'owner',
      can_manage: true,
    })
    expect(project).toMatchObject({
      id: '12',
      department: 'sales',
      startDate: '2026-12-01',
      endDate: '2027-01-31',
      createdBy: 8,
      createdByName: '陳志豪',
      archivedAt: null,
      archivedBy: null,
      canManage: true,
      myRole: 'owner',
      members: [
        { userId: 8, role: 'owner', name: '陳志豪', department: 'sales' },
        { userId: 9, role: 'member', name: '王小明', department: 'sales' },
      ],
    })
    expect(project?.updatedAt).toBe('2026-12-02T01:00:00.000Z')
  })

  it('已封存的專案保留封存者；管理員成員沒有部門', () => {
    const project = remote.toProject(
      rawProject('7', '舊官網維護', {
        archived_at: '2026-12-10T01:00:00.000Z',
        archived_by: '1',
        archived_by_name: '張雅婷',
        my_role: null,
        people: [
          [8, '陳志豪', 'sales', 'owner'],
          [1, '張雅婷', null, 'member'],
        ],
      }),
    )
    expect(project).toMatchObject({ archivedAt: '2026-12-10T01:00:00.000Z', archivedBy: 1, archivedByName: '張雅婷', myRole: null })
    expect(project?.members[1]).toEqual({ userId: 1, role: 'member', name: '張雅婷', department: null })
  })

  // spectra-scenario: project-api / 部門不認得的專案被略過
  it('部門不認得的專案被略過，其他專案照常回傳', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    backend.on('GET', '/api/projects', () => [rawProject('1', '甲'), rawProject('2', '乙', { department: 'legal' }), rawProject('3', '丙')])
    expect((await remote.fetchProjects()).map((project) => project.id)).toEqual(['1', '3'])
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('清單不是陣列時丟出狀態 0 的錯誤', async () => {
    backend.on('GET', '/api/projects/archived', () => ({ rows: [] }))
    await expect(remote.fetchArchivedProjects()).rejects.toMatchObject({ status: 0, message: '伺服器回應的格式不正確' })
  })

  it('通訊錄：職等是 admin、manager 時照用，其他當一般員工；部門不認得時沒有部門', async () => {
    backend.on('GET', '/api/directory', () => [
      { id: '1', name: '張雅婷', job_grade: 'admin', department: null },
      { id: '8', name: '陳志豪', job_grade: 'manager', department: 'sales' },
      { id: '9', name: '王小明', job_grade: 'staff', department: 'sales' },
      { id: '20', name: '外部顧問', job_grade: 'senior', department: 'legal' },
      { id: 'x', name: '壞資料' },
    ])
    expect(await remote.fetchDirectory()).toEqual([
      { id: 1, name: '張雅婷', role: 'admin', department: null },
      { id: 8, name: '陳志豪', role: 'manager', department: 'sales' },
      { id: 9, name: '王小明', role: 'employee', department: 'sales' },
      { id: 20, name: '外部顧問', role: 'employee', department: null },
    ])
  })
})

describe('寫入送出的內容', () => {
  it('新增專案：名稱去掉前後空白，部門換成後端的數字 id，成員 id 是數字', async () => {
    backend.on('POST', '/api/projects', () => rawProject('30', '年終檔期'))
    const result = await remote.createProject(VALUES, [9, 9, 10])
    expect(result).toMatchObject({ ok: true, value: { id: '30', name: '年終檔期' } })
    expect(backend.sent('POST')[0].body).toEqual({
      name: '年終檔期',
      description: '',
      department_id: 3,
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      member_ids: [9, 10],
    })
  })

  it('部門對照表只讀一次；讀取失敗時不留下失敗的結果，下次再讀', async () => {
    backend.on('GET', '/api/departments', reject(OFFLINE))
    backend.on('POST', '/api/projects', () => rawProject('30', '年終檔期'))
    expect(await remote.createProject(VALUES, [])).toEqual({ ok: false, error: '讀不到部門的對照資料，請稍後再試' })
    expect(backend.sent('POST')).toHaveLength(0)

    backend.on('GET', '/api/departments', () => RAW_DEPARTMENTS)
    expect((await remote.createProject(VALUES, [])).ok).toBe(true)
    expect((await remote.createProject(VALUES, [])).ok).toBe(true)
    expect(backend.sent('GET', '/api/departments')).toHaveLength(2)
  })

  it('對照表裡沒有這個部門時不送出', async () => {
    backend.on('GET', '/api/departments', () => [{ id: '1', name: 'hr' }])
    expect(await remote.createProject(VALUES, [])).toEqual({ ok: false, error: '讀不到部門的對照資料，請稍後再試' })
    expect(backend.sent('POST')).toHaveLength(0)
  })

  it('修改設定：只送 changes 裡有的欄位', async () => {
    backend.on('PATCH', '/api/projects/12', () => rawProject('12', '官網改版', { end_date: '2027-02-28' }))
    const result = await remote.updateProject('12', { endDate: '2027-02-28' })
    expect(result).toMatchObject({ ok: true, value: { endDate: '2027-02-28' } })
    expect(backend.sent('PATCH')[0].body).toEqual({ end_date: '2027-02-28' })
    expect(backend.sent('GET', '/api/departments')).toHaveLength(0)
  })

  it('修改設定：department 換成 department_id', async () => {
    backend.on('PATCH', '/api/projects/12', () => rawProject('12', '新名稱', { department: 'it' }))
    await remote.updateProject('12', { name: ' 新名稱 ', department: 'it', description: ' 說明 ', startDate: '2026-12-05' })
    expect(backend.sent('PATCH')[0].body).toEqual({ name: '新名稱', description: '說明', start_date: '2026-12-05', department_id: 5 })
  })

  it('邀請、移除、封存、復原、永久刪除各自打到對應的路徑', async () => {
    backend.on('POST', '/api/projects/12/members', () => rawProject('12', '官網改版'))
    backend.on('DELETE', '/api/projects/12/members/9', () => undefined)
    backend.on('PUT', '/api/projects/12/archive', () => ({ id: '12' }))
    backend.on('PUT', '/api/projects/12/restore', () => rawProject('12', '官網改版'))
    backend.on('DELETE', '/api/projects/12', () => undefined)

    expect((await remote.addMembers('12', [9, 10, 9])).ok).toBe(true)
    expect(backend.sent('POST')[0].body).toEqual({ member_ids: [9, 10] })
    expect(await remote.removeMember('12', 9)).toEqual({ ok: true, value: { gone: false } })
    expect(await remote.archiveProject('12')).toEqual({ ok: true, value: null })
    expect((await remote.restoreProject('12')).ok).toBe(true)
    expect(await remote.deleteProject('12')).toEqual({ ok: true, value: null })
    expect(backend.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'POST /api/projects/12/members',
      'DELETE /api/projects/12/members/9',
      'PUT /api/projects/12/archive',
      'PUT /api/projects/12/restore',
      'DELETE /api/projects/12',
    ])
  })

  it('移除成員時後端說這個人不是成員：當成已經移除', async () => {
    backend.on('DELETE', '/api/projects/12/members/9', reject(new ApiError(404, 'Member not found')))
    expect(await remote.removeMember('12', 9)).toEqual({ ok: true, value: { gone: true } })
  })

  it('移除成員時專案不存在：仍是找不到專案', async () => {
    backend.on('DELETE', '/api/projects/12/members/9', reject(new ApiError(404, 'Project not found')))
    expect(await remote.removeMember('12', 9)).toEqual({ ok: false, error: '找不到這個專案', reload: true })
  })

  it('回應看不懂時當成無法確認', async () => {
    backend.on('PUT', '/api/projects/12/restore', () => ({ id: '12' }))
    expect(await remote.restoreProject('12')).toMatchObject({ ok: false, uncertain: true, reload: true })
  })
})

describe('失敗的對應', () => {
  // spectra-scenario: project-api / 後端拒絕一次寫入 / 回應與提示
  it.each<[string, ApiError, object]>([
    ['404（專案）', new ApiError(404, 'Project not found'), { error: '找不到這個專案', reload: true }],
    ['403 NOT_OWNER', new ApiError(403, 'Forbidden', 'NOT_OWNER'), { error: '您沒有權限執行這個操作', reload: true }],
    ['403，沒有代碼', new ApiError(403, 'Forbidden'), { error: '您沒有權限執行這個操作', reload: true }],
    ['403 OUT_OF_SCOPE', new ApiError(403, 'Forbidden', 'OUT_OF_SCOPE'), { fields: { department: '只能選擇自己的部門' } }],
    ['409 PROJECT_ARCHIVED', new ApiError(409, 'Archived', 'PROJECT_ARCHIVED'), { error: '這個專案已封存，無法修改', reload: true }],
    ['409 NOT_ARCHIVED', new ApiError(409, 'Not archived', 'NOT_ARCHIVED'), { error: '這個專案已經不在封存狀態', reload: true }],
    ['409 OWNER_NOT_REMOVABLE', new ApiError(409, 'Owner', 'OWNER_NOT_REMOVABLE'), { error: '專案擁有者不能被移除' }],
    ['400 INVALID_PERIOD', new ApiError(400, 'Bad period', 'INVALID_PERIOD'), { fields: { endDate: '結束日不能早於開始日' } }],
    [
      '400，errors 含 name',
      new ApiError(400, 'Validation failed', undefined, [{ field: 'name', message: '名稱不可使用這些字元' }]),
      { fields: { name: '名稱不可使用這些字元' } },
    ],
    [
      '400，errors 只有前端沒有的欄位',
      new ApiError(400, 'Validation failed', undefined, [{ field: 'member_ids', message: 'Expected array' }]),
      { error: '送出的資料不符合後端的規則' },
    ],
    ['422，訊息 Something else', new ApiError(422, 'Something else'), { error: 'Something else' }],
  ])('%s', (_, error, expected) => {
    const result = remote.failureOf(error)
    expect(result).toMatchObject({ ok: false, ...expected })
    expect(result.uncertain).toBeUndefined()
    if (!('reload' in expected)) expect(result.reload).toBeUndefined()
    if (!('fields' in expected)) expect(result.fields).toBeUndefined()
  })

  it('後端的欄位明細對到表單的五個欄位', () => {
    const error = new ApiError(400, 'Validation failed', undefined, [
      { field: 'description', message: '太長' },
      { field: 'start_date', message: '日期不對' },
      { field: 'end_date', message: '日期不對' },
      { field: 'department_id', message: '部門不對' },
    ])
    expect(remote.failureOf(error).fields).toEqual({
      description: '太長',
      startDate: '日期不對',
      endDate: '日期不對',
      department: '部門不對',
    })
  })

  it('INVALID_MEMBER 帶回後端說不存在的員工 id', () => {
    const error = new ApiError(400, 'Invalid members', 'INVALID_MEMBER', [], { employee_ids: ['9', '10'] })
    expect(remote.failureOf(error)).toEqual({ ok: false, error: '有些人已不存在或已停用', invalidMemberIds: [9, 10] })
  })

  it.each([
    ['連線中斷', new ApiError(0, '無法連線到伺服器'), '無法連線到伺服器'],
    ['逾時', new ApiError(0, '伺服器沒有回應，請稍後再試'), '伺服器沒有回應，請稍後再試'],
    ['回應看不懂', new ApiError(0, '伺服器回應的格式不正確'), '伺服器回應的格式不正確'],
    ['後端 500', new ApiError(500, 'Internal Server Error'), '伺服器發生錯誤'],
    ['後端 502', new ApiError(502, 'Bad Gateway'), '伺服器發生錯誤'],
  ])('%s：無法確認是否已經完成，並重新讀取', (_, error, cause) => {
    expect(remote.failureOf(error)).toEqual({
      ok: false,
      error: `${cause}，無法確認是否已經完成，請先查看目前的專案，再決定要不要重試`,
      uncertain: true,
      reload: true,
    })
  })

  // spectra-scenario: project-api / 請求沒有送出
  it.each(['暫時讀不到登入憑證，請稍後再試', '尚未設定後端網址', '讀不到部門的對照資料，請稍後再試'])(
    '請求沒有送出（%s）：只顯示原因，不說無法確認',
    (message) => {
      expect(remote.failureOf(new ApiError(0, message))).toEqual({ ok: false, error: message })
    },
  )

  it('登入失效只提示，不重讀', () => {
    expect(remote.failureOf(new ApiError(401, 'Unauthorized'))).toEqual({ ok: false, error: '登入已失效，請重新登入' })
  })

  it('不是 ApiError 的例外：操作失敗', () => {
    expect(remote.failureOf(new TypeError('boom'))).toEqual({ ok: false, error: '操作失敗，請稍後再試' })
  })

  it('請求被取消：cancelled，不帶任何提示', async () => {
    const controller = new AbortController()
    backend.on('PUT', '/api/projects/12/archive', () => new Promise(() => {}))
    const pending = remote.archiveProject('12', { signal: controller.signal })
    controller.abort()
    expect(await pending).toEqual({ ok: false, error: '', cancelled: true })

    // 送出前就已經取消：不發出請求
    expect(await remote.createProject(VALUES, [], { signal: controller.signal })).toMatchObject({ cancelled: true })
    expect(backend.sent('POST')).toHaveLength(0)
  })
})
