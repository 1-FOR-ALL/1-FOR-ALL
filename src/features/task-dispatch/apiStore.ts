import { readApiSession } from '../../auth/apiSession'
import { ApiError } from '../../lib/api/client'
import { validateTaskDraft, type TaskActionResult } from './actions'
import { openTaskChangesChannel } from './indexedTaskStorage'
import { ARCHIVED_TASK_NOTICE } from './directory'
import type { Task, TaskSnapshot } from './model'
import type { TaskState } from './storage'
import { fetchTasks, sendTask, taskOptions, type TaskRequest } from './taskApi'

function accessDenied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403)
}

function failure(error: unknown, action: TaskRequest['action']): Extract<TaskActionResult, { ok: false }> {
  if (error instanceof ApiError) {
    if (error.status === 409 || error.status === 404) {
      return { ok: false, code: 'stale', message: '任務或專案已變更，請確認最新資料後再操作。' }
    }
    if (accessDenied(error)) {
      return { ok: false, code: 'permission', message: '登入狀態或任務權限已變更，請重新確認。' }
    }
    if (error.code === 'INVALID_ASSIGNEE')
      return { ok: false, code: 'validation', field: 'assigneeId', message: '負責人已不在可指派名單，請重新選擇。' }
    if (error.code === 'INVALID_PROJECT') return { ok: false, code: 'validation', field: 'projectId', message: '請選擇可指派的專案。' }
    if (error.status === 413 || error.status === 415)
      return { ok: false, code: 'validation', field: 'attachment', message: '附件格式或大小不符，請重新選擇。' }
    if (error.status === 400 || error.status === 422) {
      if (action === 'review') {
        return { ok: false, code: 'validation', field: 'opinion', message: '請檢查審核意見或退回原因，修改後再送出。' }
      }
      if (action === 'submit') return { ok: false, code: 'validation', message: '請檢查成果說明與附件後再送審。' }
      return { ok: false, code: 'validation', message: '請確認任務欄位、負責人與狀態是否正確。' }
    }
  }
  return { ok: false, code: 'storage', message: '無法確認儲存結果，請重新讀取任務後確認。' }
}

export function createApiTaskStore(actor: NonNullable<TaskSnapshot['actor']>, projectId?: string) {
  // 同一分頁可能有多份清單。只排除已套用寫入結果的這一份，其他清單仍需更新。
  const changeSource = globalThis.crypto?.randomUUID?.()
  const listeners = new Set<() => void>()
  const empty: TaskSnapshot = { version: 1, tasks: [], actor }
  let state: TaskState = { snapshot: empty, readOnly: true, error: '' }
  let generation = 0
  let loading: AbortController | undefined
  let pendingListWrites: Map<string, Task | null> | undefined

  // 清單和寫入可能以任意順序回來。只合併本次讀取期間儲存的任務，保留其他任務及較新的版本。
  function applyWrite(tasks: Task[], id: string, saved: Task | null) {
    const index = tasks.findIndex((task) => task.id === id)
    // 封存或管理權限異動不一定會增加任務版本。同版時以清單回傳的權限為準。
    if (saved && index >= 0 && tasks[index].revision >= saved.revision) return
    if (!saved || (projectId && saved.projectId !== projectId)) {
      if (index >= 0) tasks.splice(index, 1)
    } else if (index < 0) {
      tasks.unshift(saved)
    } else {
      tasks[index] = saved
    }
  }

  function publish(next: TaskState) {
    state = next
    listeners.forEach((listener) => listener())
  }

  function cancelRead() {
    generation++
    pendingListWrites = undefined
    loading?.abort()
  }

  async function loadDirectory(department: NonNullable<typeof actor.department>, signal: AbortSignal) {
    try {
      return await taskOptions(department, undefined, signal)
    } catch (error) {
      // 清單可能仍在載入，或暫時離線。明確拒絕存取時，兩份快照都不能再顯示舊名單。
      if (!signal.aborted && accessDenied(error)) {
        const hidden = { employees: [], projects: [] }
        publish({
          ...state,
          snapshot: { ...state.snapshot, options: hidden },
          lastSnapshot: state.lastSnapshot && { ...state.lastSnapshot, options: hidden },
          optionsError: '已無權讀取負責人與專案，請重新確認權限。',
        })
      }
      return undefined
    }
  }

  async function reload() {
    cancelRead()
    const writes = new Map<string, Task | null>()
    pendingListWrites = writes
    loading = new AbortController()
    const { signal } = loading
    try {
      if (readApiSession()?.user.id !== actor.id) throw new ApiError(401, '登入狀態已變更')
      const department = actor.role === 'manager' ? actor.department : null
      // 清單與名單並行讀取。從刷新開始即停用新增，避免清單較慢時仍用舊名單送出。
      if (department) publish({ ...state, optionsLoading: true })
      const list = fetchTasks(projectId, signal)
      const directory = department ? loadDirectory(department, signal) : undefined
      const tasks = await list
      if (signal.aborted) return
      pendingListWrites = undefined
      for (const [id, saved] of writes) applyWrite(tasks, id, saved)
      // 清單先開放檢視與操作。保留舊選項供草稿顯示，更新完成前禁止新增。
      publish({
        snapshot: { version: 1, tasks, actor, options: state.lastSnapshot?.options ?? state.snapshot.options },
        readOnly: false,
        error: '',
        optionsLoading: Boolean(directory),
      })
      if (!directory) return
      const options = await directory
      if (signal.aborted) return
      publish({
        ...state,
        snapshot: options ? { ...state.snapshot, options } : state.snapshot,
        optionsLoading: false,
        optionsError: options ? '' : '無法讀取負責人與專案，請重新讀取後再新增任務。',
      })
    } catch (error) {
      if (signal.aborted) return
      pendingListWrites = undefined
      // 背景更新暫時失敗時保留同一位使用者的畫面與草稿，所有寫入先暫停。
      const lastSnapshot =
        accessDenied(error) || readApiSession()?.user.id !== actor.id
          ? undefined
          : (state.lastSnapshot ?? (state.snapshot !== empty ? state.snapshot : undefined))
      publish({ snapshot: empty, lastSnapshot, readOnly: true, error: '無法讀取伺服器任務資料，請重新讀取。' })
    }
  }

  async function execute(request: TaskRequest, signal?: AbortSignal): Promise<TaskActionResult> {
    if (state.readOnly || signal?.aborted) return { ok: false, code: 'unreadable', message: '請重新讀取任務資料。' }
    let reviewSubmissionId: string | null = null
    if (request.action === 'create') {
      if (state.optionsLoading) return { ok: false, code: 'validation', message: '正在讀取負責人與專案。' }
      if (state.optionsError) return { ok: false, code: 'validation', message: state.optionsError }
      if (actor.role !== 'manager' || !actor.department || !state.snapshot.options) {
        return { ok: false, code: 'unreadable', message: '請先載入負責人與專案。' }
      }
      const result = validateTaskDraft(request.draft, actor.department, undefined, state.snapshot.options)
      if (!result.ok) return result
    } else {
      const task = state.snapshot.tasks.find((item) => item.id === request.target.id)
      if (!task || task.revision !== request.target.revision) return { ok: false, code: 'stale', message: '任務已更新，請重新開啟後操作。' }
      if (task.remote?.archived) return { ok: false, code: 'permission', message: ARCHIVED_TASK_NOTICE }
      if (request.action === 'review') reviewSubmissionId = task.pendingSubmissionId
      const assigneeAction = request.action === 'start' || request.action === 'submit'
      if (assigneeAction ? task.assigneeId !== actor.id : !task.remote?.canManage) {
        return { ok: false, code: 'permission', message: '你已無權執行這項操作。' }
      }
    }
    const beforeWrite = generation
    try {
      const saved = await sendTask(request, actor.id, signal)
      const taskId = saved?.id ?? ('target' in request ? request.target.id : '')
      // 寫入期間可能已有其他分頁觸發重讀。新版清單優先，讀取仍在進行或無法判斷時再與伺服器核對。
      if (beforeWrite !== generation) {
        const latest = state.snapshot.tasks.find((item) => item.id === taskId)
        if (!saved || !latest || latest.revision < saved.revision) await reload()
      } else {
        generation++
        pendingListWrites?.set(taskId, saved)
        const snapshot = state.snapshot
        const tasks = [...snapshot.tasks]
        applyWrite(tasks, taskId, saved)
        publish({ ...state, snapshot: { ...snapshot, tasks } })
      }
      const channel = openTaskChangesChannel()
      try {
        channel?.postMessage(changeSource ?? null)
      } catch {
        // 異動已儲存，其他分頁也會在取得焦點時重新讀取。
      } finally {
        channel?.close()
      }
      return { ok: true, taskId }
    } catch (error) {
      const result = failure(error, request.action)
      if (request.action === 'create' && !signal?.aborted && (result.field === 'assigneeId' || result.field === 'projectId')) {
        void reload()
        return result
      }
      // 新增沒有 revision 可阻擋重送。回應中斷時不能把同一份草稿當成建立失敗再送一次。
      const rejected = error instanceof ApiError && error.status >= 400 && error.status < 500
      if (request.action === 'create' && result.code === 'storage' && !rejected) {
        if (!signal?.aborted) void reload()
        return { ok: false, code: 'unconfirmed', message: '無法確認任務是否已建立。請先到任務清單核對名稱與負責人，避免重複指派。' }
      }
      if (!signal?.aborted && (result.code === 'stale' || result.code === 'permission' || result.code === 'storage')) await reload()
      if (result.code !== 'storage' || rejected) return result
      if (request.action === 'submit') {
        return { ok: false, code: 'unconfirmed', message: '無法確認本次送審結果。請先到任務詳情核對最新成果，避免重複送審。' }
      }
      if (request.action === 'review') {
        // 審核後任務會離開待審清單。只核對同一份成果的伺服器紀錄，不推斷是哪次請求完成的。
        const latest = state.snapshot.tasks.find((task) => task.id === request.target.id)
        const review = latest?.submissions.find((item) => item.id === reviewSubmissionId)?.review
        const notice = review
          ? `最新紀錄顯示這份成果已${review.outcome === 'approved' ? '通過' : '退回'}。請核對審核意見。`
          : '請先核對任務狀態與審核紀錄，避免重複審核。'
        return { ok: false, code: 'unconfirmed', message: '無法確認本次審核結果。' + notice }
      }
      return result
    }
  }

  return {
    changeSource,
    getState: () => state,
    reload,
    cancelRead,
    execute,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type ApiTaskStore = ReturnType<typeof createApiTaskStore>
