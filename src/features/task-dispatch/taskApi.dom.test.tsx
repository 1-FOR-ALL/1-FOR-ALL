// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { writeApiSession, clearApiSession } from '../../auth/apiSession'
import { CurrentUserContext } from '../../auth/currentUserContext'
import type { User } from '../../types'
import { createApiTaskStore } from './apiStore'
import { downloadTaskProof, taskOptions } from './taskApi'
import { pendingTaskSubmission } from './model'
import { isProof, isSubmissionProof, readProof } from './proof'
import { TaskDispatchPage } from './TaskDispatchPage'
import { indexedTaskStorage } from './indexedTaskStorage'

const manager: User = { id: 751, role: 'manager', department: 'it', name: '技術主管' }
const employee: User = { id: 822, role: 'employee', department: 'it', name: '林小安' }
const title = '跨帳號派發測試'
const base = 'https://example.test'
const sample = {
  id: '116',
  revision: 1,
  title,
  description: '',
  department: 'it',
  kind: 'general',
  project_id: null,
  project_name: null,
  project_archived: false,
  assignee_id: '822',
  assignee_name: employee.name,
  deadline: null,
  status: 'todo',
  can_manage: true,
  return_reason: null,
  submissions: [] as Record<string, unknown>[],
}
const options = {
  employees: [{ id: '822', name: employee.name }],
  projects: [{ id: '36', name: '年度計畫', members: [{ id: '751', name: manager.name }] }],
}
function login(user: User) {
  writeApiSession({ user, token: String(user.id), expiresAt: Date.now() + 60000 })
}
function response(data: unknown, status = 200) {
  return Response.json({ data }, { status })
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', base)
  vi.spyOn(indexedTaskStorage, 'read').mockRejectedValue(new Error('禁止讀取示範任務'))
  vi.spyOn(indexedTaskStorage, 'write').mockRejectedValue(new Error('禁止寫入示範任務'))
})
let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
  await dispose?.()
  dispose = undefined
  expect(indexedTaskStorage.read).not.toHaveBeenCalled()
  expect(indexedTaskStorage.write).not.toHaveBeenCalled()
  clearApiSession()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function mountTasks(errors: unknown[] = [], path = '/tasks', projectId?: string) {
  const router = createMemoryRouter([{ path: '/tasks', element: <TaskDispatchPage projectId={projectId} /> }], { initialEntries: [path] })
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = async (currentUser: User) => {
    login(currentUser)
    await act(async () => {
      root.render(
        <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: vi.fn() }}>
          <RouterProvider router={router} />
        </CurrentUserContext.Provider>,
      )
    })
    if (errors.length) throw errors[0]
  }
  async function click(label: string) {
    const button = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === label || button.getAttribute('aria-label') === label,
    )
    if (!button) throw new Error(label + '：' + document.body.innerText)
    await act(async () => button.click())
    if (errors.length) throw errors[0]
  }
  async function fill(name: string, value: string) {
    const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[name="' + name + '"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
      field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    })
  }

  dispose = async () => {
    await act(async () => root.unmount())
    router.dispose()
    container.remove()
  }
  const navigate = async (url: string | number) => {
    await act(async () => {
      if (typeof url === 'number') await router.navigate(url)
      else await router.navigate(url)
    })
  }
  return { render, click, fill, navigate }
}

it('主管建立與編輯，員工執行、送審，主管退回、再審通過及刪除', async () => {
  const row = structuredClone(sample)
  const calls: string[] = []
  const errors: unknown[] = []
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    const path = url.replace(base + '/api/tasks', '')
    const token = new Headers(init.headers).get('Authorization')
    const managing = token === 'Bearer 751'
    const route = (init.method ?? 'GET') + ' ' + path
    calls.push(route)
    try {
      expect(token).toBe(managing ? 'Bearer 751' : 'Bearer 822')
      if (path.startsWith('/options')) {
        expect(managing).toBe(true)
        return response(options)
      }
      if (route === 'GET ') {
        const exists = calls.includes('POST ') && !calls.includes('DELETE /116?revision=7')
        return response(exists ? [{ ...row, can_manage: managing }] : [])
      }
      const body = init.body instanceof FormData ? Object.fromEntries(init.body.entries()) : JSON.parse(String(init.body ?? '{}'))
      if (route === 'POST ') {
        expect(body).toEqual({ title, description: '', assignee_id: 822, deadline: null, project_id: null })
        return response(row, 201)
      }
      if (route === 'DELETE /116?revision=7') return new Response(null, { status: 204 })
      expect(Number(body.revision)).toBe(row.revision)
      row.revision++
      switch (route) {
        case 'PATCH /116':
          expect(body.status).toBe('todo')
          row.description = body.description
          break
        case 'PUT /116/start':
          expect(managing).toBe(false)
          row.status = 'in_progress'
          break
        case 'POST /116/submissions':
          expect(managing).toBe(false)
          expect(init.body).toBeInstanceOf(FormData)
          expect(body.description).toBe('成果 ' + row.revision)
          row.status = 'pending_review'
          row.return_reason = null
          row.submissions.unshift({
            id: String(row.revision),
            assignee_id: '822',
            assignee_name: employee.name,
            submitted_at: '2026-12-15T07:00:00Z',
            description: body.description,
            review: null,
            attachment: null,
          })
          break
        case 'PUT /116/review':
          expect(managing).toBe(true)
          expect(body.outcome).toBe(row.revision === 5 ? 'returned' : 'approved')
          row.status = body.outcome === 'approved' ? 'completed' : 'returned'
          row.return_reason = body.outcome === 'returned' ? body.opinion : null
          row.submissions[0].review = {
            reviewer_id: '751',
            outcome: body.outcome,
            opinion: body.opinion,
            reviewed_at: '2026-12-16T07:00:00Z',
          }
          break
        default:
          throw new Error(route)
      }
      return response({ ...row, can_manage: managing })
    } catch (e) {
      errors.push(e)
      throw e
    }
  })
  vi.stubGlobal('fetch', fetchMock)
  const { render, click, fill } = mountTasks(errors)
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', '822')
  await click('建立')
  await click('確定建立')
  await click('確定')
  expect(document.body.textContent).toContain(employee.name)
  await click(title)
  await fill('description', '上傳進度')
  await click('儲存')
  await click('確定')
  await render(employee)
  expect(document.body.textContent).not.toContain('新增任務')
  await click(title)
  await click('開始執行')
  await click('提交任務成果')
  await fill('description', '成果 4')
  await click('送出審核')
  await click('確定')
  await render(manager)
  await click(title)
  await click('主管審核')
  await fill('opinion', '請補件')
  await click('退回修改')
  await click('確認退回')
  await click('確定')
  await render(employee)
  await click(title)
  expect(document.body.textContent).toContain('請補件')
  await click('重新提交成果')
  await fill('description', '成果 6')
  await click('送出審核')
  await click('確定')
  await render(manager)
  await click(title)
  await click('主管審核')
  expect(document.body.textContent).toContain('成果 6')
  await click('審核通過')
  await click('確認通過')
  await click('確定')
  expect(document.body.textContent).toContain('已完成')
  await click('刪除「' + title + '」')
  await click('刪除')
  await click('確定')
  expect(calls).toContain('GET /options?task_id=116')
  expect(calls).toContain('DELETE /116?revision=7')
  expect(document.body.textContent).not.toContain(title)
})

it('專案成員清單、附件內容與下載網址都由伺服器提供', async () => {
  login(employee)
  const store = createApiTaskStore(employee, '36')
  const proof = { name: '成果.png', type: 'image/png', data: btoa('attachment') } as const
  const task = { ...sample, kind: 'project', project_id: '36', project_name: '年度計畫', status: 'in_progress', can_manage: false }
  const mock = vi
    .fn()
    .mockResolvedValueOnce(response([task]))
    .mockResolvedValueOnce(
      response(
        {
          ...task,
          status: 'pending_review',
          revision: 2,
          submissions: [
            { id: '92', assignee_id: '822', description: '最新進度', review: null, attachment: { file_name: proof.name } },
            { id: '52', assignee_id: '822', description: '舊進度', review: { outcome: 'returned' }, attachment: null },
          ],
        },
        201,
      ),
    )
    .mockResolvedValueOnce(response({ url: 'https://files.example.test/result', expires_in: 300 }))
    .mockResolvedValueOnce(response(options))
  vi.stubGlobal('fetch', mock)
  await store.reload()
  expect(mock.mock.calls[0][0]).toBe(base + '/api/tasks?project_id=36')
  const result = await store.execute({
    action: 'submit',
    target: { id: sample.id, revision: 1 },
    description: '最新進度',
    attachment: proof,
  })
  expect(result).toEqual({ ok: true, taskId: sample.id })
  const { body, headers } = mock.mock.calls[1][1]
  expect(new Headers(headers).get('Content-Type')).toBeNull()
  expect(new Headers(headers).get('Accept')).toBe('application/json')
  expect(new Headers(headers).get('Authorization')).toBe('Bearer ' + employee.id)
  const file = body.get('file') as File
  expect(file.name).toBe(proof.name)
  expect(await file.text()).toBe('attachment')
  const latest = pendingTaskSubmission(store.getState().snapshot.tasks[0])
  expect(latest?.id).toBe('92')
  const attachment = latest!.attachment!
  if (!('downloadPath' in attachment)) throw new Error('缺少下載路徑')
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await downloadTaskProof(attachment.downloadPath)
  expect(mock.mock.calls[2][0]).toBe(base + '/api/tasks/116/submissions/92/download')
  expect(click).toHaveBeenCalledOnce()
  login(manager)
  expect((await taskOptions(manager.department!)).projects[0].members[0].id).toBe(manager.id)
})

it('版本衝突重新讀取，連線失敗清空清單並提供重試，避免寫回本機', async () => {
  login(employee)
  const mock = vi
    .fn()
    .mockResolvedValueOnce(response([sample]))
    .mockResolvedValueOnce(Response.json({ code: 'STALE_DATA' }, { status: 409 }))
    .mockResolvedValueOnce(response([{ ...sample, revision: 2, status: 'in_progress' }]))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(response([]))
  vi.stubGlobal('fetch', mock)
  const store = createApiTaskStore(employee)
  await store.reload()
  const result = await store.execute({ action: 'start', target: { id: '116', revision: 1 } })
  expect(result).toMatchObject({ ok: false, code: 'stale' })
  expect(store.getState().snapshot.tasks[0].revision).toBe(2)
  await store.reload()
  expect(store.getState()).toMatchObject({ readOnly: true, snapshot: { tasks: [] } })
  expect(store.getState().error).not.toBe('')
  expect(store.getState().lastSnapshot?.tasks[0].revision).toBe(2)
  await store.reload()
  expect(store.getState()).toMatchObject({ readOnly: false, error: '', snapshot: { tasks: [] } })
  expect(store.getState().lastSnapshot).toBeUndefined()
  expect(indexedTaskStorage.write).not.toHaveBeenCalled()
})

function managerPage(path?: string, projectId?: string) {
  const state = {
    row: structuredClone(sample),
    removed: false,
    editDown: false,
    listDown: false,
    optionsDown: false,
    directory: structuredClone(options),
  }
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method && init.method !== 'GET') return response(null, 403)
    if (url.includes('task_id=') && state.editDown) return response(null, 503)
    if (url.includes('/options')) return state.optionsDown && !url.includes('task_id=') ? response(null, 503) : response(state.directory)
    return state.listDown ? response(null, 503) : response(state.removed ? [] : [state.row])
  })
  vi.stubGlobal('fetch', fetchMock)
  return { ...mountTasks([], path, projectId), state, fetchMock }
}

async function focusPage() {
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
  })
}

it('切回頁面遇到斷線，保留新增草稿，恢復連線後才可建立', async () => {
  const { render, click, fill, state } = managerPage()
  await render(manager)
  expect(document.body.textContent).toContain(title)

  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', String(employee.id))

  await fill('description', '未儲存說明')
  state.listDown = true
  await focusPage()
  const draft = () => document.querySelector<HTMLTextAreaElement>('[name=description]')?.value
  const create = () => document.querySelector<HTMLButtonElement>('button[type=submit]')
  expect(draft()).toBe('未儲存說明')
  expect(create()?.disabled).toBe(true)
  state.listDown = false
  await focusPage()
  expect(draft()).toBe('未儲存說明')
  expect(create()?.disabled).toBe(false)
})

it('建立選項讀取失敗，主管仍可查看既有任務並重試載入選項', async () => {
  const { render, click, state } = managerPage()
  state.optionsDown = true
  await render(manager)
  expect(document.body.textContent).toContain(title)
  expect(document.querySelector('[role=alert]')?.textContent).toContain('負責人')
  await click(title)
  expect(document.querySelector('[name=description]')).toBeTruthy()
  expect(document.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(false)
  await click('取消')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  state.optionsDown = false
  await click('重新讀取')
  await click('新增任務')
  expect(document.querySelector('[name=assigneeId]')?.textContent).toContain(employee.name)
})

it('建立成功但回應遺失時只提供清單確認，不能再次派發同一份表單', async () => {
  let posts = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.includes('/options')) return response(options)
    if (init.method === 'POST') {
      posts++
      throw new TypeError('response lost')
    }
    return response(posts ? [sample] : [])
  })
  const { render, click, fill } = mountTasks()
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', String(employee.id))
  await click('建立')
  await click('確定建立')
  expect(posts).toBe(1)
  expect(document.body.textContent).toContain('無法確認')
  expect(document.querySelector('tbody')?.textContent).toContain(title)
  expect(Array.from(document.querySelectorAll('button')).some((b) => b.textContent?.trim() === '確定建立' && !b.disabled)).toBe(false)
  await click('返回任務清單')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(posts).toBe(1)
})

it('待審核的跨部門負責人不會因切換任務類型或專案而被清空', async () => {
  const { render, click, state } = managerPage()
  Object.assign(state.row, {
    kind: 'project',
    project_id: options.projects[0].id,
    project_name: options.projects[0].name,
    assignee_id: String(manager.id),
    assignee_name: manager.name,
    status: 'pending_review',
  })
  await render(manager)
  await click(title)
  const select = (name: string) => document.querySelector<HTMLSelectElement>('[name=' + name + ']')!
  expect(select('assigneeId').disabled).toBe(true)
  expect(select('assigneeId').value).toBe(String(manager.id))
  expect(select('kind').disabled).toBe(true)
  expect(select('projectId').disabled).toBe(true)
  expect(document.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(false)
})

it('重新讀取後失去管理權，無法再合併或儲存，草稿仍可複製', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  await render(manager)
  await click(title)
  await fill('description', '編輯中')
  state.row.can_manage = false
  await focusPage()
  const save = document.querySelector<HTMLButtonElement>('button[type=submit]')!
  expect(save.disabled).toBe(true)
  expect((document.querySelector('[name=description]') as HTMLTextAreaElement).value).toBe('編輯中')
  expect(document.body.textContent).toContain('管理權限')
  expect(Array.from(document.querySelectorAll('[role=dialog] button')).some((button) => button.textContent?.includes('保留草稿'))).toBe(
    false,
  )
  const store = createApiTaskStore(manager)
  await store.reload()
  const denied = await store.execute({ action: 'delete', target: state.row })
  expect(denied).toMatchObject({ ok: false, code: 'permission' })
  expect(fetchMock.mock.calls.every(([, init]) => !init.method || init.method === 'GET')).toBe(true)
})

it('指派選項暫時無法載入，新增表單內能重試並保留原本指派', async () => {
  const { render, click, fill, state } = managerPage()
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', '822')
  state.optionsDown = true
  await focusPage()
  const modal = () => document.querySelector('[role=dialog]')!
  expect(modal().querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true)
  const retry = modal().querySelector<HTMLButtonElement>('[role=alert] + button')!
  state.optionsDown = false
  await act(async () => retry.click())
  expect(modal().querySelector<HTMLSelectElement>('[name=assigneeId]')?.value).toBe(String(employee.id))
  expect(modal().querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(false)
})

it('後端明確回覆欄位有誤時可以返回修正後再建立', async () => {
  let posts = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.includes('/options')) return response(options)
    if (init.method === 'POST') {
      posts++
      return posts === 1 ? response(null, 422) : response(sample, 201)
    }
    return response(posts ? [sample] : [])
  })
  const { render, click, fill } = mountTasks()
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', '822')
  await click('建立')
  await click('確定建立')

  await click('取消')
  await fill('title', '修正後的名稱')
  await click('建立')
  await click('確定建立')
  expect(posts).toBe(2)
  expect(document.body.textContent).toContain('任務已建立')
})
it('審核中仍可換到包含原負責人的專案', async () => {
  const { render, click, fill, state } = managerPage()
  Object.assign(state.row, {
    kind: 'project',
    project_id: options.projects[0].id,
    project_name: options.projects[0].name,
    assignee_id: String(manager.id),
    assignee_name: manager.name,
    status: 'pending_review',
  })

  state.directory.projects.push({ ...options.projects[0], id: '55', name: '共用計畫' }, { id: '67', name: '其他計畫', members: [] })
  await render(manager)
  await click(title)
  const select = document.querySelector<HTMLSelectElement>('[name=projectId]')!
  expect(select.disabled).toBe(false)
  expect(select.querySelector<HTMLOptionElement>('[value="67"]')?.disabled).toBe(true)
  await fill('projectId', '55')
  expect(select.value).toBe('55')
  expect(document.querySelector<HTMLSelectElement>('[name=assigneeId]')?.value).toBe(String(manager.id))
})
function pendingPage(path?: string) {
  const page = managerPage(path)
  Object.assign(page.state.row, {
    kind: 'project',
    project_id: options.projects[0].id,
    project_name: options.projects[0].name,
    assignee_id: String(manager.id),
    assignee_name: manager.name,
    status: 'pending_review',
    submissions: [
      {
        id: '93',
        description: '上傳的成果說明',
        assignee_id: String(manager.id),
        submitted_at: '2026-12-15T07:00:00Z',
        attachment: { file_name: 'draft.pdf' },
        review: null,
      },
    ],
  })
  return page
}

function dialogButton(label: string) {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')).find(
    (button) => button.textContent?.trim() === label,
  )
  if (!button) throw new Error(label + '：' + document.body.innerText)
  return button
}

it('編輯選項失敗時仍能檢視任務、審核，並可重試編輯', async () => {
  const { render, click, state } = pendingPage()
  state.editDown = true
  await render(manager)
  await click(title)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain(title)
  expect(document.querySelector('[name=assigneeId]')).toBeNull()
  await click('重試載入編輯選項')
  expect(document.querySelector('[role=alert]')).toBeTruthy()
  await click('主管審核')
  expect(document.body.textContent).toContain('上傳的成果說明')
  expect(dialogButton('審核通過').disabled).toBe(false)
  state.editDown = false
  await click('關閉')
  expect(document.querySelector('[name=title]')).toBeTruthy()
})

it('伺服器移除任務後，審核視窗立即隱藏成果和附件，保留意見供複製', async () => {
  const { render, click, fill, state } = pendingPage()
  await render(manager)
  await click(title)
  await click('主管審核')
  await fill('opinion', '我的意見')
  expect(document.body.textContent).toContain('draft.pdf')
  state.removed = true
  await focusPage()
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).not.toContain('上傳的成果說明')
  expect(dialog.textContent).not.toContain('draft.pdf')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('我的意見')
  expect(dialogButton('審核通過').disabled).toBe(true)
})

it('送審表單開啟期間即使版本相同，封存也必須立即阻止送出並保留草稿', async () => {
  const { render, click, state, fill, fetchMock } = managerPage()
  Object.assign(state.row, { kind: 'project', project_id: options.projects[0].id, status: 'in_progress', can_manage: false })
  await render(employee)
  await click(title)
  await click('提交任務成果')
  await fill('description', '保留這段進度')
  state.row.project_archived = true
  await focusPage()
  const button = dialogButton('送出審核')
  expect(button.disabled).toBe(true)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('封存')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('保留這段進度')
  await act(async () => button.click())
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
})

it('確認刪除期間改版，不允許送出舊版本，重新開啟後顯示新標題', async () => {
  const { render, click, state, fetchMock } = managerPage()
  await render(manager)
  await click('刪除「' + title + '」')
  state.row.revision++
  state.row.title = '修改後的任務'
  await focusPage()
  const button = dialogButton('刪除')
  expect(button.disabled).toBe(true)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('修改後的任務')
  await act(async () => button.click())
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'DELETE')).toBe(false)
  await click('取消')
  await click('刪除「' + state.row.title + '」')
  expect(dialogButton('刪除').disabled).toBe(false)
})

it('延遲的開始執行回應不可蓋掉背景更新已讀取的新版本', async () => {
  login(employee)
  const store = createApiTaskStore(employee)
  let resolveStart!: (r: Response) => void
  const gate = new Promise<Response>((resolve) => {
    resolveStart = resolve
  })
  let latest = { ...sample, can_manage: false }
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (init.method === 'PUT' ? gate : response([latest])))
  await store.reload()
  const sent = store.execute({ action: 'start', target: { id: sample.id, revision: 1 } })
  latest = { ...latest, status: 'paused', revision: 3 }
  await store.reload()
  expect(store.getState().snapshot.tasks[0].revision).toBe(3)
  resolveStart(response({ ...sample, status: 'in_progress', revision: 2 }))
  expect((await sent).ok).toBe(true)
  expect(store.getState().snapshot.tasks[0]).toMatchObject({ revision: 3, status: 'paused' })
})

it('管理員從首頁待審核進入，只能審核伺服器授權的成果', async () => {
  const { render, click, state, fetchMock } = pendingPage('/tasks?review=pending')
  const admin: User = { ...manager, role: 'admin', department: null }
  const review = vi.fn(async (init: RequestInit) => {
    expect(JSON.parse(String(init.body))).toMatchObject({ revision: 1, outcome: 'approved' })
    state.row.status = 'completed'
    state.row.revision++
    return response(state.row)
  })
  fetchMock.mockImplementation(async (_url, init) =>
    init.method === 'PUT' ? review(init) : response([state.row, { ...state.row, id: '503', title: '唯讀任務', can_manage: false }]),
  )
  await render(admin)
  expect(document.body.textContent).not.toContain('唯讀任務')
  await click(title)
  expect(dialogButton('審核通過').disabled).toBe(false)
  await click('審核通過')
  await click('確認通過')
  expect(review).toHaveBeenCalledOnce()
  expect(document.body.textContent).toContain('審核已通過')
  expect(document.querySelector('tbody')?.textContent).not.toContain(title)
})

it('已完成的成果視窗不再顯示權限異動前的附件與意見', async () => {
  const { render, click, state } = pendingPage()
  state.row.status = 'completed'
  state.row.submissions[0].review = {
    outcome: 'approved',
    reviewer_id: String(manager.id),
    reviewed_at: '2026-12-18T09:00:00Z',
    opinion: '舊審核意見',
  }
  await render(manager)
  await click(title)
  await click('檢視成果')
  expect(document.body.textContent).toContain('draft.pdf')
  state.row.can_manage = false
  state.row.submissions = []
  await focusPage()
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).not.toContain('draft.pdf')
  expect(dialog.textContent).not.toContain('舊審核意見')
  expect(dialog.querySelector('[role=alert]')).toBeTruthy()
})

it('寫入前再次比對最新狀態，即使已排隊也不送出封存任務或舊版刪除', async () => {
  const { state, fetchMock } = managerPage()
  state.row.status = 'in_progress'
  const target = { id: state.row.id, revision: state.row.revision }
  login(employee)
  const worker = createApiTaskStore(employee)
  await worker.reload()
  state.row.project_archived = true
  await worker.reload()
  expect(await worker.execute({ action: 'submit', target, description: '進度', attachment: null })).toMatchObject({
    ok: false,
    code: 'permission',
  })
  login(manager)
  state.row.project_archived = false
  const editor = createApiTaskStore(manager)
  await editor.reload()
  state.row.revision++
  await editor.reload()
  expect(await editor.execute({ action: 'delete', target })).toMatchObject({ ok: false, code: 'stale' })
  expect(fetchMock.mock.calls.every(([, init]) => init.method === 'GET' || !init.method)).toBe(true)
})

it('已移除的詳情在後續斷線時也不會再顯示，唯讀畫面使用最後可見的內容', async () => {
  const { render, click, state } = managerPage()
  state.row.can_manage = false
  state.row.description = '原始說明'
  await render(employee)
  await click(title)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('原始說明')
  state.row.description = '更新後說明'
  state.row.revision++
  await focusPage()
  state.listDown = true
  await focusPage()
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('更新後說明')
  state.listDown = false
  state.removed = true
  await focusPage()
  expect(document.querySelector('[role=dialog]')).toBeNull()
  state.listDown = true
  await focusPage()
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(document.body.textContent).not.toContain(title)
})

it('確認建立時負責人失去資格，阻止送出並保留草稿供重新指派', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', String(employee.id))
  await click('建立')
  expect(dialogButton('確定建立').disabled).toBe(false)
  state.directory.employees = [{ id: '9001', name: '新同事' }]
  await focusPage()
  const confirm = dialogButton('確定建立')
  expect(confirm.disabled).toBe(true)
  expect(document.querySelector('[role=dialog] [role=alert]')?.textContent).toContain('負責人')
  await act(async () => confirm.click())
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
  await click('取消')
  expect(document.querySelector<HTMLInputElement>('[name=title]')?.value).toBe(title)
  await fill('assigneeId', '9001')
  await click('建立')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('新同事')
  expect(dialogButton('確定建立').disabled).toBe(false)
})

it('指派名單更新後，寫入前再次檢查已排隊的新增要求', async () => {
  const { state, fetchMock } = managerPage()
  login(manager)
  const store = createApiTaskStore(manager)
  await store.reload()
  const draft = { title, description: '', kind: 'general' as const, projectId: '', assigneeId: employee.id, deadline: '' }
  state.directory.employees = []
  const updating = store.reload()
  expect(await store.execute({ action: 'create', draft })).toMatchObject({ ok: false, code: 'validation' })
  await updating
  expect(await store.execute({ action: 'create', draft })).toMatchObject({ ok: false, field: 'assigneeId' })
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
})

it('合併新版時重讀該任務的指派選項，失敗可重試且草稿仍在', async () => {
  const { render, click, fill, state } = managerPage()
  await render(manager)
  await click(title)
  await fill('description', '尚未儲存的內容')
  state.directory.employees.push({ id: '9001', name: '新同事' })
  state.row.revision++
  state.editDown = true
  await focusPage()
  await click('載入新版並保留草稿')
  expect(dialogButton('儲存').disabled).toBe(true)
  state.editDown = false
  await act(async () => dialogButton('重新讀取').click())
  expect(document.querySelector('[name=assigneeId]')?.textContent).toContain('新同事')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('尚未儲存的內容')
  expect(dialogButton('儲存').disabled).toBe(false)
})

it('同一帳號只更新顯示名稱時保留編輯草稿', async () => {
  const { render, click, fill } = managerPage()
  await render(manager)
  await click(title)
  await fill('description', '草稿內容')
  await render({ ...manager, name: '更名後的主管' })
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('草稿內容')
})

it('管理員從首頁開啟自己被退回的任務可直接重新提交，所有任務仍為唯讀', async () => {
  const { render, click, state } = pendingPage('/tasks?task=' + sample.id)
  const admin: User = { ...manager, role: 'admin', department: null }
  state.row.can_manage = false
  state.row.status = 'returned'
  Object.assign(state.row, { return_reason: '請補件' })
  state.row.submissions[0].review = { reviewer_id: '412', outcome: 'returned', opinion: '請補件', reviewed_at: '2026-12-16T07:00:00Z' }
  await render(admin)
  expect(dialogButton('重新提交成果').disabled).toBe(false)
  await click('關閉')
  await click('所有任務')
  await click(title)
  expect(document.querySelector('[role=dialog]')?.textContent).not.toContain('重新提交成果')
})

it('指派選項仍在讀取時能查看清單和詳情，選項到齊後才開放新增', async () => {
  let finish!: (value: Response) => void
  const slowOptions = new Promise<Response>((resolve) => {
    finish = resolve
  })
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/options')) return slowOptions
    if (url.includes('task_id=')) return response(options)
    return response([sample])
  })
  const { render, click } = mountTasks()
  await render(manager)
  expect(document.body.textContent).toContain(title)
  const create = () => Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.trim() === '新增任務')
  expect(create()?.disabled).toBe(true)
  await click(title)
  expect(document.querySelector('[name=description]')).toBeTruthy()
  await click('取消')
  await act(async () => finish(response(options)))
  expect(create()?.disabled).toBe(false)
  await click('新增任務')
  expect(document.querySelector('[name=assigneeId]')?.textContent).toContain(employee.name)
})

it('改派後合併新版會採用新負責人的狀態與原因，保留其他欄位草稿', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  state.directory.employees.push({ id: '9801', name: '新負責人' })
  await render(manager)
  await click(title)
  await fill('description', '主管的草稿')
  await fill('status', 'returned')
  await fill('reason', '只給舊負責人的意見')
  Object.assign(state.row, { assignee_id: '9801', assignee_name: '新負責人', revision: 2 })
  await focusPage()
  await click('載入新版並保留草稿')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({ assignee_id: 9801, status: 'todo', description: '主管的草稿' })
  expect(patch?.[1].body).not.toContain('只給舊負責人的意見')
})

it('寫入先完成時保留延遲清單的其他指派，舊版不得覆蓋剛儲存的狀態', async () => {
  login(employee)
  const store = createApiTaskStore(employee)
  let finish!: (value: Response) => void
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve
  })
  const row = { ...sample, can_manage: false }
  const mock = vi
    .fn()
    .mockResolvedValueOnce(response([row]))
    .mockReturnValueOnce(delayed)
    .mockResolvedValueOnce(response({ ...row, status: 'in_progress', revision: 2 }))
  vi.stubGlobal('fetch', mock)
  await store.reload()
  const background = store.reload()
  const saved = await store.execute({ action: 'start', target: { id: sample.id, revision: 1 } })
  expect(saved.ok).toBe(true)
  finish(response([row, { ...row, id: '9100', title: '其他分頁剛指派的任務' }]))
  await background
  expect(store.getState().snapshot.tasks).toMatchObject([{ id: row.id, revision: 2 }, { id: '9100' }])
})

it('送審保留成果草稿並顯示新版說明和截止日', async () => {
  const { render, click, fill, state } = managerPage()
  Object.assign(state.row, { can_manage: false, status: 'in_progress', description: '舊要求' })
  await render(employee)
  await click(title)
  await click('提交任務成果')
  await fill('description', '我的成果草稿')
  Object.assign(state.row, { description: '新版請補收據', deadline: '2027-01-15', revision: 2 })
  await focusPage()
  expect(dialogButton('送出審核').disabled).toBe(true)
  await click('載入新版並保留草稿')
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('新版請補收據')
  expect(dialog.textContent).toContain('2027/01/15')
  expect(dialog.textContent).not.toContain('舊要求')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('我的成果草稿')
})

it('編輯時伺服器拒絕負責人，即使版本不變也更新選單並保留說明', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  state.directory.employees.push({ id: '9801', name: '已離職同事' })
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) =>
    init.method === 'PATCH' ? Response.json({ code: 'INVALID_ASSIGNEE' }, { status: 422 }) : original(url, init),
  )
  await render(manager)
  await click(title)
  await fill('assigneeId', '9801')
  await fill('description', '待改派的草稿')
  state.directory.employees = [{ id: '9802', name: '新同事' }]
  await click('儲存')
  const names = document.querySelector('[name=assigneeId]')?.textContent
  expect(names).toContain('新同事')
  expect(names).not.toContain('已離職同事')
  await fill('assigneeId', '9802')
  expect(document.querySelector<HTMLSelectElement>('[name=assigneeId]')?.value).toBe('9802')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('待改派的草稿')
})

it('建立回應中斷時即使指派選項卡住也先提醒核對，禁止重送', async () => {
  const { render, click, fill, fetchMock } = managerPage()
  await render(manager)
  let finish!: (value: Response) => void
  const directory = new Promise<Response>((resolve) => {
    finish = resolve
  })
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method === 'POST') throw new TypeError('response lost')
    return url.endsWith('/options') ? directory : response([sample])
  })
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', String(employee.id))
  await click('建立')
  await click('確定建立')
  const notice = document.querySelector('[role=dialog]')?.textContent
  await act(async () => finish(response(options)))
  expect(notice).toContain('無法確認')
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
})

it('同頁導回清單會關閉舊提交視窗，管理員再開自己的連結能直接送審', async () => {
  const { render, click, navigate, state } = managerPage()
  const admin: User = { ...manager, role: 'admin', department: null }
  Object.assign(state.row, { assignee_id: String(admin.id), assignee_name: admin.name, can_manage: false, status: 'in_progress' })
  await render(admin)
  await navigate('/tasks?task=' + sample.id)
  await click('提交任務成果')
  expect(document.querySelector('[name=description]')).toBeTruthy()
  await navigate('/tasks')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await navigate('/tasks?task=' + sample.id)
  expect(dialogButton('提交任務成果').disabled).toBe(false)
})

it('編輯取消先確認，繼續編輯保留草稿，明確放棄才關閉', async () => {
  const { render, click, fill } = managerPage()
  await render(manager)
  await click(title)
  await fill('description', '請保留這段說明')
  await click('取消')
  await click('繼續編輯')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('請保留這段說明')
  await click('取消')
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await click(title)
  await fill('status', 'paused')
  await click('取消')
  await click('繼續編輯')
  expect(document.querySelector<HTMLSelectElement>('[name=status]')?.value).toBe('paused')
})

it('從待審清單開啟時同時提供任務說明和成果說明', async () => {
  const { render, click, state } = pendingPage('/tasks?review=pending')
  state.row.description = '請核對原始需求'
  await render(manager)
  await click(title)
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain(state.row.description)
  expect(dialog.textContent).toContain(String(state.row.submissions[0].description))
})

it('名單拒絕存取時清除已開啟的候選及確認姓名，重新授權後保留任務草稿', async () => {
  const { render, click, fill, fetchMock, state } = managerPage()
  const original = fetchMock.getMockImplementation()!
  await render(manager)
  await click('新增任務')
  await fill('description', '保留這段說明')
  await fill('title', title)
  await fill('assigneeId', String(employee.id))
  await click('建立')
  fetchMock.mockImplementation(async (url, init) => (url.endsWith('/options') ? response(null, 403) : original(url, init)))
  await focusPage()
  const dialog = () => document.querySelector('[role=dialog]')!
  expect(dialog().textContent).not.toContain(employee.name)
  expect(dialogButton('確定建立').disabled).toBe(true)
  await click('取消')
  expect(dialog().querySelector('[name=assigneeId]')?.textContent).not.toContain(employee.name)
  expect(dialog().querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true)
  fetchMock.mockImplementation(original)
  state.directory.employees = [{ id: '9871', name: '最新同事' }]
  await focusPage()
  expect(dialog().querySelector('[name=assigneeId]')?.textContent).toContain('最新同事')
  expect(dialog().querySelector<HTMLInputElement>('[name=title]')?.value).toBe(title)
  expect(dialog().querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('保留這段說明')
})

it('改派後在唯讀詳情標示前一位提交者和歷史附件', async () => {
  const { render, click, state } = pendingPage()
  Object.assign(state.row, {
    status: 'todo',
    can_manage: false,
    assignee_id: String(employee.id),
    assignee_name: employee.name,
  })
  const previous = '前任負責人'
  state.row.submissions[0].assignee_name = previous
  state.row.submissions[0].review = { reviewer_id: '451', outcome: 'returned', opinion: '請修改', reviewed_at: '2026-12-16T02:00:00Z' }
  const admin: User = { ...manager, role: 'admin', department: null }
  await render(admin)
  await click(title)
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain(employee.name)
  expect(dialog.textContent).toContain('歷史成果')
  expect(dialog.textContent).toContain(previous)
  expect(dialog.textContent).toContain('draft.pdf')
})

it('同名負責人在選單和建立確認都能核對帳號', async () => {
  const { render, click, fill, state } = managerPage()
  state.directory.employees.push({ id: '9871', name: employee.name })
  await render(manager)
  await click('新增任務')
  const select = document.querySelector<HTMLSelectElement>('[name=assigneeId]')!
  expect(select.options[1].textContent).toContain(String(employee.id))
  expect(select.options[2].textContent).toContain('9871')
  await fill('title', title)
  await fill('assigneeId', '9871')
  await click('建立')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain(employee.name + '（ID 9871）')
})

async function openSubmission() {
  const page = managerPage()
  Object.assign(page.state.row, { can_manage: false, status: 'in_progress' })
  await page.render(employee)
  await page.click(title)
  await page.click('提交任務成果')
  await page.fill('description', '我的成果草稿')
  return page
}

async function chooseAttachment(file: File) {
  const input = document.querySelector<HTMLInputElement>('[name=attachment]')!
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function chooseImage(name = 'first.png') {
  vi.stubGlobal('createImageBitmap', async () => ({ close: vi.fn() }))
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg=='
  const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0))
  await chooseAttachment(new File([bytes], name, { type: 'image/png' }))
  expect(document.querySelector('[role=dialog]')?.textContent).toContain(name)
}

function sizedImage(size: number) {
  const bytes = new Uint8Array(size)
  bytes.set([0xff, 0xd8, 0xff])
  bytes.set([0xff, 0xd9], size - 2)
  return new File([bytes], 'result.jpg', { type: 'image/jpeg' })
}

it('API 送審允許恰好 5 MiB 的附件預覽與上傳，多 1 byte 時阻擋送出', async () => {
  const { click, fetchMock } = await openSubmission()
  const limit = 5 * 1024 * 1024
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('單一檔案上限 5 MiB')
  await chooseAttachment(sizedImage(limit + 1))
  expect(dialog.textContent).toContain('5 MiB 以下')
  expect(dialogButton('送出審核').disabled).toBe(true)
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)

  vi.stubGlobal('createImageBitmap', async () => ({ close: vi.fn() }))
  await chooseAttachment(sizedImage(limit))
  const preview = vi.spyOn(window, 'open').mockReturnValue(null)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:task-result')
  await click('result.jpg')
  expect(preview).toHaveBeenCalledWith('blob:task-result', '_blank', 'noopener,noreferrer')
  expect(dialogButton('送出審核').disabled).toBe(false)
  await click('送出審核')
  const writes = fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')
  expect(writes).toHaveLength(1)
  const form = writes[0][1].body as FormData
  const uploaded = form.get('file') as File
  expect(uploaded.size).toBe(limit)
  expect(uploaded.type).toBe('image/jpeg')

  // 5 MiB 與多一個位元組的 Base64 長度相同，差別在最後的填補字元。
  const proof = await readProof(uploaded, 'api')
  expect(proof.data.endsWith('=')).toBe(true)
  expect(await isSubmissionProof({ ...proof, data: proof.data.slice(0, -1) + 'A' }, 'api')).toBe(false)
})

it('示範模式只接受最多 1 MiB，已編碼的附件也套用相同上限', async () => {
  const limit = 1024 * 1024
  vi.stubGlobal('createImageBitmap', async () => ({ close: vi.fn() }))
  const proof = await readProof(sizedImage(limit))
  expect(await isSubmissionProof(proof)).toBe(true)
  const larger = sizedImage(limit + 1)
  await expect(readProof(larger)).rejects.toThrow('1 MiB')
  const apiProof = await readProof(larger, 'api')
  expect(await isSubmissionProof(apiProof)).toBe(false)
  expect(isProof(apiProof)).toBe(false)
  expect(await isSubmissionProof(apiProof, 'api')).toBe(true)
})

it.each([413, 415])('伺服器以 %i 拒收附件後必須移除或更換才可再送審', async (status) => {
  const { click, fetchMock } = await openSubmission()
  await chooseImage()
  fetchMock.mockImplementation(async () => response(null, status))
  await click('送出審核')
  expect(dialogButton('送出審核').disabled).toBe(true)
  const form = document.querySelector('[role=dialog] form')!
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
  await chooseImage('new.png')
  expect(dialogButton('送出審核').disabled).toBe(false)
  await click('送出審核')
  await click('移除附件')
  expect(dialogButton('送出審核').disabled).toBe(false)
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('我的成果草稿')
})

it('更換為無效附件會清除舊預覽，移除錯誤檔案後可以直接送審', async () => {
  const { click } = await openSubmission()
  await chooseImage()
  await chooseAttachment(new File(['invalid'], 'invalid.pdf', { type: 'application/pdf' }))
  expect(document.querySelector('[role=dialog]')?.textContent).not.toContain('first.png')
  expect(dialogButton('送出審核').disabled).toBe(true)
  await click('移除附件')
  expect(dialogButton('送出審核').disabled).toBe(false)
})

it('取消提交要先確認，繼續編輯時保留成果說明與附件，放棄才清空', async () => {
  const { click } = await openSubmission()
  await chooseImage()
  await click('取消')
  await click('繼續編輯')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('我的成果草稿')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('first.png')
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  await click('放棄')
  await click('提交任務成果')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('')
  expect(document.querySelector('[role=dialog]')?.textContent).not.toContain('first.png')
})

it('背景清單與儲存結果同版時，採用清單最新的封存及管理權限', async () => {
  vi.stubGlobal('BroadcastChannel', undefined)
  const { render, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { kind: 'project', project_id: options.projects[0].id, project_name: options.projects[0].name })
  await render(manager)
  await click(title)
  await fill('title', '更新後的名稱')

  let finish!: (value: Response) => void
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve
  })
  const saved = { ...state.row, title: '更新後的名稱', revision: 2 }
  fetchMock.mockImplementation(async (url, init) => {
    if (url.includes('/options')) return response(options)
    if (init.method === 'PATCH') return response(saved)
    return delayed
  })
  await focusPage()
  await click('儲存')
  await click('確定')
  await act(async () => finish(response([{ ...saved, project_archived: true, can_manage: false }])))
  expect(document.querySelector('tbody [aria-label^=刪除]')).toBeNull()
  await click(saved.title)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('封存')
  expect(document.querySelector('[name=title]')).toBeNull()
})

it('通過前可核對任務和將送出的意見，取消修改後傳送最後確認的內容', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  const reviews = () => fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method === 'PUT') {
      state.row.status = 'completed'
      state.row.revision++
      return response(state.row)
    }
    return url.includes('/options') ? response(options) : response([state.row])
  })
  await render(manager)
  await click(title)
  await fill('opinion', '請退回補件')
  await click('審核通過')
  const confirmation = () => document.querySelector('[role=dialog]')!.textContent
  expect(confirmation()).toContain('請退回補件')
  expect(confirmation()).toContain(title)
  await click('取消')
  expect(reviews()).toHaveLength(0)
  await fill('opinion', '  已確認補件內容  ')
  await click('審核通過')
  expect(confirmation()).toContain('已確認補件內容')
  expect(confirmation()).not.toContain('請退回補件')
  await click('確認通過')
  expect(reviews()).toHaveLength(1)
  expect(JSON.parse(String(reviews()[0][1].body))).toMatchObject({ outcome: 'approved', opinion: '已確認補件內容' })
})

it('關閉或按 Esc 前先確認放棄審核草稿，繼續編輯能保留原文', async () => {
  const { render, click, fill, fetchMock } = pendingPage('/tasks?review=pending')
  const draft = '已核對資料，尚待附件'
  await render(manager)
  await click(title)
  await fill('opinion', draft)
  await click('關閉')
  await click('繼續編輯')
  expect(document.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe(draft)
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await click(title)
  expect(document.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('')
  await click('關閉')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'PUT')).toBe(false)
})

it('從退回修改切回已完成時，隱藏的原因不會擋住檢視成果，其他草稿仍會阻擋', async () => {
  const { render, click, fill, state } = pendingPage()
  state.row.status = 'completed'
  state.row.submissions[0].review = {
    outcome: 'approved',
    reviewer_id: String(manager.id),
    reviewed_at: '2026-12-18T09:00:00Z',
    opinion: '已確認',
  }
  await render(manager)
  await click(title)
  await fill('status', 'returned')
  await fill('reason', '暫存退回原因')
  expect(dialogButton('檢視成果').disabled).toBe(true)
  await fill('status', 'completed')
  expect(document.querySelector('[name=reason]')).toBeNull()
  expect(dialogButton('檢視成果').disabled).toBe(false)
  await fill('description', '尚未儲存')
  expect(dialogButton('檢視成果').disabled).toBe(true)
  await fill('description', '')
  await click('檢視成果')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('draft.pdf')
})

it('甲的審核回應晚到時，不會關閉同一清單中乙的審核視窗或清除意見', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  const second = { ...state.row, id: '504', title: '第二筆成果' }
  let finish!: (value: Response) => void
  const approval = new Promise<Response>((resolve) => {
    finish = resolve
  })
  let reviewed = false
  fetchMock.mockImplementation(async (url, init) => {
    if (url.includes('/options')) return response(options)
    if (init.method === 'PUT') return approval
    return response(reviewed ? [second] : [state.row, second])
  })
  await render(manager)
  await click(title)
  await click('審核通過')
  await click('確認通過')
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'PUT')).toBe(true)
  reviewed = true
  await focusPage()
  await click('關閉')
  await click(second.title)
  await fill('opinion', '第二筆的意見')
  await act(async () => finish(response({ ...state.row, status: 'completed', revision: 2 })))
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain(second.title)
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('第二筆的意見')
})

it('隱藏的退回原因不會覆蓋其他分頁新填的原因', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  await render(manager)
  await click(title)
  await fill('status', 'returned')
  await fill('reason', '已撤回的舊原因')
  await fill('status', 'todo')
  Object.assign(state.row, { status: 'returned', return_reason: '新版退回原因', revision: 2 })
  await focusPage()
  await click('載入新版並保留草稿')
  expect(document.querySelector<HTMLTextAreaElement>('[name=reason]')?.value).toBe('新版退回原因')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({ revision: 2, status: 'returned', reason: '新版退回原因' })
})

it('送審回應中斷後顯示最新狀態與核對提示，保留草稿且禁止重送舊版', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'in_progress', can_manage: false })
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method === 'POST') {
      Object.assign(state.row, { status: 'pending_review', revision: 2 })
      throw new TypeError('response lost')
    }
    return original(url, init)
  })
  await render(employee)
  await click(title)
  await click('提交任務成果')
  await fill('description', '送審草稿')
  await click('送出審核')
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('無法確認')
  expect(dialog.textContent).toContain('待審核')
  expect(dialog.textContent).not.toContain('其他分頁')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('送審草稿')
  expect(dialogButton('送出審核').disabled).toBe(true)
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
})

it('審核回應中斷後即使成果已離開待審清單也會提醒核對結果', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method === 'PUT') {
      state.row.submissions[0].review = {
        outcome: 'approved',
        reviewer_id: String(manager.id),
        reviewed_at: '2026-12-18T09:00:00Z',
        opinion: '核對完成',
      }
      state.row.status = 'completed'
      state.row.revision++
      throw new TypeError('response lost')
    }
    return original(url, init)
  })
  await render(manager)
  await click(title)
  await fill('opinion', '核對完成')
  await click('審核通過')
  await click('確認通過')
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('無法確認')
  expect(dialog.textContent).toContain('已通過')
  expect(dialog.textContent).not.toContain('其他分頁')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('核對完成')
  expect(dialogButton('審核通過').disabled).toBe(true)
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1)
})

it('失效的任務連結會提示並可返回清單，重新取得任務時不再彈出', async () => {
  const { render, state, click } = managerPage('/tasks?task=' + sample.id + '&view=mine')
  state.removed = true
  await render(employee)
  expect(document.querySelector('[role=alert]')?.textContent).toContain('找不到')
  await click('返回任務清單')
  state.removed = false
  await focusPage()
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(document.body.textContent).toContain(title)
})

it('從連結取消已無法存取的送審任務後，重新指派也不會自動重開', async () => {
  const { render, click, fill, state } = managerPage('/tasks?task=' + sample.id)
  Object.assign(state.row, { can_manage: false, status: 'in_progress' })
  await render(employee)
  await click('提交任務成果')
  await fill('description', '送審中')
  state.removed = true
  await focusPage()
  await click('取消')
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  state.removed = false
  state.row.revision++
  await focusPage()
  expect(document.body.textContent).toContain(title)
  expect(document.querySelector('[role=dialog]')).toBeNull()
})

it('斷線期間停用檢視成果，恢復後能在原視窗開啟', async () => {
  const { render, click, state } = pendingPage()
  state.row.status = 'completed'
  state.row.submissions[0].review = {
    outcome: 'approved',
    reviewer_id: String(manager.id),
    reviewed_at: '2026-12-18T09:00:00Z',
    opinion: '已確認',
  }
  await render(manager)
  await click(title)
  state.listDown = true
  await focusPage()
  expect(dialogButton('檢視成果').disabled).toBe(true)
  state.listDown = false
  await focusPage()
  expect(dialogButton('檢視成果').disabled).toBe(false)
  await click('檢視成果')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('draft.pdf')
})

it('回應中斷後重新讀到同版時仍保留送審草稿，確認清單後可自行重試', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'in_progress', can_manage: false })
  const original = fetchMock.getMockImplementation()!
  let sends = 0
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'POST') return original(url, init)
    sends++
    if (sends === 1) throw new TypeError('response lost')
    return response({ ...state.row, revision: 2, status: 'pending_review' })
  })
  await render(employee)
  await click(title)
  await click('提交任務成果')
  await fill('description', '重試前保留內容')
  await click('送出審核')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('無法確認')
  expect(sends).toBe(1)
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('重試前保留內容')
  await click('送出審核')
  expect(sends).toBe(2)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('成果已送審')
})

async function restoredGeneralTask() {
  const page = managerPage()
  page.state.directory.projects[0].members.push(options.employees[0])
  await page.render(manager)
  await page.click(title)
  await page.fill('kind', 'project')
  await page.fill('projectId', page.state.directory.projects[0].id)
  await page.fill('kind', 'general')
  return page
}

it('切回一般任務後合併新版，保留別頁的專案指派與本地說明', async () => {
  const { fill, click, state, fetchMock } = await restoredGeneralTask()
  await fill('description', '本頁的草稿')
  const project = state.directory.projects[0]
  Object.assign(state.row, { revision: 2, kind: 'project', project_id: project.id, project_name: project.name })
  await focusPage()
  await click('載入新版並保留草稿')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({ revision: 2, description: '本頁的草稿', project_id: Number(project.id) })
})

it('任務類型和負責人已還原時，隱藏的專案不會觸發放棄草稿提示', async () => {
  const { click } = await restoredGeneralTask()
  expect(document.querySelector('[name=projectId]')).toBeNull()
  expect(document.querySelector<HTMLSelectElement>('[name=assigneeId]')?.value).toBe(String(employee.id))
  await click('取消')
  expect(document.querySelector('[role=dialog]')).toBeNull()
})

it('待審任務已改版後斷線，不會再彈出舊確認，恢復後須重新確認且意見仍在', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  await render(manager)
  await click(title)
  await fill('opinion', '先核對內容')
  await click('審核通過')
  expect(dialogButton('確認通過').disabled).toBe(false)
  state.row.revision++
  await focusPage()
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('載入新版')
  state.listDown = true
  await focusPage()
  expect(document.querySelector('[name=opinion]')).toBeTruthy()
  expect(dialogButton('審核通過').disabled).toBe(true)
  state.listDown = false
  await focusPage()
  expect(dialogButton('審核通過').disabled).toBe(true)
  await click('載入新版並保留意見')
  expect(document.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('先核對內容')
  expect(dialogButton('審核通過').disabled).toBe(false)
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'PUT')).toBe(false)
})

it.each([400, 422])('編輯收到 %i 的通用驗證提示，修改後清除舊提示，再次驗證失敗仍會顯示', async (status) => {
  const { render, click, fill, state, fetchMock } = managerPage()
  const original = fetchMock.getMockImplementation()!
  let writes = 0
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'PATCH') return original(url, init)
    writes++
    return writes < 3 ? response(null, status) : response({ ...state.row, revision: 2 })
  })
  await render(manager)
  await click(title)
  await fill('description', '第一次編輯')
  const alert = () => document.querySelector('[role=dialog] [role=alert]')
  await click('儲存')
  expect(alert()).toBeTruthy()
  await fill('title', '修改後的名稱')
  expect(alert()).toBeNull()
  await click('儲存')
  expect(alert()).toBeTruthy()
  await fill('description', '更正後的說明')
  expect(alert()).toBeNull()
  await click('儲存')
  expect(writes).toBe(3)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('儲存成功')
})

it('待審任務合併新版時保留原負責人仍可參與的專案與未儲存提示', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage()
  state.directory.projects.push({ ...options.projects[0], id: '55', name: '共用計畫' })
  await render(manager)
  await click(title)
  await fill('projectId', '55')
  Object.assign(state.row, { revision: 2, description: '其他分頁更新的說明' })
  await focusPage()
  await click('載入新版並保留草稿')
  expect(document.querySelector<HTMLSelectElement>('[name=projectId]')?.value).toBe('55')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe(state.row.description)
  await click('取消')
  await click('繼續編輯')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({ revision: 2, project_id: 55, assignee_id: manager.id })
})

it('新增被拒絕指派時更新名單，保留草稿並阻止重送舊負責人', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  const original = fetchMock.getMockImplementation()!
  const posts: number[] = []
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'POST') return original(url, init)
    posts.push(JSON.parse(String(init.body)).assignee_id)
    if (posts.length === 1) return Response.json({ code: 'INVALID_ASSIGNEE' }, { status: 422 })
    return response({ ...sample, assignee_id: '9802', assignee_name: '新同事' }, 201)
  })
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('description', '保留新增草稿')
  await fill('assigneeId', String(employee.id))
  await click('建立')
  state.directory.employees = [{ id: '9802', name: '新同事' }]
  await click('確定建立')
  expect(dialogButton('確定建立').disabled).toBe(true)
  await click('取消')
  const names = document.querySelector('[name=assigneeId]')?.textContent
  expect(names).toContain('新同事')
  expect(names).not.toContain(employee.name)
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('保留新增草稿')
  await click('建立')
  expect(document.querySelector('[name=assigneeId]')).toBeTruthy()
  await fill('assigneeId', '9802')
  await click('建立')
  await click('確定建立')
  expect(posts).toEqual([employee.id, 9802])
})

it.each([400, 422])('送審收到 %i 時提示檢查成果，修改說明或移除附件後清除舊提示', async (status) => {
  const { click, fill, fetchMock } = await openSubmission()
  fetchMock.mockImplementation(async () => response(null, status))
  await chooseImage()
  const alert = () => document.querySelector('[role=dialog] [role=alert]')
  await click('送出審核')
  expect(alert()?.textContent).toContain('成果說明與附件')
  await fill('description', '修正成果說明')
  expect(alert()).toBeNull()
  await click('送出審核')
  expect(alert()).toBeTruthy()
  await click('移除附件')
  expect(alert()).toBeNull()
})

it('合併待審任務時草稿的專案無法指派新版負責人，採用新版指派並保留其他草稿', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  state.directory.projects.push({ id: '55', name: '限部門參與', members: [] })
  await render(manager)
  await click(title)
  await fill('kind', 'project')
  await fill('projectId', '55')
  await fill('description', '本地說明')
  Object.assign(state.row, {
    revision: 2,
    kind: 'project',
    project_id: options.projects[0].id,
    project_name: options.projects[0].name,
    assignee_id: String(manager.id),
    assignee_name: manager.name,
    status: 'pending_review',
  })
  await focusPage()
  await click('載入新版並保留草稿')
  const assignee = document.querySelector<HTMLSelectElement>('[name=assigneeId]')!
  expect(assignee.disabled).toBe(true)
  expect(assignee.value).toBe(String(manager.id))
  expect(document.querySelector<HTMLSelectElement>('[name=projectId]')?.value).toBe(options.projects[0].id)
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({
    description: '本地說明',
    project_id: Number(options.projects[0].id),
    assignee_id: manager.id,
  })
})

it('新增時專案被拒絕且名單更新失敗，重試成功前禁止建立並保留標題', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) =>
    init.method === 'POST' ? Response.json({ code: 'INVALID_PROJECT' }, { status: 422 }) : original(url, init),
  )
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('kind', 'project')
  await fill('projectId', options.projects[0].id)
  await fill('assigneeId', String(manager.id))
  await click('建立')
  state.optionsDown = true
  state.directory.projects = []
  await click('確定建立')
  expect(dialogButton('確定建立').disabled).toBe(true)
  await click('取消')
  const create = () => document.querySelector<HTMLButtonElement>('[role=dialog] button[type=submit]')!
  expect(create().disabled).toBe(true)
  state.optionsDown = false
  await act(async () => dialogButton('重新讀取').click())
  expect(document.querySelector<HTMLInputElement>('[name=title]')?.value).toBe(title)
  expect(document.querySelector('[name=projectId]')?.textContent).not.toContain(options.projects[0].name)
  await click('建立')
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
})

it('他頁重新送審後合併，保留退回原因供複製，取消時需確認，儲存不送出舊原因', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'returned', return_reason: '原有原因' })
  await render(manager)
  await click(title)
  await fill('reason', '修改中的退回意見')
  Object.assign(state.row, {
    revision: 2,
    status: 'pending_review',
    return_reason: null,
    submissions: [
      { id: '94', description: '最新成果', assignee_id: String(employee.id), submitted_at: '2026-12-15T07:00:00Z', review: null },
    ],
  })
  await focusPage()
  await click('載入新版並保留草稿')
  expect(document.querySelector<HTMLSelectElement>('[name=status]')?.value).toBe('pendingReview')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('修改中的退回意見')
  await click('取消')
  await click('繼續編輯')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('修改中的退回意見')
  await fill('description', '保留其他編輯')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  const body = JSON.parse(String(patch?.[1].body))
  expect(body).toMatchObject({ revision: 2, status: 'pending_review', description: '保留其他編輯' })
  expect(body).not.toHaveProperty('reason')
})

it('送審期間失去權限時 Esc 仍會確認，繼續編輯保留說明與附件', async () => {
  const { click, state, fetchMock } = await openSubmission()
  await chooseImage()
  state.removed = true
  await focusPage()
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  await click('繼續編輯')
  expect(dialogButton('送出審核').disabled).toBe(true)
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('我的成果草稿')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('first.png')
  await click('取消')
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
})

it('待審核任務可選回原專案，即使原負責人已從候選名單移除', async () => {
  const { render, click, fill, state } = pendingPage()
  state.directory.projects[0].members = []
  state.directory.projects.push({ ...options.projects[0], id: '55', name: '共用計畫' })
  await render(manager)
  await click(title)
  const project = document.querySelector<HTMLSelectElement>('[name=projectId]')!
  await fill('projectId', '55')
  expect(project.value).toBe('55')
  await fill('projectId', options.projects[0].id)
  expect(project.value).toBe(options.projects[0].id)
  expect(document.querySelector<HTMLSelectElement>('[name=assigneeId]')?.value).toBe(String(manager.id))
  await click('取消')
  expect(document.querySelector('[role=dialog]')).toBeNull()
})

it('同一份新增草稿會記住兩次被拒的指派，改名或切回任一人都不能重送', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  const original = fetchMock.getMockImplementation()!
  state.directory.employees.push({ id: '9701', name: '替代人選' })
  fetchMock.mockImplementation(async (url, init) =>
    init.method === 'POST' ? Response.json({ code: 'INVALID_ASSIGNEE' }, { status: 422 }) : original(url, init),
  )
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', String(employee.id))
  await click('建立')
  await click('確定建立')
  expect(dialogButton('確定建立').disabled).toBe(true)
  await click('取消')
  const create = () => document.querySelector<HTMLButtonElement>('[role=dialog] button[type=submit]')!
  await fill('title', '只修改任務名稱')
  expect(create().disabled).toBe(true)
  await fill('assigneeId', '9701')
  expect(create().disabled).toBe(false)
  await fill('assigneeId', String(employee.id))
  expect(create().disabled).toBe(true)
  await fill('assigneeId', '9701')
  await click('建立')
  await click('確定建立')
  await click('取消')
  await fill('assigneeId', String(employee.id))
  expect(create().disabled).toBe(true)
  await fill('assigneeId', '9701')
  expect(create().disabled).toBe(true)
  const posts = fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')
  expect(posts.map(([, init]) => JSON.parse(String(init.body)).assignee_id)).toEqual([employee.id, 9701])
})

it('審核請求尚未結束時清單斷線又恢復，不能修改意見或再次送出', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  let finish!: (value: Response) => void
  const approval = new Promise<Response>((resolve) => {
    finish = resolve
  })
  fetchMock.mockImplementation(async (url, init) => (init.method === 'PUT' ? approval : original(url, init)))
  await render(manager)
  await click(title)
  await fill('opinion', '原始審核意見')
  await click('審核通過')
  await click('確認通過')
  state.listDown = true
  await focusPage()
  state.listDown = false
  await focusPage()
  expect(dialogButton('審核通過').disabled).toBe(true)
  expect(dialogButton('退回修改').disabled).toBe(true)
  expect(document.querySelector<HTMLTextAreaElement>('[name=opinion]')?.readOnly).toBe(true)
  expect(dialogButton('關閉').disabled).toBe(true)
  await click('審核通過')
  await click('退回修改')
  const reviews = fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')
  expect(reviews).toHaveLength(1)
  expect(JSON.parse(String(reviews[0][1].body))).toMatchObject({ revision: 1, opinion: '原始審核意見' })
  await act(async () => finish(response({ ...state.row, revision: 2, status: 'completed' })))
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('審核已通過')
})

it('合併後可單獨清除僅供複製的退回原因，直接審核新版且不寫入', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'returned', return_reason: '原有原因' })
  await render(manager)
  await click(title)
  await fill('reason', '尚未送出的原因')
  Object.assign(state.row, {
    revision: 2,
    status: 'pending_review',
    return_reason: null,
    submissions: [
      { id: '94', description: '新成果', assignee_id: String(employee.id), submitted_at: '2026-12-15T07:00:00Z', review: null },
    ],
  })
  await focusPage()
  await click('載入新版並保留草稿')
  await fill('description', '另一欄的草稿')
  await click('清除舊退回原因')
  expect(document.querySelector('[role=dialog]')?.textContent).not.toContain('尚未送出的原因')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('另一欄的草稿')
  expect(dialogButton('主管審核').disabled).toBe(true)
  await fill('description', '')
  await click('主管審核')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('新成果')
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'PATCH')).toBe(false)
})

it('主管的個人任務已改派時提示改派，保留草稿並停用送審，仍可查看新版詳情', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?task=' + sample.id + '&view=mine')
  Object.assign(state.row, { status: 'in_progress', submissions: [] })
  await render(manager)
  await click('提交任務成果')
  await fill('description', '改派前的說明')
  Object.assign(state.row, { revision: 2, assignee_id: String(employee.id), assignee_name: employee.name })
  await focusPage()
  const notice = document.querySelector('[role=dialog] [role=alert]')?.textContent
  expect(notice).toContain('改派')
  expect(notice).not.toContain('無法存取')
  expect(dialogButton('送出審核').disabled).toBe(true)
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('改派前的說明')
  await click('取消')
  await click('放棄')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain(employee.name)
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
})

it.each([400, 422])('退回審核收到 %i 時可直接修正審核意見，保留原文並清除舊提示', async (status) => {
  const { render, click, fill, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) => (init.method === 'PUT' ? response(null, status) : original(url, init)))
  await render(manager)
  await click(title)
  await fill('opinion', '請補上明細')
  await click('退回修改')
  await click('確認退回')
  const dialog = () => document.querySelector('[role=dialog]')!
  expect(dialog().textContent).toContain('請檢查審核意見')
  expect(dialog().textContent).not.toContain('任務欄位')
  expect(dialog().querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('請補上明細')
  await fill('opinion', '請補上本月明細')
  expect(dialog().textContent).not.toContain('請檢查審核意見')
  await click('退回修改')
  expect(dialog().textContent).toContain('請補上本月明細')
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1)
})

it('改派時送出的狀態與表單一致，舊負責人的退回原因不會送出', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'returned', return_reason: '原有意見' })
  state.directory.employees.push({ id: '9631', name: '新負責人' })
  await render(manager)
  await click(title)
  await fill('reason', '只給原負責人的意見')
  await fill('assigneeId', '9631')
  expect(document.querySelector<HTMLSelectElement>('[name=status]')?.value).toBe('todo')
  expect(document.querySelector('[name=reason]')).toBeNull()
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  const body = JSON.parse(String(patch?.[1].body))
  expect(body).toMatchObject({ assignee_id: 9631, status: 'todo' })
  expect(body).not.toHaveProperty('reason')
})

it('連續合併兩次改派各自保留退回草稿，可清除其中一則且都不送出', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'returned', return_reason: '原有原因' })
  state.directory.employees.push({ id: '9631', name: '第二位' })
  await render(manager)
  await click(title)
  await fill('reason', '給第一位的草稿')
  Object.assign(state.row, { revision: 2, assignee_id: '9631', assignee_name: '第二位', status: 'todo', return_reason: null })
  await focusPage()
  await click('載入新版並保留草稿')
  await fill('status', 'returned')
  await fill('reason', '給第二位的草稿')
  Object.assign(state.row, { revision: 3, assignee_id: String(employee.id), assignee_name: employee.name })
  await focusPage()
  await click('載入新版並保留草稿')
  const dialog = () => document.querySelector('[role=dialog]')!.textContent
  expect(dialog()).toContain('給第一位的草稿')
  expect(dialog()).toContain('給第二位的草稿')
  await click('清除舊退回原因')
  expect(dialog()).not.toContain('給第一位的草稿')
  expect(dialog()).toContain('給第二位的草稿')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).not.toHaveProperty('reason')
})

it('背景更新先收到新名單、任務清單還沒回來時，立即禁止用原負責人建立任務', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  await render(manager)
  await click('新增任務')
  await fill('title', title)
  await fill('assigneeId', String(employee.id))
  await click('建立')
  expect(dialogButton('確定建立').disabled).toBe(false)
  let finish!: (value: Response) => void
  const list = new Promise<Response>((resolve) => {
    finish = resolve
  })
  state.directory.employees = []
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method === 'POST') return response(null, 422)
    if (url.includes('/options')) return response(state.directory)
    return list
  })
  await focusPage()
  const blocked = dialogButton('確定建立').disabled
  await click('確定建立')
  await act(async () => finish(response([state.row])))
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
  expect(blocked).toBe(true)
  expect(dialogButton('確定建立').disabled).toBe(true)
})

it('編輯被拒絕的指派不能因舊名單或更改標題重送，選擇其他員工後能儲存', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  state.directory.employees.push({ id: '9631', name: '被拒絕的人選' }, { id: '9632', name: '其他人選' })
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'PATCH') return original(url, init)
    const assignee = JSON.parse(String(init.body)).assignee_id
    if (assignee === 9631) return Response.json({ code: 'INVALID_ASSIGNEE' }, { status: 422 })
    return response({ ...state.row, revision: 2, assignee_id: String(assignee) })
  })
  await render(manager)
  await click(title)
  await fill('assigneeId', '9631')
  await click('儲存')
  await fill('title', '更改任務標題')
  await click('儲存')
  await fill('assigneeId', '9632')
  await fill('assigneeId', '9631')
  await click('儲存')
  await fill('assigneeId', '9632')
  await click('儲存')
  const patches = fetchMock.mock.calls.filter(([, init]) => init.method === 'PATCH')
  expect(patches.map(([, init]) => JSON.parse(String(init.body)).assignee_id)).toEqual([9631, 9632])
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('儲存成功')
})

it('斷線重連後收到延遲的審核權限錯誤，保留意見並顯示錯誤', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  let finish!: (value: Response) => void
  const review = new Promise<Response>((resolve) => {
    finish = resolve
  })
  fetchMock.mockImplementation(async (url, init) => (init.method === 'PUT' ? review : original(url, init)))
  await render(manager)
  await click(title)
  await fill('opinion', '已檢查成果')
  await click('審核通過')
  await click('確認通過')
  state.listDown = true
  await focusPage()
  state.listDown = false
  await focusPage()
  expect(dialogButton('審核通過').disabled).toBe(true)
  await act(async () => finish(response(null, 403)))
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.querySelector('[role=alert]')?.textContent).toContain('權限')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('已檢查成果')
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1)
})

it('編輯被拒絕的專案時，換負責人仍不能重送，切回一般任務後可儲存', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  const original = fetchMock.getMockImplementation()!
  state.directory.employees.push({ id: '9633', name: '另一位負責人' })
  state.directory.projects[0].members.push(...state.directory.employees)
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'PATCH') return original(url, init)
    const body = JSON.parse(String(init.body))
    if (body.project_id) return Response.json({ code: 'INVALID_PROJECT' }, { status: 422 })
    return response({ ...state.row, revision: 2, assignee_id: String(body.assignee_id) })
  })
  await render(manager)
  await click(title)
  await fill('kind', 'project')
  await fill('projectId', options.projects[0].id)
  await click('儲存')
  await fill('assigneeId', '9633')
  expect(dialogButton('儲存').disabled).toBe(true)
  await fill('kind', 'general')
  expect(dialogButton('儲存').disabled).toBe(false)
  await click('儲存')
  const patches = fetchMock.mock.calls.filter(([, init]) => init.method === 'PATCH')
  expect(patches.map(([, init]) => JSON.parse(String(init.body)).project_id)).toEqual([Number(options.projects[0].id), null])
})

it('合併同一位員工重新送審又被退回的任務，舊原因只能複製，儲存採用本輪原因', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  const submission = (id: string, opinion: string) => ({
    id,
    description: '成果 ' + id,
    assignee_id: String(employee.id),
    submitted_at: '2026-11-14T07:00:00Z',
    review: { outcome: 'returned', reviewer_id: String(manager.id), reviewed_at: '2026-11-14T10:00:00Z', opinion },
  })
  const first = submission('108', '第一版原因')
  Object.assign(state.row, { revision: 4, status: 'returned', return_reason: '第一版原因', submissions: [first] })
  await render(manager)
  await click(title)
  await fill('reason', '只給成果 108 的草稿')
  Object.assign(state.row, { revision: 6, return_reason: '新一輪原因', submissions: [submission('109', '新一輪原因'), first] })
  await focusPage()
  await click('載入新版並保留草稿')
  expect(document.querySelector<HTMLTextAreaElement>('[name=reason]')?.value).toBe('新一輪原因')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('只給成果 108 的草稿')
  await fill('description', '保留任務說明')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({ revision: 6, reason: '新一輪原因', description: '保留任務說明' })
  expect(patch?.[1].body).not.toContain('只給成果 108 的草稿')
})

it('審核途中任務離開清單又重現，重開同一份成果不能再送出相反決定', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  let finish!: (value: Response) => void
  const review = new Promise<Response>((resolve) => {
    finish = resolve
  })
  const other = { ...state.row, id: '7576', title: '仍可處理的另一筆成果' }
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method === 'PUT') return review
    if (url.includes('/options')) return original(url, init)
    return response(state.removed ? [other] : [state.row, other])
  })
  await render(manager)
  await click(title)
  await click('審核通過')
  await click('確認通過')
  state.removed = true
  await focusPage()
  await click('關閉')
  await click(other.title)
  expect(dialogButton('審核通過').disabled).toBe(false)
  await click('關閉')
  state.removed = false
  await focusPage()
  await click(title)
  expect(dialogButton('退回修改').disabled).toBe(true)
  expect(dialogButton('審核通過').disabled).toBe(true)
  expect(document.querySelector<HTMLTextAreaElement>('[name=opinion]')?.readOnly).toBe(true)
  await click('退回修改')
  await act(async () => finish(response(null, 422)))
  expect(dialogButton('退回修改').disabled).toBe(false)
  const writes = fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')
  expect(writes).toHaveLength(1)
  await fill('opinion', '修正後再提交')
  await click('退回修改')
  expect(dialogButton('確認退回').disabled).toBe(false)
})

it('新版已採用先前被拒的負責人，合併後可單獨儲存說明', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  state.directory.employees.push({ id: '8851', name: '候選乙' })
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'PATCH') return original(url, init)
    if (state.row.revision === 1) return Response.json({ code: 'INVALID_ASSIGNEE' }, { status: 422 })
    return response({ ...state.row, revision: 3 })
  })
  await render(manager)
  await click(title)
  await fill('assigneeId', '8851')
  await click('儲存')
  expect(dialogButton('儲存').disabled).toBe(true)
  Object.assign(state.row, { revision: 2, assignee_id: '8851', assignee_name: '候選乙' })
  await focusPage()
  await click('載入新版並保留草稿')
  await fill('description', '新版補充')
  expect(dialogButton('儲存').disabled).toBe(false)
  expect(document.querySelector('[name=assigneeId]')?.getAttribute('aria-invalid')).toBe('false')
  await click('儲存')
  const patches = fetchMock.mock.calls.filter(([, init]) => init.method === 'PATCH')
  expect(patches).toHaveLength(2)
  expect(JSON.parse(String(patches[1][1].body))).toMatchObject({ assignee_id: 8851, revision: 2, description: '新版補充' })
})

it('待審任務合併後才收到成員異動，復原新版指派並保留其他草稿', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage()
  state.directory.projects.push({ ...options.projects[0], id: '55', name: '共用計畫' })
  await render(manager)
  await click(title)
  await fill('projectId', '55')
  await fill('description', '草稿說明')
  const original = fetchMock.getMockImplementation()!
  let finish!: (value: Response) => void
  const directory = new Promise<Response>((resolve) => {
    finish = resolve
  })
  fetchMock.mockImplementation(async (url, init) => (url.includes('task_id=') ? directory : original(url, init)))
  state.directory.projects[1].members = []
  state.row.revision++
  await focusPage()
  await click('載入新版並保留草稿')
  expect(dialogButton('儲存').disabled).toBe(true)
  await act(async () => finish(response(state.directory)))
  const assignee = document.querySelector<HTMLSelectElement>('[name=assigneeId]')!
  expect(assignee.disabled).toBe(true)
  expect(assignee.value).toBe(String(manager.id))
  expect(assignee.getAttribute('aria-invalid')).toBe('false')
  expect(document.querySelector<HTMLSelectElement>('[name=projectId]')?.value).toBe(options.projects[0].id)
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({
    revision: 2,
    assignee_id: manager.id,
    project_id: Number(options.projects[0].id),
    description: '草稿說明',
  })
})

it('送審回應遺失且任務離開清單，同時提示核對結果與存取異動，保留草稿並阻止重送', async () => {
  const { click, state, fetchMock } = await openSubmission()
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'POST') return original(url, init)
    state.removed = true
    throw new TypeError('response lost')
  })
  await click('送出審核')
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('無法確認')
  expect(dialog.textContent).toContain('無法存取')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('我的成果草稿')
  expect(dialogButton('送出審核').disabled).toBe(true)
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
})

it('合併待審任務使用新版指派候選，保留新負責人剛取得資格的草稿選擇', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  state.directory.projects.push({ ...options.projects[0], id: '55', name: '草稿目的地', members: [] })
  await render(manager)
  await click(title)
  await fill('kind', 'project')
  await fill('projectId', '55')
  await fill('description', '尚未儲存的說明')
  state.directory.projects[1].members = [{ id: String(manager.id), name: manager.name }]
  Object.assign(state.row, {
    revision: 2,
    kind: 'project',
    project_id: options.projects[0].id,
    project_name: options.projects[0].name,
    assignee_id: String(manager.id),
    assignee_name: manager.name,
    status: 'pending_review',
    submissions: [
      { id: '96', description: '新版成果', assignee_id: String(manager.id), submitted_at: '2026-12-10T07:00:00Z', review: null },
    ],
  })
  await focusPage()
  await click('載入新版並保留草稿')
  expect(document.querySelector<HTMLSelectElement>('[name=projectId]')?.value).toBe('55')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({
    project_id: 55,
    assignee_id: manager.id,
    revision: 2,
    description: '尚未儲存的說明',
  })
})

it('送審草稿遇到上一頁先確認，留在原頁保留附件，明確放棄後才完成返回', async () => {
  const { render, navigate, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'in_progress', can_manage: false })
  await render(employee)
  await navigate('/tasks?task=' + sample.id)
  await click('提交任務成果')
  await fill('description', '保留送審說明')
  await chooseImage()
  await navigate(-1)
  await click('繼續編輯')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('保留送審說明')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('first.png')
  await navigate(-1)
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await navigate(1)
  await click('提交任務成果')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('')
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
})

it('同一份成果重開後收到先前請求的 403，提示權限錯誤，未影響另一筆', async () => {
  const { render, click, state, fetchMock } = pendingPage('/tasks?review=pending')
  let finish!: (value: Response) => void
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve
  })
  const other = { ...state.row, id: '7654', title: '其他待審任務' }
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method === 'PUT') return delayed
    if (url.includes('/options')) return response(options)
    return response(state.removed ? [other] : [state.row, other])
  })
  await render(manager)
  await click(title)
  await click('審核通過')
  await click('確認通過')
  state.removed = true
  await focusPage()
  await click('關閉')
  state.removed = false
  await focusPage()
  await click(title)
  expect(dialogButton('審核通過').disabled).toBe(true)
  await act(async () => finish(response(null, 403)))
  const notice = () => document.querySelector('[role=dialog] [role=alert]')?.textContent
  expect(notice()).toContain('權限')
  expect(dialogButton('審核通過').disabled).toBe(false)
  await click('關閉')
  await click(other.title)
  expect(notice()).toBeUndefined()
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1)
})

it('新版名單剛加入待審負責人，保留草稿目的地並核對儲存內容', async () => {
  const { render, click, fill, state, fetchMock } = managerPage()
  state.directory.projects.push({ ...options.projects[0], id: '55', name: '草稿目的地', members: [] })
  await render(manager)
  await click(title)
  await fill('kind', 'project')
  await fill('projectId', '55')
  await fill('description', '草稿內容')
  state.directory.projects[1].members = [{ id: String(manager.id), name: manager.name }]
  Object.assign(state.row, {
    revision: 2,
    kind: 'project',
    project_id: options.projects[0].id,
    project_name: options.projects[0].name,
    assignee_id: String(manager.id),
    assignee_name: manager.name,
    status: 'pending_review',
    submissions: [
      { id: '96', description: '新版成果', assignee_id: String(manager.id), submitted_at: '2026-12-10T07:00:00Z', review: null },
    ],
  })
  await focusPage()
  await click('載入新版並保留草稿')
  expect(document.querySelector<HTMLSelectElement>('[name=projectId]')?.value).toBe('55')
  await click('儲存')
  const patch = fetchMock.mock.calls.find(([, init]) => init.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1].body))).toMatchObject({
    project_id: 55,
    assignee_id: manager.id,
    revision: 2,
    description: '草稿內容',
  })
})

it('任務編輯按下一頁，繼續編輯保留草稿，明確放棄後才切換清單', async () => {
  const { render, navigate, click, fill, fetchMock } = managerPage()
  await render(manager)
  await navigate('/tasks?review=pending')
  await navigate(-1)
  await click(title)
  await fill('description', '任務編輯草稿')
  await navigate(1)
  await click('繼續編輯')
  expect(document.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('任務編輯草稿')
  await navigate(1)
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(document.querySelector('h1')?.textContent).toContain('待審核成果')
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'PATCH')).toBe(false)
})

it('審核意見遇到上一頁會要求確認，繼續填寫能保留原文，放棄後才離開', async () => {
  const { render, navigate, click, fill, fetchMock } = pendingPage()
  await render(manager)
  await navigate('/tasks?review=pending')
  await click(title)
  await fill('opinion', '尚未完成的意見')
  await navigate(-1)
  await click('繼續編輯')
  expect(document.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('尚未完成的意見')
  await navigate(-1)
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(document.querySelector('h1')?.textContent).not.toContain('待審核成果')
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'PUT')).toBe(false)
})

it('重開相同成果後收到通過結果，顯示成功而非無法審核，且只寫入一次', async () => {
  const { render, click, state, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  let finish!: (value: Response) => void
  const request = new Promise<Response>((resolve) => {
    finish = resolve
  })
  fetchMock.mockImplementation(async (url, init) => (init.method === 'PUT' ? request : original(url, init)))
  await render(manager)
  await click(title)
  await click('審核通過')
  await click('確認通過')
  state.removed = true
  await focusPage()
  await click('關閉')
  state.removed = false
  await focusPage()
  await click(title)
  expect(dialogButton('審核通過').disabled).toBe(true)
  state.row.status = 'completed'
  state.row.revision++
  state.row.submissions[0].review = {
    outcome: 'approved',
    reviewer_id: String(manager.id),
    reviewed_at: '2026-12-18T09:00:00Z',
    opinion: '已確認',
  }
  await act(async () => finish(response(state.row)))
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('審核已通過')
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1)
})

it('送審處理中按上一頁，回應中斷後先顯示核對提示和現況，不隱藏草稿或再送出', async () => {
  const { render, navigate, click, fill, state, fetchMock } = managerPage()
  Object.assign(state.row, { status: 'in_progress', can_manage: false })
  const original = fetchMock.getMockImplementation()!
  let finish!: (value: Response) => void
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve
  })
  fetchMock.mockImplementation(async (url, init) => (init.method === 'POST' ? delayed : original(url, init)))
  await render(employee)
  await navigate('/tasks?task=' + sample.id)
  await click('提交任務成果')
  await fill('description', '成果文字')
  await click('送出審核')
  await navigate(-1)
  Object.assign(state.row, { status: 'pending_review', revision: 2 })
  await act(async () => finish(response(null, 503)))
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.querySelector('form')?.hasAttribute('inert')).toBe(false)
  expect(dialog.querySelector('[role=alert]')?.textContent).toContain('無法確認')
  expect(dialog.querySelector('[role=alert]')?.textContent).toContain('待審核')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('成果文字')
  expect(dialogButton('送出審核').disabled).toBe(true)
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
  await navigate(-1)
  await click('繼續編輯')
  expect(dialog.querySelector('[role=alert]')?.textContent).toContain('無法確認')
})

it('同一筆任務已換成果，前一輪通過的延遲回應不得蓋掉新版意見', async () => {
  const { render, click, fill, state, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  const approved = structuredClone(state.row)
  let finish!: (value: Response) => void
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve
  })
  fetchMock.mockImplementation(async (url, init) => (init.method === 'PUT' ? delayed : original(url, init)))
  await render(manager)
  await click(title)
  await click('審核通過')
  await click('確認通過')
  state.removed = true
  await focusPage()
  await click('關閉')
  state.removed = false
  state.row.revision = 4
  state.row.submissions[0].id = '754'
  state.row.submissions[0].description = '同筆任務的另一輪'
  await focusPage()
  await click(title)
  await fill('opinion', '第二輪意見')
  await act(async () => finish(response({ ...approved, status: 'completed', revision: 2 })))
  const dialog = document.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('同筆任務的另一輪')
  expect(dialog.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('第二輪意見')
  expect(dialogButton('審核通過').disabled).toBe(false)
})

it('新增任務的確認視窗按上一頁可留下草稿，沒有修改時直接離開', async () => {
  const { render, navigate, click, fill, fetchMock } = managerPage()
  await render(manager)
  await navigate('/tasks?review=pending')
  await navigate('/tasks')
  await click('新增任務')
  await fill('title', '建立前的草稿')
  await fill('assigneeId', String(employee.id))
  await click('建立')
  await navigate(-1)
  await click('繼續編輯')
  await click('取消')
  expect(document.querySelector<HTMLInputElement>('[name=title]')?.value).toBe('建立前的草稿')
  await click('取消')
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()
  await click(title)
  await navigate(-1)
  expect(document.querySelector('[role=dialog]')).toBeNull()
  expect(document.querySelector('h1')?.textContent).toContain('待審核成果')
  expect(fetchMock.mock.calls.some(([, init]) => init.method === 'POST')).toBe(false)
})

it('同一清單切換網址後放棄編輯會關閉視窗，下一份草稿仍有導覽保護', async () => {
  const { render, click, fill, navigate } = managerPage()
  await render(manager)
  await navigate('/tasks?view=mine')
  await click(title)
  await fill('title', '要放棄的草稿')
  await navigate(-1)
  await click('放棄')
  expect(document.querySelector('[role=dialog]')).toBeNull()

  await click(title)
  expect(document.querySelector<HTMLInputElement>('[name=title]')?.value).toBe(title)
  await fill('title', '第二份草稿')
  await navigate('/tasks?review=pending')
  await click('繼續編輯')
  expect(document.querySelector<HTMLInputElement>('[name=title]')?.value).toBe('第二份草稿')
})

it('部門沒有員工時仍可先選所屬專案，再指派給專案成員', async () => {
  const { render, click, fill, state } = managerPage()
  state.directory.employees = []
  const project = state.directory.projects[0]
  await render(manager)
  await click('新增任務')
  await fill('title', '跨部門支援')
  await fill('kind', 'project')
  const projects = document.querySelector<HTMLSelectElement>('[name=projectId]')!
  expect(projects.options[1].disabled).toBe(false)
  await fill('projectId', project.id)
  await fill('assigneeId', project.members[0].id)
  await click('建立')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain(project.members[0].name)
})

it('專案頁新增任務只列專案成員，排除同部門非成員', async () => {
  const project = options.projects[0]
  const { render, click, state } = managerPage('/tasks', project.id)
  state.removed = true
  await render(manager)
  await click('新增任務')
  const assignee = document.querySelector<HTMLSelectElement>('[name=assigneeId]')!
  expect(Array.from(assignee.options, (option) => option.value)).toEqual(['', String(manager.id)])
})

it('切換專案後，原負責人即使同部門也必須是新專案成員', async () => {
  const { render, click, fill, state } = managerPage()
  state.directory.projects[0].members.push(options.employees[0])
  state.directory.projects.push({ id: '55', name: '其他計畫', members: [] })
  await render(manager)
  await click(title)
  await fill('kind', 'project')
  await fill('projectId', state.directory.projects[0].id)
  await fill('assigneeId', String(employee.id))
  const assignee = document.querySelector<HTMLSelectElement>('[name=assigneeId]')!
  expect(assignee.value).toBe(String(employee.id))
  const projects = document.querySelector<HTMLSelectElement>('[name=projectId]')!
  expect(projects.options[2].disabled).toBe(false)
  await fill('projectId', '55')
  expect(projects.value).toBe('55')
  expect(assignee.value).toBe('')
  expect(assignee.textContent).not.toContain(employee.name)
})

it('清單重讀時即使仍有管理權，也會從待審核成果移除封存任務，解除封存後恢復', async () => {
  const { render, state } = pendingPage('/tasks?review=pending')
  await render(manager)
  const rows = () => document.querySelector('tbody')?.textContent ?? ''
  expect(rows()).toContain(title)
  state.row.project_archived = true
  await focusPage()
  expect(rows()).not.toContain(title)
  state.row.project_archived = false
  await focusPage()
  expect(rows()).toContain(title)
})

function delayedStart() {
  const other = { ...sample, id: '7779', title: '另一筆待執行任務' }
  const page = managerPage('/tasks?task=' + other.id)
  let finish!: (value: Response) => void
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve
  })
  page.fetchMock.mockImplementation(async (_url, init) => (init.method === 'PUT' ? delayed : response([page.state.row, other])))
  return { ...page, finish, other }
}

it('從任務連結返回另一筆任務，先前的開始執行不會鎖住新視窗或顯示錯誤', async () => {
  const { render, click, navigate, finish, other } = delayedStart()
  await render(employee)
  await navigate('/tasks?task=' + sample.id)
  await click('開始執行')
  await navigate(-1)
  const dialog = () => document.querySelector('[role=dialog]')!
  expect(dialog().textContent).toContain(other.title)
  expect(dialogButton('關閉').disabled).toBe(false)
  expect(dialogButton('開始執行').disabled).toBe(false)
  await act(async () => finish(response(null, 409)))
  expect(dialog().textContent).toContain(other.title)
  expect(dialog().querySelector('[role=alert]')).toBeNull()
})

it('開始執行尚未回覆時從清單重開同一筆任務，不能重送，失敗後可重試', async () => {
  const { render, click, navigate, fetchMock, finish } = delayedStart()
  await render(employee)
  await navigate('/tasks?task=' + sample.id)
  await click('開始執行')
  await navigate('/tasks')
  await click(title)
  await click('開始執行')
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1)
  expect(dialogButton('開始執行').disabled).toBe(true)
  await act(async () => finish(response(null, 409)))
  expect(dialogButton('開始執行').disabled).toBe(false)
  expect(document.querySelector('[role=dialog] [role=alert]')?.textContent).toContain('已變更')
})

it('送審時失去任務存取權，隱藏原始任務和退回原因，保留員工草稿及附件', async () => {
  const { render, click, state, fill } = managerPage()
  Object.assign(state.row, { status: 'returned', can_manage: false, description: '原任務說明', return_reason: '原退回意見' })
  await render(employee)
  await click(title)
  await click('重新提交成果')
  await fill('description', '員工自己的草稿')
  await chooseImage()
  const dialog = () => document.querySelector('[role=dialog]')!
  expect(dialog().textContent).toContain('原退回意見')
  state.removed = true
  await focusPage()
  expect(dialog().textContent).toContain('無法存取')
  expect(dialog().textContent).not.toContain(title)
  expect(dialog().textContent).not.toContain(employee.name)
  expect(dialog().textContent).not.toContain('原任務說明')
  expect(dialog().textContent).not.toContain('原退回意見')

  state.listDown = true
  await focusPage()
  expect(dialog().textContent).not.toContain('原任務說明')
  expect(dialog().textContent).not.toContain('原退回意見')
  expect(dialog().querySelector<HTMLTextAreaElement>('[name=description]')?.value).toBe('員工自己的草稿')
  expect(dialog().textContent).toContain('first.png')
  expect(dialogButton('送出審核').disabled).toBe(true)
})

it('任務部門和登入資料一樣忽略前後空白和大小寫，主管可看到同部門指派給另一主管的任務', async () => {
  const { render, state } = managerPage()
  Object.assign(state.row, {
    department: '  ' + manager.department!.toUpperCase() + '  ',
    kind: 'project',
    project_id: options.projects[0].id,
    project_name: options.projects[0].name,
    assignee_id: '9811',
    assignee_name: '其他主管',
    can_manage: false,
  })
  await render(manager)
  expect(document.querySelector('tbody')?.textContent).toContain(title)
  expect(document.querySelector('tbody [aria-label^=刪除]')).toBeNull()
})

it('主管填寫審核意見後開啟附件，保留意見和離頁保護', async () => {
  const { render, click, fill, fetchMock } = pendingPage('/tasks?review=pending')
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) =>
    url.endsWith('/download') ? response({ url: 'https://files.example.test/result' }) : original(url, init),
  )
  const open = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await render(manager)
  await click(title)
  await fill('opinion', '核對附件中')
  await click('draft.pdf')
  expect(open.mock.instances[0]).toMatchObject({ target: '_blank', rel: 'noreferrer' })
  expect(document.querySelector<HTMLTextAreaElement>('[name=opinion]')?.value).toBe('核對附件中')
  await click('關閉')
  expect(document.querySelector('[role=dialog]')?.textContent).toContain('放棄審核意見')
})

it('開始執行後略過自己發出的異動通知，其他清單發出的通知仍會重新讀取', async () => {
  const channels = new Set<ChangesChannel>()
  class ChangesChannel {
    onmessage?: (event: MessageEvent) => void
    constructor() {
      channels.add(this)
    }
    postMessage(data: unknown) {
      for (const channel of channels) {
        if (channel !== this) channel.onmessage?.(new MessageEvent('message', { data }))
      }
    }
    close() {
      channels.delete(this)
    }
  }
  vi.stubGlobal('BroadcastChannel', ChangesChannel)
  const { render, click, state, fetchMock } = managerPage()
  state.row.can_manage = false
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation(async (url, init) => {
    if (init.method !== 'PUT') return original(url, init)
    Object.assign(state.row, { status: 'in_progress', revision: 2 })
    return response(state.row)
  })
  await render(employee)
  await click(title)
  await click('開始執行')
  expect(dialogButton('提交任務成果').disabled).toBe(false)
  const reads = () => fetchMock.mock.calls.filter(([, init]) => init.method === 'GET')
  expect(reads()).toHaveLength(1)
  const other = new ChangesChannel()
  state.row.title = '另一個分頁修改的任務'
  await act(async () => other.postMessage('other'))
  other.close()
  expect(reads()).toHaveLength(2)
  expect(document.querySelector('[role=dialog]')?.textContent).toContain(state.row.title)
})
