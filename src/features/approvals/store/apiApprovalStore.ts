import type { ConvertedRequest } from '../api/approvalDto'
import * as approvalsApi from '../api/approvalsApi'
import { failureOf, NOT_FOUND_MESSAGE, type ApiFailure, type Box } from '../api/approvalsApi'
import type { ApprovalRequest, Attachment, DraftFields, FormType, Stage, WorkflowAction } from '../domain/types'
import { applyAction } from '../domain/workflow'
import { STALE_MESSAGE, type ApprovalStore, type DispatchResult } from './approvalStore'
import { getAttachmentFile, releaseAttachmentFile } from './attachmentFiles'
import { getPendingCountStore } from './pendingCount'
import { forgetNames, rememberNames } from './personNames'

/**
 * 後端模式（設定了 VITE_API_BASE_URL）的簽核資料：
 * - 以 GET /api/approvals?box=mine|pending|reviewed 讀取登入者的三份清單，依 id 合併成一份；
 *   首頁、我的申請、待簽核頁沿用 domain/selectors 從這份清單篩出各自的資料。
 * - 不讀寫 localStorage、IndexedDB，也不載入示範資料。
 * - 換人登入（setViewer）時先清空，再讀新登入者的清單；上一位的回應晚到時丟棄。
 *   側欄每一頁都會呼叫 forgetUnless，沒進簽核頁面就換人時也會清空。
 * - 網址直接開啟、不在清單裡的申請，以 GET /api/approvals/:id 補讀（loadRequest），重新讀取清單時一起重新讀取。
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
  /** 上傳成功、表單改用後端附件後釋放本機檔案；預設 releaseAttachmentFile */
  release?: (attachmentId: string) => void
}

/** 送出途中失敗、草稿已存好時的訊息前綴（見 approval-backend 規格的 Partial failure while submitting） */
export const SAVED_NOT_SUBMITTED = '已存成草稿，尚未送出：'
/** 存草稿時草稿已存好、但有附件沒有上傳成功 */
export const SAVED_WITHOUT_ALL_FILES = '已存成草稿，有附件沒有上傳成功：'
/** 送出遇到版本或狀態衝突、又讀不到最新內容時的訊息 */
export const LATEST_UNAVAILABLE = '這筆申請已在其他地方更新，但目前讀不到最新內容，這次的操作沒有送出，請稍後重新載入再操作'

/**
 * 表單上仍保留、但已在其他地方刪除的後端附件：表單移除它們，這次不刪除、不上傳、不送出，請使用者確認後再操作。
 * fieldsSaved：有改欄位、已 PATCH 存好；submitAfter：按的是送出或重送
 */
export function attachmentsGoneMessage(names: readonly string[], fieldsSaved: boolean, submitAfter: boolean): string {
  return attachmentsChangedMessage(names, [], { fieldsSaved, filesChanged: false }, submitAfter)
}

/**
 * 後端的附件和表單看到的不同（其他分頁刪除或新增了附件）：表單移除刪掉的、加上新增的，這次不送出，請使用者確認後再操作。
 * gone：已在其他地方刪除的附件；added：其他地方新增、表單沒看過的附件。
 * fieldsSaved：有改欄位、已存好；filesChanged：這次的附件刪除與上傳已完成（送出前最後一次核對才發現不同）
 */
export function attachmentsChangedMessage(
  gone: readonly string[],
  added: readonly string[],
  done: { fieldsSaved: boolean; filesChanged: boolean },
  submitAfter: boolean,
): string {
  const quote = (names: readonly string[]) => names.map((name) => `「${name}」`).join('、')
  const parts: string[] = []
  if (gone.length > 0) parts.push(`附件${quote(gone)}已在其他地方刪除，表單已移除。`)
  if (added.length > 0) parts.push(`其他地方新增了附件${quote(added)}，已加到表單上。`)
  if (done.filesChanged) {
    parts.push(done.fieldsSaved ? '其他修改與附件的異動已存成草稿，這次沒有送出' : '附件的異動已存成草稿，這次沒有送出')
  } else {
    if (done.fieldsSaved) parts.push('其他修改已存成草稿，')
    parts.push(`這次沒有異動附件${submitAfter ? '，也沒有送出' : ''}`)
  }
  return `${parts.join('')}，請確認後再操作一次`
}

/** 送出時後端回 409 ATTACHMENTS_CHANGED，補讀到的附件卻和送出的一樣（其他分頁又改回來）：表單已是最新內容，再送一次即可 */
export const ATTACHMENTS_SETTLED_REASON = '送出時附件有異動，表單已換成最新內容，請確認後再送出一次'

/** 異動附件或送出前讀不到最新的申請：什麼都沒做 */
export function latestCheckFailedMessage(submitAfter: boolean, reason: string): string {
  return `無法確認這筆申請的最新內容（${reason}），這次沒有異動附件${submitAfter ? '，也沒有送出' : ''}，請稍後再操作一次`
}

/** 要上傳的附件找不到檔案時的訊息（例如重新整理後，先前選取的檔案已不在） */
export const missingFileMessage = (name: string) => `找不到「${name}」的檔案，請移除後重新選擇`

/** 表單上的附件找不到檔案 */
class MissingFileError extends Error {
  readonly attachmentName: string
  constructor(attachmentName: string) {
    super(missingFileMessage(attachmentName))
    this.attachmentName = attachmentName
  }
}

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

/** 上傳附件失敗的原因；找不到檔案時標在附件欄位 */
function uploadFailure(error: unknown): ApiFailure {
  if (error instanceof MissingFileError) {
    return { kind: 'other', error: { message: error.message, field: 'attachments' }, reason: error.message }
  }
  return failureOf(error)
}

/** idle：還沒有登入者；loading：第一次讀取中；ready：讀到了；error：第一次讀取失敗（之後重新讀取失敗時保留已顯示的資料） */
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

/** 單筆補讀的結果 */
export type RequestLoad = 'found' | 'notFound' | 'error'

export interface ApiApprovalStore extends ApprovalStore {
  /** 目前登入者；null 代表登出。換人時清空清單並重新讀取 */
  setViewer(userId: number | null): void
  /**
   * 登入者已不是 userId 時清空清單、作廢進行中的請求，但不讀取（側欄每一頁都會呼叫，不必每頁讀三份清單）。
   * 之後進入簽核頁面時 setViewer 才讀新登入者的清單。
   */
  forgetUnless(userId: number | null): void
  /** 目前清單屬於哪一位登入者 */
  getViewer(): number | null
  getStatus(): LoadStatus
  /** 上次讀到的清單裡是否有格式不正確、略過沒顯示的申請 */
  hasSkipped(): boolean
  /** 讀取不在清單裡的申請；已在清單裡時直接回傳 found */
  loadRequest(id: string): Promise<RequestLoad>
  /** 單筆補讀的狀態；沒有補讀過時為 undefined */
  requestStatus(id: string): RequestLoad | 'loading' | undefined
}

const boxes: readonly Box[] = ['mine', 'pending', 'reviewed']
const EMPTY: readonly ApprovalRequest[] = []

export function createApiApprovalStore(api: ApprovalsApi = approvalsApi, options: ApiStoreOptions = {}): ApiApprovalStore {
  const fileOf = options.fileOf ?? getAttachmentFile
  const release = options.release ?? releaseAttachmentFile
  const listeners = new Set<() => void>()
  let viewer: number | null = null
  let requests: readonly ApprovalRequest[] = EMPTY
  let status: LoadStatus = 'idle'
  let skipped = false
  const singles = new Map<string, RequestLoad | 'loading'>()
  /** 每次換人加 1；讀取完成時登入者已換人就丟棄結果 */
  let generation = 0
  /** 每次開始讀取清單加 1；較早開始的讀取晚回來時丟棄 */
  let loadSeq = 0
  /** 每次把動作或單筆讀取的結果放進清單加 1；清單讀取開始後才寫入的申請，以寫入的內容為準 */
  let writeTick = 0
  const writes = new Map<string, number>()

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

  /** 把動作或單筆讀取的結果放進清單，並記下寫入的時間點 */
  function put(incoming: readonly ApprovalRequest[]) {
    requests = upsert(requests, incoming)
    for (const item of incoming) writes.set(item.id, ++writeTick)
  }

  /** 清空清單與補讀狀態；進行中的請求回來時丟棄 */
  function reset(userId: number | null) {
    generation++
    viewer = userId
    requests = EMPTY
    singles.clear()
    writes.clear()
    skipped = false
    forgetNames()
    status = userId === null ? 'idle' : 'loading'
    notify()
  }

  async function load(): Promise<void> {
    if (viewer === null) return
    const started = generation
    const seq = ++loadSeq
    const tickAtStart = writeTick
    // 先前以網址單筆讀取、不在任何清單裡的申請也一起重新讀取，避免一直顯示舊內容
    const singleIds = [...singles].filter(([, state]) => state === 'found').map(([id]) => id)
    try {
      const [results, singleResults] = await Promise.all([
        Promise.all(boxes.map((box) => api.fetchBox(box))),
        Promise.allSettled(singleIds.map((id) => api.fetchRequest(id))),
      ])
      // 已換人，或之後又開始了新的讀取：這次的結果比較舊，丟棄
      if (started !== generation || seq !== loadSeq) return
      skipped = results.some((list) => (list.skipped ?? 0) > 0)
      const converted = results.flat()
      remember(converted)
      const fetched = upsert(
        EMPTY,
        converted.map((item) => item.request),
      )
      const current = new Map(requests.map((item) => [item.id, item]))
      // 讀取開始後才寫入的申請（核准、存草稿、建立草稿等），內容比這次讀到的新
      const writtenSince = (id: string) => (writes.get(id) ?? 0) > tickAtStart
      // 版本不同時以較新的版本為準；版本相同時（附件異動不增加 revision）讀取開始後寫入過的，保留寫入的內容
      const newer = (kept: ApprovalRequest | undefined, fresh: ApprovalRequest) => {
        if (kept === undefined) return false
        const keptRevision = kept.revision ?? 0
        const freshRevision = fresh.revision ?? 0
        return keptRevision !== freshRevision ? keptRevision > freshRevision : writtenSince(fresh.id)
      }
      const listed = fetched.map((item) => {
        const kept = current.get(item.id)
        return newer(kept, item) ? kept! : item
      })
      const listedIds = new Set(listed.map((item) => item.id))
      const extras: ApprovalRequest[] = []
      singleIds.forEach((id, index) => {
        if (listedIds.has(id)) return
        listedIds.add(id)
        const result = singleResults[index]
        const kept = current.get(id)
        if (result.status === 'fulfilled') {
          remember([result.value])
          extras.push(newer(kept, result.value.request) ? kept! : result.value.request)
        } else if (failureOf(result.reason).kind === 'notFound' && !writtenSince(id)) {
          // 已刪除或沒有權限再看：從清單移除，頁面顯示找不到
          singles.set(id, 'notFound')
        } else if (kept) {
          extras.push(kept)
        }
      })
      // 讀取期間才建立、這次清單還沒有的申請（例如剛建立的草稿）保留
      const created = requests.filter((item) => !listedIds.has(item.id) && writtenSince(item.id))
      requests = [...listed, ...extras, ...created]
      status = 'ready'
      notify()
    } catch {
      if (started !== generation || seq !== loadSeq) return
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
    put([request])
    notify()
  }

  /** 申請已刪除或沒有權限再看：從清單移除，頁面顯示找不到 */
  function drop(id: string) {
    requests = requests.filter((item) => item.id !== id)
    singles.set(id, 'notFound')
    notify()
  }

  /**
   * 存草稿、送出、重送：建立（POST）或修改（PATCH，只送有改的欄位）→ 刪除被移除的附件 → 依加入順序上傳新附件 →（送出時）PUT submit。
   * 任何一步失敗就停止。第一步就失敗代表什麼都沒存；之後才失敗則附上已存好的草稿與沒上傳成功的附件。
   * knownAttachmentIds 是表單載入或上次存檔時看到的後端附件：只刪除其中被使用者移除的，其他分頁之後新增的附件不會被刪掉。
   * 每次請求完成後都確認登入者沒有換人；換人了就停止，不把上一位的草稿放回清單，也不送下一個請求。
   */
  async function saveAndSubmit(
    current: ApprovalRequest | null,
    fields: DraftFields,
    submitAfter: boolean,
    revision: number,
    knownAttachmentIds: readonly string[] | undefined,
  ): Promise<DispatchResult> {
    const started = generation
    const gone = () => started !== generation
    const stale = (): DispatchResult => ({ ok: false, error: { message: '' } })
    const known = knownAttachmentIds ? new Set(knownAttachmentIds) : null
    // 第一個請求送出前就拿到要上傳的檔案：儲存途中表單關閉、釋放了記住的檔案，這次的上傳仍用得到。
    // 表單看過的後端附件不是本機檔案，不查
    const chosenFiles = new Map<string, File>()
    for (const attachment of fields.attachments) {
      if (known?.has(attachment.id)) continue
      const chosen = fileOf(attachment.id)
      if (chosen) chosenFiles.set(attachment.id, chosen)
    }
    /** 版本不同或狀態已改變：補讀最新的申請，表單換成最新內容，使用者確認後再操作 */
    const conflict = async (failure: ApiFailure, id: string): Promise<DispatchResult> => {
      const latest = await refresh(id)
      if (gone()) return stale()
      if (latest) return { ok: false, error: failure.error, latest }
      return { ok: false, error: { message: LATEST_UNAVAILABLE } }
    }

    // 1. 建立或修改草稿
    let draft: ApprovalRequest
    let patched = false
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
        patched = Object.keys(changes).length > 0
        draft = patched ? (await api.updateDraft(current.id, revision, changes)).request : { ...current, revision }
      }
    } catch (error) {
      if (gone()) return stale()
      const failure = failureOf(error)
      if ((failure.kind === 'stale' || failure.kind === 'changed') && current) return conflict(failure, current.id)
      return { ok: false, error: failure.error }
    }
    if (gone()) return stale()

    const wanted = new Set(fields.attachments.map((attachment) => attachment.id))
    const removedFrom = (list: readonly Attachment[]) =>
      list.filter((item) => !wanted.has(item.id) && (known === null || known.has(item.id)))

    // 沒有改欄位就不會 PATCH，後端不會檢查版本，草稿也只是清單裡的舊內容：
    // 要異動附件或送出前先讀最新的申請，確認表單看到的仍是最新版本，並用最新的附件清單檢查有沒有被其他分頁刪掉的附件。
    // 否則可能依舊內容刪掉附件（附件異動不增加 revision，刪除附件時後端不檢查版本）。
    // 送出時後端雖然會核對 attachment_ids，先讀一次可以在刪除、上傳附件之前就發現，表單也能一次換成最新內容
    if (
      current !== null &&
      !patched &&
      (submitAfter || removedFrom(draft.attachments).length > 0 || newAttachments(fields, draft.attachments, known).length > 0)
    ) {
      let latest: ConvertedRequest
      try {
        latest = await api.fetchRequest(current.id)
      } catch (error) {
        if (gone()) return stale()
        const failure = failureOf(error)
        // 登入失效交給共用登入流程；其他失敗說清楚這次什麼都沒做，可以再按一次
        if (failure.kind === 'signedOut') return { ok: false, error: failure.error }
        return { ok: false, error: { message: latestCheckFailedMessage(submitAfter, failure.reason) } }
      }
      if (gone()) return stale()
      remember([latest])
      if ((latest.request.revision ?? 0) !== revision) {
        keep(latest.request)
        return { ok: false, error: { message: STALE_MESSAGE }, latest: latest.request }
      }
      draft = latest.request
    }

    // 表單仍保留、但最新內容已沒有的後端附件（其他分頁刪掉了，附件異動不增加 revision）：
    // 不刪除、不上傳也不送出；回傳最新的草稿與還沒上傳的本機檔案，表單移除失效的附件後請使用者確認
    const vanished = fields.attachments.filter(
      (attachment) => known?.has(attachment.id) && !draft.attachments.some((item) => item.id === attachment.id),
    )
    // 送出或重送時，最新內容裡有表單沒看過的附件（其他分頁新增的）：不能讓使用者沒看過就送給簽核人，
    // 同樣先停下來，表單加上這些附件後請使用者確認。只存草稿時不擋，新增的附件留在草稿裡
    const unseen = submitAfter && known ? draft.attachments.filter((item) => !known.has(item.id) && !wanted.has(item.id)) : []
    if (vanished.length > 0 || unseen.length > 0) {
      keep(draft)
      return {
        ok: false,
        error: {
          message: attachmentsChangedMessage(
            vanished.map((item) => item.name),
            unseen.map((item) => item.name),
            { fieldsSaved: patched, filesChanged: false },
            submitAfter,
          ),
        },
        savedDraft: draft,
        failedAttachments: newAttachments(fields, draft.attachments, known),
        removedElsewhereIds: vanished.map((item) => item.id),
      }
    }

    // 存好之後的失敗：清單放存好的內容，回傳草稿與沒上傳成功的附件
    const partial = (failure: ApiFailure, saved: ApprovalRequest, failedAttachments: string[]): DispatchResult => {
      if (gone()) return stale()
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
    let attachments: Attachment[] = draft.attachments
    let filesChanged = false
    for (const attachment of removedFrom(draft.attachments)) {
      try {
        await api.deleteAttachment(draft.id, attachment.id)
      } catch (error) {
        return partial(failureOf(error), { ...draft, attachments }, newAttachments(fields, attachments, known))
      }
      if (gone()) return stale()
      attachments = attachments.filter((item) => item.id !== attachment.id)
      filesChanged = true
    }

    // 3. 依加入順序上傳新附件（id 不在後端申請裡的）
    const pending = newAttachments(fields, attachments, known)
    for (const [index, attachmentId] of pending.entries()) {
      let uploaded: Attachment
      try {
        const file = chosenFiles.get(attachmentId)
        if (!file) throw new MissingFileError(fields.attachments.find((item) => item.id === attachmentId)?.name ?? '')
        uploaded = await api.uploadAttachment(draft.id, file)
      } catch (error) {
        return partial(uploadFailure(error), { ...draft, attachments }, pending.slice(index))
      }
      // 已上傳：表單之後改用後端的附件，本機的檔案與 object URL 用不到了
      release(attachmentId)
      if (gone()) return stale()
      attachments = [...attachments, uploaded]
      filesChanged = true
    }
    draft = { ...draft, attachments }

    /**
     * 送出前再讀一次最新的申請，和這次預期的附件比較（送出前的核對，以及送出時後端回 409 ATTACHMENTS_CHANGED 之後）。
     * 版本不同時依版本衝突處理；附件不同時不送出，表單移除刪掉的、加上新增的，已上傳的檔案留在草稿裡，重試時不會再上傳。
     * 一樣時回傳最新的申請；讀不到時丟出讀取的錯誤，由呼叫端依部分失敗處理
     */
    const recheck = async (expected: readonly Attachment[]): Promise<{ done: DispatchResult } | { same: ApprovalRequest }> => {
      const latest = await api.fetchRequest(draft.id)
      if (gone()) return { done: stale() }
      remember([latest])
      if ((latest.request.revision ?? 0) !== (draft.revision ?? revision)) {
        keep(latest.request)
        return { done: { ok: false, error: { message: STALE_MESSAGE }, latest: latest.request } }
      }
      const actual = new Set(latest.request.attachments.map((item) => item.id))
      const wantedIds = new Set(expected.map((item) => item.id))
      const missing = expected.filter((item) => !actual.has(item.id))
      const extra = latest.request.attachments.filter((item) => !wantedIds.has(item.id))
      if (missing.length === 0 && extra.length === 0) return { same: latest.request }
      keep(latest.request)
      return {
        done: {
          ok: false,
          error: {
            message: attachmentsChangedMessage(
              missing.map((item) => item.name),
              extra.map((item) => item.name),
              { fieldsSaved: patched || current === null, filesChanged },
              true,
            ),
          },
          savedDraft: latest.request,
          failedAttachments: [],
          removedElsewhereIds: missing.map((item) => item.id),
        },
      }
    }

    // 刪除、上傳附件期間（大檔案可能要一段時間），其他分頁仍可能刪除或新增附件，附件異動不增加 revision：
    // 送出前再讀一次，提早告訴使用者附件有變動。這次讀取到送出之間的空檔由後端核對 attachment_ids 擋下（見下方 409 的處理）
    /**
     * 再讀一次失敗：申請已不存在（404）時從清單移除並顯示找不到；登入失效交給共用登入流程；
     * 其他失敗依部分失敗處理，原因用讀取失敗的原因
     */
    const recheckFailed = (error: unknown): DispatchResult => {
      if (gone()) return stale()
      const failure = failureOf(error)
      if (failure.kind === 'notFound') {
        drop(draft.id)
        return { ok: false, error: failure.error }
      }
      if (failure.kind === 'signedOut') return { ok: false, error: failure.error }
      return partial(failure, draft, [])
    }

    if (submitAfter && filesChanged) {
      let checked: Awaited<ReturnType<typeof recheck>>
      try {
        checked = await recheck(attachments)
      } catch (error) {
        return recheckFailed(error)
      }
      if ('done' in checked) return checked.done
      draft = checked.same
    }

    // 4. 送出或重送：帶上這次確認要送出的附件（最新內容裡保留的，加上這次上傳的），後端不同就回 409 ATTACHMENTS_CHANGED、不送出
    if (!submitAfter) {
      keep(draft)
      return { ok: true, request: draft, persisted: true }
    }
    const confirmed = draft.attachments
    try {
      const submitted = await api.submitRequest(
        draft.id,
        draft.revision ?? revision,
        confirmed.map((item) => item.id),
      )
      if (gone()) return stale()
      remember([submitted])
      keep(submitted.request)
      return { ok: true, request: submitted.request, persisted: true }
    } catch (error) {
      if (gone()) return stale()
      const failure = failureOf(error)
      // 最後一次讀取到送出之間，其他分頁刪除或新增了附件：和送出前的核對一樣，補讀後表單換成最新的附件並列出檔名
      if (failure.kind === 'attachmentsChanged') {
        let checked: Awaited<ReturnType<typeof recheck>>
        try {
          checked = await recheck(confirmed)
        } catch (readError) {
          return recheckFailed(readError)
        }
        if ('done' in checked) return checked.done
        // 補讀到的附件和送出的一樣（其他分頁又改回來了）：仍沒有送出，表單已是最新內容，請使用者再送一次
        return partial({ ...failure, reason: ATTACHMENTS_SETTLED_REASON }, checked.same, [])
      }
      // 版本不同或狀態已改變：不把這份草稿當成已存妥，改讀最新內容，避免重試時一直帶舊版本
      if ((failure.kind === 'stale' || failure.kind === 'changed') && current) return conflict(failure, draft.id)
      return partial(failure, draft, [])
    }
  }

  /** 補讀單筆最新內容並放進清單；讀不到時回傳 undefined */
  async function refresh(id: string): Promise<ApprovalRequest | undefined> {
    const started = generation
    try {
      const converted = await api.fetchRequest(id)
      if (started !== generation) return undefined
      remember([converted])
      put([converted.request])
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
    hasSkipped: () => skipped,
    getViewer: () => viewer,

    setViewer(userId) {
      if (userId === viewer) return
      reset(userId)
      void load()
    },

    forgetUnless(userId) {
      if (viewer !== null && viewer !== userId) reset(null)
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
        put([converted.request])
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
        return saveAndSubmit(current, action.fields, action.type !== 'saveDraft', revision, action.knownAttachmentIds)
      }
      const started = generation
      try {
        const converted = await send(current!, action, revision)
        if (started !== generation) return { ok: false, error: { message: '' } }
        remember([converted])
        put([converted.request])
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

/** 已建立的共用 store；還沒建立（沒進過簽核頁面）時回傳 null，不會因此建立 */
export function peekApiApprovalStore(): ApiApprovalStore | null {
  return singleton
}

/**
 * 表單上有、後端申請還沒有的本機附件 id（依表單的順序）。
 * known 是表單看過的後端附件：即使已從後端清單消失，也不是要上傳的本機檔案，不列入
 */
function newAttachments(fields: DraftFields, saved: readonly Attachment[], known: ReadonlySet<string> | null): string[] {
  const existing = new Set(saved.map((attachment) => attachment.id))
  return fields.attachments
    .filter((attachment) => !existing.has(attachment.id) && !known?.has(attachment.id))
    .map((attachment) => attachment.id)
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
