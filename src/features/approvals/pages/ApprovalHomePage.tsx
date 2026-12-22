import { ChevronRight, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { MonoCell, RequestTable, SubjectCell, type Column } from '../components/RequestTable'
import { StatusTag } from '../components/StatusTag'
import { Button } from '../../../components/ui/Button'
import { PageHeader, SectionTitle } from '../components/ui'
import { progressText, recentActivity } from '../domain/homeRows'
import { isAwaiting, ownedBy, pendingFor } from '../domain/selectors'
import { formatShortDate, userName } from '../format'
import { approvalPaths } from '../routes'
import { useApprovals } from '../store/hooks'

function SummaryCard({ title, count, caption, to }: { title: string; count: number; caption: string; to: string }) {
  return (
    <Link to={to} className="flex items-center justify-between rounded-lg border border-line bg-paper px-6 py-8 hover:border-ink">
      <div>
        <p className="text-[16px] font-bold text-ink">{title}</p>
        <p className="mt-3 text-[40px] leading-[48px] font-black text-ink">{count}</p>
        <p className="mt-2 text-[15px] text-ink-2">{caption}</p>
      </div>
      <ChevronRight size={24} className="text-ink" aria-hidden="true" />
    </Link>
  )
}

/** 簽核系統首頁：待簽核／我的申請數量卡片與最近動態 */
export function ApprovalHomePage() {
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const requests = useApprovals()
  const me = currentUser.id

  const pendingCount = pendingFor(requests, me).length
  const inReviewCount = ownedBy(requests, me).filter((request) => request.status === 'in_review').length
  const rows = recentActivity(requests, me)

  const columns: Column[] = [
    { header: '狀態', width: '120px', min: 88, render: (request) => <StatusTag request={request} viewerId={me} /> },
    { header: '主旨', width: '2fr', min: 160, render: (request) => <SubjectCell request={request} /> },
    {
      header: '申請人／進度',
      width: '1.6fr',
      min: 128,
      render: (request) => <span className="text-ink">{progressText(request, me, userName(request.applicantId))}</span>,
    },
    { header: '申請編號', width: '200px', min: 128, render: (request) => <MonoCell>{request.number ?? '—'}</MonoCell> },
    {
      header: '送出日期',
      width: '100px',
      min: 72,
      render: (request) => <span className="font-mono font-bold">{formatShortDate(request.submittedAt)}</span>,
    },
  ]

  return (
    <section className="flex flex-col gap-8 p-8">
      <PageHeader
        title="文件簽核"
        actions={
          <Button onClick={() => navigate(approvalPaths.create)}>
            <Plus size={18} aria-hidden="true" />
            建立申請
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-6">
        <SummaryCard title="待簽核" count={pendingCount} caption="件等待您簽核" to={approvalPaths.pending} />
        <SummaryCard title="我的申請" count={inReviewCount} caption="件進行中" to={approvalPaths.mine} />
      </div>

      <div className="flex flex-col gap-6">
        <SectionTitle>最近動態</SectionTitle>
        <RequestTable
          rows={rows}
          columns={columns}
          emptyText="目前沒有簽核動態"
          hrefOf={(request) => {
            if (isAwaiting(request, me)) return approvalPaths.review(request.id)
            if (request.status === 'draft') return approvalPaths.edit(request.id)
            return approvalPaths.request(request.id)
          }}
        />
      </div>
    </section>
  )
}
