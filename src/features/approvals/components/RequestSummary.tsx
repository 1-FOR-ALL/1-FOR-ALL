import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { isReadOnlyLegacy, lastDecisionComment } from '../domain/selectors'
import { formTypeLabels, type ApprovalRequest } from '../domain/types'
import { formatDateTime, formatShortDateTime, userName, userWithDepartment } from '../format'
import { AttachmentChip } from './AttachmentChip'
import { StatusTag } from './StatusTag'

/** 狀態標籤＋申請編號＋表單類型（可接主旨） */
export function RequestHeading({ request, viewerId, withSubject }: { request: ApprovalRequest; viewerId: number; withSubject?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-6">
      <StatusTag request={request} viewerId={viewerId} />
      {request.number && <span className="font-mono text-[15px] text-ink-2">{request.number}</span>}
      <span className="min-w-0 text-[18px] font-bold wrap-anywhere text-ink-2">
        {formTypeLabels[request.formType]}
        {withSubject && <span className="text-ink-2">｜{request.subject}</span>}
      </span>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] items-start gap-4">
      <dt className="pt-0.5 text-[12px] leading-6 font-bold text-ink-2">{label}</dt>
      <dd className="text-[16px] leading-6 wrap-anywhere text-ink">{children}</dd>
    </div>
  )
}

/** 申請內容頁籤：申請人、送出日期、主旨、內容說明、附件 */
export function RequestSummary({ request, viewerId }: { request: ApprovalRequest; viewerId: number }) {
  return (
    <div className="flex flex-col gap-6">
      <RequestHeading request={request} viewerId={viewerId} />
      {isReadOnlyLegacy(request) && (
        <p role="note" className="rounded bg-paper-soft px-6 py-4 text-[15px] leading-6 text-ink-2">
          請假已改由出缺勤模組處理，這筆舊的請假申請只保留紀錄，不能簽核、修改或撤銷。
        </p>
      )}
      <dl className="flex flex-col gap-4">
        <Row label="申請人">{userWithDepartment(request.applicantId)}</Row>
        <Row label="送出日期">
          <span className="font-mono">{formatDateTime(request.submittedAt)}</span>
        </Row>
        <Row label="主旨">{request.subject}</Row>
        <Row label="內容說明">
          <span className="whitespace-pre-wrap">{request.description}</span>
        </Row>
        <Row label="附件">
          {request.attachments.length === 0 ? (
            <span className="text-ink-3">無</span>
          ) : (
            <div className="flex flex-wrap gap-3">
              {request.attachments.map((attachment) => (
                <AttachmentChip key={attachment.id} attachment={attachment} requestId={request.id} />
              ))}
            </div>
          )}
        </Row>
      </dl>
    </div>
  )
}

/** 退回／駁回意見橫幅；沒有可顯示的意見時不渲染 */
export function DecisionBanner({ request }: { request: ApprovalRequest }) {
  if (request.status !== 'returned' && request.status !== 'rejected') return null
  const decision = lastDecisionComment(request)
  if (!decision) return null
  const title = decision.action === 'return' ? '退回意見' : '駁回意見'

  return (
    <div role="status" className="flex items-start gap-3 rounded bg-warning-soft px-6 py-4 text-warning-strong">
      <TriangleAlert size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 text-[16px] leading-6 wrap-anywhere">
        <strong className="mr-4">
          {title}（{userName(decision.actorId)}・{formatShortDateTime(decision.at)}）
        </strong>
        {decision.comment}
      </p>
    </div>
  )
}
