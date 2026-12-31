import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Dialog } from '../components/Dialog'
import { DecisionBanner, RequestHeading, RequestSummary } from '../components/RequestSummary'
import { Timeline } from '../components/Timeline'
import { isReadOnlyLegacy } from '../domain/selectors'
import { Button } from '../../../components/ui/Button'
import { ContentTabs } from '../../../components/ui/ContentTabs'
import { PageHeader } from '../components/ui'
import { approvalPaths } from '../routes'
import { SAVE_FAILED_MESSAGE } from '../store/approvalStore'
import { useApprovalActions, useApprovalRequestState, useSeenVersion } from '../store/hooks'
import { MissingRequestState } from '../components/LoadState'
import { useSubmitting } from '../components/useSubmitting'

type DetailTab = 'content' | 'history'

/** 申請詳情：申請人可撤銷（簽核中、已退回）或修改後重送（已退回） */
export function RequestDetailPage() {
  const { id } = useParams()
  const { request, missing, retry } = useApprovalRequestState(id)
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const { dispatch } = useApprovalActions()
  // 申請人看到的版本：其他分頁已更新這筆申請時，撤銷不會直接套用
  const [seenVersion, trackVersion] = useSeenVersion(request)

  const [tab, setTab] = useState<DetailTab>('content')
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, submit] = useSubmitting()

  if (!request) return <MissingRequestState missing={missing} onRetry={retry} />

  // 舊的請假申請只能檢視，不顯示撤銷、重送、繼續編輯
  const isApplicant = request.applicantId === currentUser.id && !isReadOnlyLegacy(request)
  const canWithdraw = isApplicant && (request.status === 'in_review' || request.status === 'returned')
  const canResubmit = isApplicant && request.status === 'returned'
  const canEditDraft = isApplicant && request.status === 'draft'

  const withdraw = () =>
    submit(async () => {
      const result = await dispatch(request!.id, { type: 'withdraw' }, seenVersion)
      trackVersion(result)
      setConfirmingWithdraw(false)
      if (!result.ok) setError(result.error.message)
      else if (!result.persisted) setError(SAVE_FAILED_MESSAGE)
    })

  return (
    <section className="flex flex-col gap-8 p-8">
      <PageHeader title="申請詳情" />
      <ContentTabs
        label="申請詳情"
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
          <div className="flex flex-col gap-6 border-t border-line pt-8">
            <DecisionBanner request={request} />
            {(canWithdraw || canResubmit || canEditDraft || error) && (
              <div className="flex items-center justify-end gap-3">
                {error && (
                  <p role="alert" className="mr-auto text-[15px] text-warning">
                    {error}
                  </p>
                )}
                {canWithdraw && (
                  <Button variant="danger" onClick={() => setConfirmingWithdraw(true)}>
                    撤銷申請
                  </Button>
                )}
                {canResubmit && <Button onClick={() => navigate(approvalPaths.edit(request.id))}>修改後重送</Button>}
                {canEditDraft && <Button onClick={() => navigate(approvalPaths.edit(request.id))}>繼續編輯</Button>}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <RequestHeading request={request} viewerId={currentUser.id} withSubject />
          <Timeline request={request} />
        </>
      )}

      {confirmingWithdraw && (
        <Dialog
          title="確定撤銷此申請？"
          onClose={() => setConfirmingWithdraw(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmingWithdraw(false)}>
                取消
              </Button>
              <Button variant="danger" disabled={submitting} onClick={() => void withdraw()}>
                確認撤銷
              </Button>
            </>
          }
        >
          <div>
            <p>申請編號：{request.number}</p>
            <p>撤銷後簽核流程將終止，此操作無法復原。</p>
          </div>
        </Dialog>
      )}
    </section>
  )
}
