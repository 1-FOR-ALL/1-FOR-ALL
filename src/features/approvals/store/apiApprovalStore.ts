import type { ConvertedRequest } from '../api/approvalDto'
import * as approvalsApi from '../api/approvalsApi'
import { failureOf, NOT_FOUND_MESSAGE, type Box } from '../api/approvalsApi'
import type { ApprovalRequest, Attachment, DraftFields, FormType, Stage, WorkflowAction } from '../domain/types'
import { applyAction } from '../domain/workflow'
import type { ApprovalStore, DispatchResult } from './approvalStore'
import { getAttachmentFile } from './attachmentFiles'
import { getPendingCountStore } from './pendingCount'
import { forgetNames, rememberNames } from './personNames'

/**
 * 後端模式（設定了 VITE_API_BASE_URL）的簽核資料：
 * - 以 GET /api/approvals?box=mine|pending|reviewed 讀取登入者的三份清單，依 id 合併成一份；
 *   首頁、我的申請、待簽核頁沿用 domain/selectors 從這份清單篩出各自的資料。
 * - 不讀寫 localStorage、IndexedDB，也不載入示範資料。
 * - 換人登入（setViewer）時先清空，再讀新登入者的清單；上一位的回應晚到時丟棄。
 * - 網址直接開啟、不在清單裡的申請，以 GET /api/approvals/:id 補讀（loadRequest）。
 */

/** store 用到的 API 函式；測試時換成假的 */
export type ApprovalsApi = Pick<
  typeof approvalsApi,
  | 'fetchBox'
  | 'fetchRequest'
  | 'reviewRequest'
  | 'withdrawRequest'
  | 'createDraft'
  | 'updateDraft'
  | 'submitRequest'
  | 'uploadAttachment'
  | 'deleteAttachment'
>

export interface ApiStoreOptions {
  /** 核准、退回、駁回、撤回成功後呼叫（重新讀取側欄紅點） */
  onReviewed?: () => void
  /** 表單選取、還沒上傳的附件檔案；預設讀 attachmentFiles */
  fileOf?: (attachmentId: string) => File | undefined
}

/** 送出途中失敗、草稿已存好時的訊息前綴（見 approval-backend 規格的 Partial failure while submitting） */
export const SAVED_NOT_SUBMITTED = '已存成草稿，尚未送出：'
/** 存草稿時草稿已存好、但有附件沒有上傳成功 */
export const SAVED_WITHOUT_ALL_FILES = '已存成草稿，有附件沒有上傳成功：'

const sameStages = (a: readonly Stage[], b: readonly Stage[]) =>
  a.length === b.length && a.every((stage, index) => stage.name === b[index].name && stage.approverId === b[index].approverId)

/** 和後端目前的內容比較，只留下有改的欄位（PATCH 只送有改的） */
function changedFields(current: ApprovalRequest, fields: DraftFields): Partial<approvalsApi.DraftBody> {
  const changes: Partial<approvalsApi.DraftBody> = {}
  if (fields.formType && fields.formType !== current.formType) changes.formType = fields.formType
  if (fields.subject.trim() !== current.subject) changes.subject = fields.subject.trim()
  if (fields.description.trim() !== current.description) changes.description = fields.description.trim()
  if (!sameStages(fields.stages, current.stages)) changes.stages = fields.stages
  return changes
}

/** idle：還沒有登入者；loading：第一次讀取中；ready：讀到了；error：第一次讀取失敗（之後重新讀取失敗時保留已顯示的資料） */
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

/** 單筆補讀的結果 */
export type RequestLoad = 'found' | 'notFound' | 'error'

export interface ApiApprovalStore extends ApprovalStore {
  /** 目前登入者；null 代表登出。換人時清空清單並重新讀取 */
  setViewer(userId: number | null): void
  /** 目前清單屬於哪一位登入者 */
  getViewer(): number | null
  getStatus(): LoadStatus
  /** 讀取不在清單裡的申請；已在清單裡時直接回傳 found */
  loadRequest(id: string): Promise<RequestLoad>
  /** 單筆補讀的狀態；沒有補讀過時為 undefined */
  requestStatus(id: string): RequestLoad | 'loading' | undefined
}

const boxes: readonly Box[] = ['mine', 'pending', 'reviewed']
const EMPTY: readonly ApprovalRequest[] = []

export function createApiApprovalStore(api: ApprovalsApi = approvalsApi, options: ApiStoreOptions = {}): ApiApprovalStore {
  const fileOf = options.fileOf ?? getAttachmentFile
  const listeners = new Set<() => void>()
  let viewer: number | null = null
  let requests: readonly ApprovalRequest[] = EMPTY
  let status: LoadStatus = 'idle'
  const singles = new Map<string, RequestLoad | 'loading'>()
  /** 每次換人加 1；讀取完成時登入者已換人就丟棄結果 */
  let generation = 0

  function notify() {
    for (const listener of listeners) listener()
  }

  function remember(converted: readonly ConvertedRequest[]) {
    for (const item of converted) rememberNames(item.names)
  }

  /** 把讀到的申請放進清單：同一筆以 revision 較新的為準 */
  function upsert(list: readonly ApprovalRequest[], incoming: readonly ApprovalRequest[]): ApprovalRequest[] {
    const byId = new Map(list.map((item) => [item.id, item]))
    for (const item of incoming) {
      const current = byId.get(item.id)
      if (!current || (item.revision ?? 0) >= (current.revision ?? 0)) byId.set(item.id, item)
    }
    return [...byId.values()]
  }

  async function load(): Promise<void> {
    if (viewer === null) return
    const started = generation
    try {
      const results = await Promise.all(boxes.map((box) => api.fetchBox(box)))
      if (started !== generation) return
      const converted = results.flat()
      remember(converted)
      // 清單以這次讀到的為準；先前單筆補讀、不在任何 box 裡的申請（例如未來關卡才輪到的）保留
      // 讀取期間完成的動作（核准、存草稿等）已放進清單，回應比這次讀到的新；同一筆保留 revision 較新的
      const fetched = upsert(
        EMPTY,
        converted.map((item) => item.request),
      )
      const newer = new Map(requests.map((item) => [item.id, item]))
      const listed = fetched.map((item) => {
        const current = newer.get(item.id)
        return current && (current.revision ?? 0) > (item.revision ?? 0) ? current : item
      })
      const listedIds = new Set(listed.map((item) => item.id))
      const extras = requests.filter((item) => !listedIds.has(item.id) && singles.get(item.id) === 'found')
      requests = [...listed, ...extras]
      status = 'ready'
      notify()
    } catch {
      if (started !== generation) return
      // 第一次就讀不到：顯示錯誤與重新載入；之後重新讀取失敗時保留已顯示的資料
      if (status !== 'ready') {
        status = 'error'
        notify()
      }
    }
  }

  /** 送出一個簽核或撤回動作；草稿、送出由 saveDraft／submit 流程處理 */
  async function send(current: ApprovalRequest, action: WorkflowAction, revision: number): Promise<ConvertedRequest> {
    switch (action.type) {
      case 'approve':
        return api.reviewRequest(current.id, revision, { action: 'approve', comment: action.comment.trim(), notifyApplicant: false })
      case 'return':
      case 'reject':
        return api.reviewRequest(current.id, revision, {
          action: action.type,
          comment: action.comment.trim(),
          notifyApplicant: action.notifyApplicant,
        })
      case 'withdraw':
        return api.withdrawRequest(current.id, revision)
      default:
        throw new Error(`尚未支援的動作：${action.type}`)
    }
  }

  /** 把存好的申請放進清單並通知畫面 */
  function keep(request: ApprovalRequest) {
    requests = upsert(requests, [request])
    notify()
  }

  /**
   * 存草稿、送出、重送：建立（POST）或修改（PATCH，只送有改的欄位）→ 刪除被移除的附件 → 依加入順序上傳新附件 →（送出時）PUT submit。
   * 任何一步失敗就停止。第一步就失敗代表什麼都沒存；之後才失敗則附上已存好的草稿與沒上傳成功的附件。
   */
  async function saveAndSubmit(
    current: ApprovalRequest | null,
    fields: DraftFields,
    submitAfter: boolean,
    revision: number,
  ): Promise<DispatchResult> {
    const started = generation
    const stale = (): DispatchResult => ({ ok: false, error: { message: '' } })

    // 1. 建立或修改草稿
    let draft: ApprovalRequest
    try {
      if (current === null) {
        const body = {
          formType: fields.formType as FormType,
          subject: fields.subject.trim(),
          description: fields.description.trim(),
          stages: fields.stages,
        }
        draft = (await api.createDraft(body)).request
      } else {
        const changes = changedFields(current, fields)
        draft = Object.keys(changes).length > 0 ? (await api.updateDraft(current.id, revision, changes)).request : { ...current, revision }
      }
    } catch (error) {
      const failure = failureOf(error)
      if (started !== generation) return stale()
      if ((failure.kind === 'stale' || failure.kind === 'changed') && current) {
        const latest = await refresh(current.id)
        if (latest) return { ok: false, error: failure.error, latest }
      }
      return { ok: false, error: failure.error }
    }
    if (started !== generation) return stale()

    // 存好之後的失敗：清單放存好的內容，回傳草稿與沒上傳成功的附件
    const partial = (error: unknown, saved: ApprovalRequest, failedAttachments: string[]): DispatchResult => {
      const failure = failureOf(error)
      keep(saved)
      const prefix = submitAfter ? SAVED_NOT_SUBMITTED : SAVED_WITHOUT_ALL_FILES
      // 欄位錯誤的訊息維持原本的原因（例如請填寫內容說明），整頁訊息加上「已存成草稿，尚未送出：」
      const { field, fieldErrors } = failure.error
      const shown = {
        ...failure.error,
        message: prefix + failure.reason,
        ...(fieldErrors || !field ? {} : { fieldErrors: { [field]: failure.error.message } }),
      }
      return { ok: false, error: shown, savedDraft: saved, failedAttachments }
    }

    // 2. 刪除表單上已移除的附件
    const wanted = new Set(fields.attachments.map((attachment) => attachment.id))
    let attachments: Attachment[] = draft.attachments
    for (const attachment of draft.attachments.filter((item) => !wanted.has(item.id))) {
      try {
        await api.deleteAttachment(draft.id, attachment.id)
        attachments = attachments.filter((item) => item.id !== attachment.id)
      } catch (error) {
        return partial(error, { ...draft, attachments }, newAttachments(fields, attachments))
      }
    }

    // 3. 依加入順序上傳新附件（id 不在後端申請裡的）
    const pending = newAttachments(fields, attachments)
    for (const [index, attachmentId] of pending.entries()) {
      try {
        const file = fileOf(attachmentId)
        if (!file) throw new Error('找不到要上傳的檔案')
        attachments = [...attachments, await api.uploadAttachment(draft.id, file)]
      } catch (error) {
        return partial(error, { ...draft, attachments }, pending.slice(index))
      }
    }
    draft = { ...draft, attachments }
    if (started !== generation) return stale()

    // 4. 送出或重送
    if (!submitAfter) {
      keep(draft)
      return { ok: true, request: draft, persisted: true }
    }
    try {
      const submitted = await api.submitRequest(draft.id, draft.revision ?? revision)
      if (started !== generation) return stale()
      remember([submitted])
      keep(submitted.request)
      return { ok: true, request: submitted.request, persisted: true }
    } catch (error) {
      if (started !== generation) return stale()
      return partial(error, draft, [])
    }
  }

  /** 補讀單筆最新內容並放進清單；讀不到時回傳 undefined */
  async function refresh(id: string): Promise<ApprovalRequest | undefined> {
    const started = generation
    try {
      const converted = await api.fetchRequest(id)
      if (started !== generation) return undefined
      remember([converted])
      requests = upsert(requests, [converted.request])
      notify()
      return converted.request
    } catch {
      return undefined
    }
  }

  return {
    getSnapshot: () => requests,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    ready: Promise.resolve(),
    getStatus: () => status,
    getViewer: () => viewer,

    setViewer(userId) {
      if (userId === viewer) return
      generation++
      viewer = userId
      requests = EMPTY
      singles.clear()
      forgetNames()
      status = userId === null ? 'idle' : 'loading'
      notify()
      void load()
    },

    reload: load,

    async loadRequest(id) {
      if (requests.some((item) => item.id === id)) return 'found'
      if (viewer === null) return 'error'
      const started = generation
      singles.set(id, 'loading')
      notify()
      let result: RequestLoad
      try {
        const converted = await api.fetchRequest(id)
        if (started !== generation) return 'error'
        remember([converted])
        requests = upsert(requests, [converted.request])
        result = 'found'
      } catch (error) {
        if (started !== generation) return 'error'
        result = failureOf(error).kind === 'notFound' ? 'notFound' : 'error'
      }
      singles.set(id, result)
      notify()
      return result
    },

    requestStatus: (id) => singles.get(id),

    async dispatch(requestId, action, actorId, expectedVersion): Promise<DispatchResult> {
      const current = requestId === null ? null : requests.find((item) => item.id === requestId)
      if (current === undefined) return { ok: false, error: { message: NOT_FOUND_MESSAGE } }
      // 先用前端的規則檢查（必填意見、欄位上限、是不是輪到自己），訊息和示範模式一致，也不白送請求
      const checked = applyAction(current, action, actorId, { now: new Date(), existingNumbers: [], makeId: () => '' })
      if (!checked.ok) return checked
      // 畫面看到的版本（requestVersion）就是後端的 revision
      const revision = expectedVersion !== undefined ? Number(expectedVersion) : (current?.revision ?? 0)
      if (action.type === 'saveDraft' || action.type === 'submit' || action.type === 'resubmit') {
        return saveAndSubmit(current, action.fields, action.type !== 'saveDraft', revision)
      }
      const started = generation
      try {
        const converted = await send(current!, action, revision)
        if (started !== generation) return { ok: false, error: { message: '' } }
        remember([converted])
        requests = upsert(requests, [converted.request])
        notify()
        options.onReviewed?.()
        return { ok: true, request: converted.request, persisted: true }
      } catch (error) {
        const failure = failureOf(error)
        if (started !== generation) return { ok: false, error: failure.error }
        // 版本不同或狀態已改變：補讀最新的申請，頁面記下新版本，使用者確認後再操作一次
        if ((failure.kind === 'stale' || failure.kind === 'changed') && requestId !== null) {
          const latest = await refresh(requestId)
          if (latest) return { ok: false, error: failure.error, latest }
        }
        return { ok: false, error: failure.error }
      }
    },
  }
}

export function isApiApprovalStore(store: ApprovalStore): store is ApiApprovalStore {
  return 'setViewer' in store
}

let singleton: ApiApprovalStore | null = null

/** 後端模式全站共用的 store；分頁重新顯示時重新讀取 */
export function getApiApprovalStore(): ApiApprovalStore {
  if (!singleton) {
    // 核准／退回／駁回／撤回成功後、分頁重新顯示時，側欄紅點的數字也重新讀取
    const count = getPendingCountStore()
    singleton = createApiApprovalStore(approvalsApi, { onReviewed: () => count.reload() })
    if (typeof document !== 'undefined') {
      reloadWhenVisible(singleton, document)
      reloadWhenVisible({ reload: async () => count.reload() }, document)
    }
  }
  return singleton
}

/** 表單上有、後端申請還沒有的附件 id（依表單的順序） */
function newAttachments(fields: DraftFields, saved: readonly Attachment[]): string[] {
  const existing = new Set(saved.map((attachment) => attachment.id))
  return fields.attachments.filter((attachment) => !existing.has(attachment.id)).map((attachment) => attachment.id)
}

/** 分頁從背景切回來（重新顯示）時重新讀取；回傳取消監聽的函式 */
export function reloadWhenVisible(
  store: Pick<ApprovalStore, 'reload'>,
  target: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>,
): () => void {
  const onChange = () => {
    if (target.visibilityState === 'visible') void store.reload()
  }
  target.addEventListener('visibilitychange', onChange)
  return () => target.removeEventListener('visibilitychange', onChange)
}
