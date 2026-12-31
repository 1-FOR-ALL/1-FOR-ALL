import { useId, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Dialog } from '../components/Dialog'
import { RequestHeading, RequestSummary } from '../components/RequestSummary'
import { Timeline } from '../components/Timeline'
import { Button } from '../../../components/ui/Button'
import { ContentTabs } from '../../../components/ui/ContentTabs'
import { Field, PageHeader, inputClass } from '../components/ui'
import { approveOutcome, decisionDialog, decisionOutcome, type Decision, type Outcome } from '../domain/outcomes'
import { isAwaiting } from '../domain/selectors'
import { userName } from '../format'
import { approvalPaths } from '../routes'
import { useApprovalActions, useApprovalRequestState, useSeenVersion } from '../store/hooks'
import { withSaveWarning } from '../store/saveFeedback'
import { MissingRequestState } from '../components/LoadState'
import { useSubmitting } from '../components/useSubmitting'

type DetailTab = 'content' | 'history'

/** 簽核詳情：目前關卡的簽核人可以核准、退回、駁回 */
export function ReviewDetailPage() {
  const { id } = useParams()
  const { request, missing, retry } = useApprovalRequestState(id)
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const { dispatch } = useApprovalActions()
  // 主管看到的版本：另一個分頁已核准、退回或申請人已重送時，這頁的操作不會套用到新的關卡或新版申請
  const [seenVersion, trackVersion] = useSeenVersion(request)
  const commentId = useId()
  const reasonId = useId()

  const [tab, setTab] = useState<DetailTab>('content')
  const [comment, setComment] = useState('')
  const [decision, setDecision] = useState<Decision | null>(null)
  const [reason, setReason] = useState('')
  const [notifyApplicant, setNotifyApplicant] = useState(true)
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [submitting, submit] = useSubmitting()

  if (!request) return <MissingRequestState missing={missing} onRetry={retry} />

  const canAct = isAwaiting(request, currentUser.id)
  const applicant = userName(request.applicantId)

  const approve = () =>
    submit(async () => {
      setActionError(null)
      const result = await dispatch(request!.id, { type: 'approve', comment }, seenVersion)
      trackVersion(result)
      if (!result.ok) return setActionError(result.error.message)
      // 申請已離開目前關卡，頁面上的操作區會消失；存檔失敗改在結果對話框顯示
      setOutcome(withSaveWarning(approveOutcome(result.request, userName), result.persisted))
    })

  function openDecision(type: Decision) {
    setDecision(type)
    setReason(decisionDialog(type, comment, applicant).initialReason)
    setReasonError(null)
    setNotifyApplicant(true)
  }

  const confirmDecision = () =>
    submit(async () => {
      if (!decision) return
      const result = await dispatch(request!.id, { type: decision, comment: reason, notifyApplicant }, seenVersion)
      trackVersion(result)
      if (!result.ok && result.latest) {
        // 申請已在其他分頁更新：關閉對話框，讓主管先看最新內容，簽核意見保留
        setDecision(null)
        return setActionError(result.error.message)
      }
      if (!result.ok) return setReasonError(result.error.message)
      setDecision(null)
      setOutcome(withSaveWarning(decisionOutcome(result.request, decision, notifyApplicant, userName), result.persisted))
    })

  const dialog = decision ? decisionDialog(decision, comment, applicant) : null

  return (
    <section className="flex flex-col gap-8 p-8">
      <PageHeader title="簽核詳情" />
      <ContentTabs
        label="簽核詳情"
        tabs={[
          { value: 'content', label: '申請內容' },
          { value: 'history', label: '簽核歷程' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'content' ? (
        <>
          <RequestSummary request={request} viewerId={currentUser.id} />
          {/* 其他分頁已處理這一關時，操作區會消失，提示改顯示在這裡 */}
          {!canAct && actionError && (
            <p role="alert" className="border-t border-line pt-8 text-[15px] text-warning">
              {actionError}
            </p>
          )}
          {canAct && (
            <div className="flex flex-col gap-6 border-t border-line pt-8">
              <Field label="簽核意見" htmlFor={commentId}>
                <textarea
                  id={commentId}
                  className={`${inputClass} min-h-[150px] py-3`}
                  placeholder="請輸入簽核意見（退回、駁回時必填）"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                />
              </Field>
              <div className="flex items-center justify-end gap-3">
                {actionError && (
                  <p role="alert" className="mr-auto text-[15px] text-warning">
                    {actionError}
                  </p>
                )}
                <Button variant="danger" onClick={() => openDecision('reject')}>
                  駁回
                </Button>
                <Button variant="secondary" onClick={() => openDecision('return')}>
                  退回
                </Button>
                <Button disabled={submitting} onClick={() => void approve()}>
                  核准
                </Button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <RequestHeading request={request} viewerId={currentUser.id} withSubject />
          <Timeline request={request} />
        </>
      )}

      {dialog && (
        <Dialog
          title={dialog.title}
          onClose={() => setDecision(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDecision(null)}>
                取消
              </Button>
              <Button variant={dialog.danger ? 'danger' : 'primary'} disabled={submitting} onClick={() => void confirmDecision()}>
                {dialog.confirm}
              </Button>
            </>
          }
        >
          <p className="text-ink-2">{dialog.description}</p>
          <Field label={dialog.reasonLabel} htmlFor={reasonId} required error={reasonError ?? undefined}>
            <textarea
              id={reasonId}
              className={`${inputClass} min-h-[150px] py-3`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-ink"
              checked={notifyApplicant}
              onChange={(event) => setNotifyApplicant(event.target.checked)}
            />
            {dialog.notifyLabel}
          </label>
        </Dialog>
      )}

      {outcome && (
        <Dialog title={outcome.title} footer={<Button onClick={() => navigate(approvalPaths.pending)}>返回待簽核列表</Button>}>
          <div>
            {outcome.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p className="text-ink-2">{outcome.note}</p>
            {outcome.warning && (
              <p role="alert" className="mt-2 font-bold text-warning">
                {outcome.warning}
              </p>
            )}
          </div>
        </Dialog>
      )}
    </section>
  )
}
