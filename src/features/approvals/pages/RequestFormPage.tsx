import { Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { useIsActiveTab } from '../tabs/activeTab'
import { useOpenTabs } from '../tabs/useOpenTabs'
import { AddStageDialog } from '../components/AddStageDialog'
import { Dialog } from '../components/Dialog'
import { DecisionBanner } from '../components/RequestSummary'
import { StageList } from '../components/StageList'
import { UploadArea } from '../components/UploadArea'
import { Button } from '../../../components/ui/Button'
import { Field, PageHeader, SectionTitle, inputClass } from '../components/ui'
import { buildDefaultStages } from '../domain/defaultChain'
import { initialFields, staleDraftState } from '../domain/draftFields'
import { submitConfirmation } from '../domain/outcomes'
import { isEditableBy } from '../domain/selectors'
import { addStageError, insertStage } from '../domain/stageEditing'
import {
  formTypeLabels,
  formTypes,
  type ApprovalRequest,
  type Attachment,
  type DraftFields,
  type FormType,
  type Stage,
  type WorkflowError,
  type WorkflowErrorField,
} from '../domain/types'
import { userName } from '../format'
import { approvalPaths } from '../routes'
import { missingFileMessage } from '../store/apiApprovalStore'
import { getAttachmentFile, releaseAttachmentFile } from '../store/attachmentFiles'
import { useApproverDirectory } from '../store/directory'
import { useApprovalActions, useApprovalRequestState, useSeenVersion } from '../store/hooks'
import { draftSaveFeedback, withSaveWarning } from '../store/saveFeedback'
import { MissingRequestState } from '../components/LoadState'
import { useSubmitting } from '../components/useSubmitting'

type FieldErrors = Partial<Record<WorkflowErrorField, string>>

/** 新申請送出途中失敗、草稿已存好時換到草稿的修改頁，訊息、欄位錯誤與還沒上傳的附件透過 location.state 帶過去 */
interface CarriedState {
  notice?: string | null
  error?: string | null
  fieldErrors?: FieldErrors
  invalidApproverIds?: number[]
  pendingAttachments?: Attachment[]
}

/**
 * 帶過來、還沒上傳的附件：只留下這次瀏覽還找得到檔案的。
 * 重新整理後 history state 還在、選取的檔案已不在記憶體，這些附件不放回表單，改提示重新選擇
 */
function carriedAttachments(carried: CarriedState | null): { attachments: Attachment[]; missingError: string | null } {
  const pending = carried?.pendingAttachments ?? []
  const attachments = pending.filter((attachment) => getAttachmentFile(attachment.id) !== undefined)
  const missing = pending.filter((attachment) => getAttachmentFile(attachment.id) === undefined)
  return {
    attachments,
    missingError: missing.length > 0 ? missing.map((attachment) => missingFileMessage(attachment.name)).join('；') : null,
  }
}

/** 錯誤要顯示在哪些欄位下方 */
function fieldErrorsOf(error: WorkflowError): FieldErrors {
  if (error.fieldErrors) return error.fieldErrors
  return error.field ? { [error.field]: error.message } : {}
}

/** 建立申請（/approvals/new）與修改草稿、退回件（/approvals/requests/:id/edit） */
export function RequestFormPage() {
  const { id } = useParams()
  const { request, missing, retry } = useApprovalRequestState(id)

  if (id && !request) return <MissingRequestState missing={missing} onRetry={retry} />
  // key：切換到另一筆申請時重設表單狀態
  return <RequestForm key={request?.id ?? 'new'} request={request} />
}

function RequestForm({ request }: { request: ApprovalRequest | undefined }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { currentUser } = useCurrentUser()
  const { dispatch } = useApprovalActions()
  // 開始編輯時的版本：其他分頁已撤銷、重送或改過這筆申請時，不會用這份表單覆蓋
  const [seenVersion, trackVersion] = useSeenVersion(request)
  const isActiveTab = useIsActiveTab()
  const tabs = useOpenTabs({ track: false })
  const ids = { formType: useId(), subject: useId(), description: useId() }

  // 新申請存草稿後會換到修改網址、表單重新建立，提示透過 location.state 帶過來
  const carried = location.state as CarriedState | null
  const [carriedFiles] = useState(() => carriedAttachments(carried))
  const [fields, setFields] = useState<DraftFields>(() => {
    const initial = initialFields(request)
    return { ...initial, attachments: [...initial.attachments, ...carriedFiles.attachments] }
  })
  // 表單看過的已存附件：存檔時只刪除其中被移除的，其他分頁之後新增的附件不會被刪掉
  const [knownAttachmentIds, setKnownAttachmentIds] = useState<string[]>(() => (request?.attachments ?? []).map((item) => item.id))
  const [errors, setErrors] = useState<FieldErrors>(() =>
    carriedFiles.missingError ? { ...carried?.fieldErrors, attachments: carriedFiles.missingError } : (carried?.fieldErrors ?? {}),
  )
  const [invalidApproverIds, setInvalidApproverIds] = useState<number[]>(carried?.invalidApproverIds ?? [])
  const [formError, setFormError] = useState<string | null>(carried?.error ?? null)
  const [notice, setNotice] = useState<string | null>(carried?.notice ?? null)
  // 這個表單加入、還沒存進申請的附件：移除時與關閉表單時釋放檔案與 object URL（存進申請的由申請使用，不釋放）
  const added = useRef(new Set(carriedFiles.attachments.map((attachment) => attachment.id)))
  /** 存檔後整理：owned 已存進申請或交給下一個表單，不再由這個表單負責；keep 仍留在表單上；其他已不在表單上的就釋放 */
  function settleAdded(owned: readonly string[], keep: readonly string[] = []) {
    const ownedIds = new Set(owned)
    const kept = new Set(keep)
    for (const id of [...added.current]) {
      if (kept.has(id)) continue
      added.current.delete(id)
      if (!ownedIds.has(id)) releaseAttachmentFile(id)
    }
  }
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    const pending = added.current
    return () => {
      mounted.current = false
      // 延到下一輪才釋放：開發模式（StrictMode）會先卸載再立刻重新掛載同一個表單，那時不能釋放
      setTimeout(() => {
        if (!mounted.current) for (const id of pending) releaseAttachmentFile(id)
      }, 0)
    }
  }, [])

  // 帶過來的提示只顯示這一次：讀進表單後清掉 history state，重新整理時不再出現
  const hasCarried = carried !== null
  useEffect(() => {
    if (hasCarried) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
    // 只在第一次掛載時清除
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [addingStage, setAddingStage] = useState(false)
  const [submitted, setSubmitted] = useState<ApprovalRequest | null>(null)
  const [submitPersisted, setSubmitPersisted] = useState(true)
  // 已送出或已建立草稿後不再 dispatch，避免連點或鍵盤重複觸發建立第二筆
  const locked = useRef(false)
  const [submitting, submit] = useSubmitting()

  // 進入頁面時的狀態；送出後申請會變成簽核中，畫面仍維持原本的按鈕與確認對話框
  const [isReturned] = useState(request?.status === 'returned')
  const directory = useApproverDirectory()
  const applicantId = request?.applicantId ?? currentUser.id

  function update(patch: Partial<DraftFields>) {
    setFields((current) => ({ ...current, ...patch }))
  }

  function changeFormType(formType: FormType | null) {
    // 選擇表單類型時，關卡換成該類型的預設關卡
    // 人員名單讀不到時不加預設關卡，使用者可以自己新增
    const people = directory.status === 'ready' ? directory.users : []
    update({ formType, stages: formType ? buildDefaultStages(currentUser, formType, people) : [] })
    setErrors((current) => ({ ...current, formType: undefined, stages: undefined }))
  }

  function addStage(stage: Stage, insertAt: number) {
    update({ stages: insertStage(fields.stages, stage, insertAt) })
    setErrors((current) => ({ ...current, stages: undefined }))
    setAddingStage(false)
  }

  /** 已有 10 關時不開對話框，在關卡下方提示上限 */
  function openAddStage() {
    const limitError = addStageError(fields.stages)
    if (limitError) setErrors((current) => ({ ...current, stages: limitError }))
    else setAddingStage(true)
  }

  const run = (type: 'saveDraft' | 'submit' | 'resubmit') =>
    submit(async () => {
      if (locked.current) return
      setFormError(null)
      setNotice(null)
      await save(type)
    })

  async function save(type: 'saveDraft' | 'submit' | 'resubmit') {
    const result = await dispatch(request?.id ?? null, { type, fields, knownAttachmentIds }, request ? seenVersion : undefined)
    // 儲存途中已離開表單：store 已用開始儲存時的檔案完成上傳，卸載時也釋放了這個表單的檔案；
    // 不再換頁或更新畫面，避免把已離開的使用者帶回修改頁
    if (!mounted.current) return
    trackVersion(result)
    const invalid = result.ok ? [] : (result.error.invalidApproverIds ?? [])
    setInvalidApproverIds(invalid)
    // 後端說簽核人已停用或不符合資格：重新讀取人員名單，新增關卡時不會再選到失效的人
    if (invalid.length > 0) directory.refresh()
    if (!result.ok && result.savedDraft) {
      // 後端模式送出途中失敗，但草稿已存好：接著編輯這份草稿，沒上傳成功的附件留在表單上，重試時再上傳
      const saved = result.savedDraft
      const failed = new Set(result.failedAttachments ?? [])
      const pendingAttachments = fields.attachments.filter((attachment) => failed.has(attachment.id))
      const fieldErrors = fieldErrorsOf({ ...result.error, message: '' })
      if (!request) {
        locked.current = true
        const state: CarriedState = {
          error: result.error.message,
          fieldErrors,
          invalidApproverIds: result.error.invalidApproverIds,
          pendingAttachments,
        }
        // 沒上傳的附件交給修改頁的表單
        settleAdded([...saved.attachments, ...pendingAttachments].map((item) => item.id))
        navigate(approvalPaths.edit(saved.id), { replace: true, state })
        return
      }
      settleAdded(
        saved.attachments.map((item) => item.id),
        pendingAttachments.map((item) => item.id),
      )
      // 這次打算刪除的後端附件（表單載入時有、這次送出時已被使用者移除）還沒刪掉時，表單不放回去；
      // 仍記為已知的附件，重試時才會刪除它。其他分頁刪掉的附件（removedElsewhereIds）本來就不在存好的草稿裡
      const kept = new Set(fields.attachments.map((attachment) => attachment.id))
      const removing = new Set(knownAttachmentIds.filter((id) => !kept.has(id)))
      const gone = new Set(result.removedElsewhereIds ?? [])
      const shown = saved.attachments.filter((item) => !removing.has(item.id) && !gone.has(item.id))
      setFields((current) => ({ ...current, attachments: [...shown, ...pendingAttachments] }))
      setKnownAttachmentIds(saved.attachments.filter((item) => !gone.has(item.id)).map((item) => item.id))
      setErrors(fieldErrors)
      setFormError(result.error.message)
      return
    }
    if (!result.ok && result.latest) {
      // 申請已在其他分頁更新：表單換成最新內容，避免再按一次儲存時蓋掉其他分頁存的欄位
      const stale = staleDraftState(result.latest)
      // 這次加入的附件不在最新內容裡，一併釋放
      settleAdded(result.latest.attachments.map((item) => item.id))
      setFields(stale.fields)
      setKnownAttachmentIds(result.latest.attachments.map((item) => item.id))
      setErrors({})
      setFormError(stale.error)
      return
    }
    if (!result.ok) {
      if (result.error.field) setErrors(fieldErrorsOf(result.error))
      else setFormError(result.error.message)
      return
    }
    setErrors({})
    // 表單的附件換成存好的內容：後端模式新附件換成後端的附件 id，再存一次時不會先刪掉再重新上傳
    const saved = result.request.attachments
    settleAdded(saved.map((item) => item.id))
    setFields((current) => ({ ...current, attachments: saved }))
    setKnownAttachmentIds(saved.map((item) => item.id))
    if (type === 'saveDraft') {
      const feedback = draftSaveFeedback(result.persisted)
      setNotice(feedback.notice)
      setFormError(feedback.error)
      if (!request) {
        locked.current = true
        navigate(approvalPaths.edit(result.request.id), { replace: true, state: feedback })
      }
      return
    }
    locked.current = true
    setSubmitPersisted(result.persisted)
    setSubmitted(result.request)
  }

  const confirmation = submitted ? withSaveWarning(submitConfirmation(submitted, isReturned, userName), submitPersisted) : null

  // 離開確認對話框時不能把表單留在背景頁籤：頁籤保持掛載，重新點開會再看到已過期的對話框。
  // 查看申請：以取代瀏覽紀錄換頁，申請詳情接手這個頁籤的位置（修改頁與詳情本來就共用頁籤）；
  // 返回首頁：關閉這個頁籤
  function viewSubmitted(request: ApprovalRequest) {
    navigate(approvalPaths.request(request.id), { replace: true })
  }

  function leaveToHome() {
    if (tabs.activeKey) tabs.close(tabs.activeKey, approvalPaths.home)
    else navigate(approvalPaths.home)
  }

  // 不可編輯（已送出、非本人）時導向申請詳情；送出中、正在顯示確認對話框時不導向：
  // 送出時申請會先變成簽核中，儲存完成後才顯示對話框，太早導向會看不到對話框。
  // 背景頁籤不自行導向，切回這個頁籤時才導向
  if (request && !submitting && !submitted && !isEditableBy(request, currentUser.id)) {
    return isActiveTab ? <Navigate to={approvalPaths.request(request.id)} replace /> : null
  }

  return (
    <section className="flex flex-col gap-8 p-8">
      <PageHeader title={request ? '修改申請' : '建立申請'} />
      {request && <DecisionBanner request={request} />}

      {/* 申請內容占剩下的寬度（至少 320，內容區更窄時縮到同寬）、簽核關卡設定 368；內容區放不下並排時，簽核關卡設定換到申請內容下方 */}
      {/* 存檔或送出期間鎖住表單：等待期間的修改不會在存好後被蓋掉，新申請換到修改頁時也不會遺失 */}
      <fieldset disabled={submitting} className="m-0 flex min-w-0 flex-wrap gap-6 border-0 p-0">
        <div className="flex min-w-[min(20rem,100%)] flex-1 flex-col gap-6">
          <SectionTitle>申請內容</SectionTitle>

          <Field label="表單類型" htmlFor={ids.formType} required error={errors.formType}>
            <select
              id={ids.formType}
              className={`${inputClass} h-9`}
              value={fields.formType ?? ''}
              onChange={(event) => changeFormType((event.target.value || null) as FormType | null)}
            >
              <option value="">請選擇表單類型</option>
              {formTypes.map((type) => (
                <option key={type} value={type}>
                  {formTypeLabels[type]}
                </option>
              ))}
            </select>
          </Field>

          <Field label="主旨" htmlFor={ids.subject} required error={errors.subject}>
            <input
              id={ids.subject}
              className={`${inputClass} h-9`}
              value={fields.subject}
              placeholder="請輸入主旨"
              onChange={(event) => update({ subject: event.target.value })}
            />
          </Field>

          <Field label="內容說明" htmlFor={ids.description} required error={errors.description}>
            <textarea
              id={ids.description}
              className={`${inputClass} min-h-[150px] py-3`}
              value={fields.description}
              placeholder="請說明申請內容"
              onChange={(event) => update({ description: event.target.value })}
            />
          </Field>

          <Field label="附件上傳" error={errors.attachments}>
            <UploadArea
              disabled={submitting}
              attachments={fields.attachments}
              onChange={(attachments: Attachment[]) => {
                const next = new Set(attachments.map((item) => item.id))
                for (const item of fields.attachments) {
                  // 移除還沒存的附件：檔案與 object URL 用不到了
                  if (!next.has(item.id) && added.current.delete(item.id)) releaseAttachmentFile(item.id)
                }
                for (const item of attachments) {
                  if (!fields.attachments.some((current) => current.id === item.id)) added.current.add(item.id)
                }
                update({ attachments })
                setErrors((current) => ({ ...current, attachments: undefined }))
              }}
            />
          </Field>
        </div>

        <div className="flex w-[368px] max-w-full shrink-0 flex-col gap-6">
          <SectionTitle>簽核關卡設定</SectionTitle>
          <StageList
            stages={fields.stages}
            invalidApproverIds={invalidApproverIds}
            onRemove={(stageId) => update({ stages: fields.stages.filter((stage) => stage.id !== stageId) })}
          />
          {errors.stages && (
            <p role="alert" className="text-[13px] text-warning">
              {errors.stages}
            </p>
          )}
          <Button variant="secondary" className="w-full" onClick={openAddStage}>
            <Plus size={18} aria-hidden="true" />
            新增關卡
          </Button>
        </div>
      </fieldset>

      {/* 訊息和按鈕同一列放不下時，按鈕換到訊息下方 */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {formError && (
          <p role="alert" className="mr-auto text-[15px] text-warning">
            {formError}
          </p>
        )}
        {notice && (
          <p role="status" className="mr-auto text-[15px] text-teal-600">
            {notice}
          </p>
        )}
        <div className="ml-auto flex flex-wrap justify-end gap-3">
          {isReturned ? (
            <>
              <Button variant="secondary" onClick={() => navigate(approvalPaths.request(request!.id))}>
                取消
              </Button>
              <Button disabled={submitting} onClick={() => void run('resubmit')}>
                重新送出
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={submitting} onClick={() => void run('saveDraft')}>
                存草稿
              </Button>
              <Button disabled={submitting} onClick={() => void run('submit')}>
                送出申請
              </Button>
            </>
          )}
        </div>
      </div>

      {addingStage && (
        <AddStageDialog stages={fields.stages} applicantId={applicantId} onAdd={addStage} onClose={() => setAddingStage(false)} />
      )}

      {submitted && confirmation && (
        <Dialog
          title={confirmation.title}
          footer={
            <>
              <Button variant="secondary" onClick={() => viewSubmitted(submitted)}>
                查看申請
              </Button>
              <Button onClick={leaveToHome}>返回首頁</Button>
            </>
          }
        >
          <div>
            {confirmation.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p className="text-ink-2">{confirmation.note}</p>
            {confirmation.warning && (
              <p role="alert" className="mt-2 font-bold text-warning">
                {confirmation.warning}
              </p>
            )}
          </div>
        </Dialog>
      )}
    </section>
  )
}
