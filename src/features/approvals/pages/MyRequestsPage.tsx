import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Pagination } from '../components/Pagination'
import { clampPage, pageSlice } from '../components/paging'
import { MonoCell, RequestTable, SubjectCell, type Column } from '../components/RequestTable'
import { StatusTag } from '../components/StatusTag'
import { Button } from '../../../components/ui/Button'
import { PageHeader } from '../components/ui'
import { filterRequests } from '../domain/listFilters'
import { currentApproverId, ownedBy } from '../domain/selectors'
import type { RequestStatus } from '../domain/types'
import { formatShortDate, userName } from '../format'
import { approvalPaths } from '../routes'
import { useApprovals } from '../store/hooks'

const statusFilters: { value: RequestStatus; label: string }[] = [
  { value: 'draft', label: '草稿' },
  { value: 'in_review', label: '簽核中' },
  { value: 'returned', label: '已退回' },
  { value: 'approved', label: '已核准' },
  { value: 'rejected', label: '已駁回' },
  { value: 'withdrawn', label: '已撤銷' },
]

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`h-10 rounded border px-4 text-[16px] font-bold ${
        selected ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink hover:border-ink'
      }`}
    >
      {children}
    </button>
  )
}

/** 我的申請列表：狀態篩選、分頁；草稿點選進入編輯 */
export function MyRequestsPage() {
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const requests = useApprovals()
  const me = currentUser.id

  const [status, setStatus] = useState<RequestStatus | 'all'>('all')
  const [page, setPage] = useState(1)

  const mine = ownedBy(requests, me)
  const rows = filterRequests(mine, { status, applicantName: () => currentUser.name })
  const currentPage = clampPage(page, rows.length)

  const columns: Column[] = [
    { header: '狀態', width: '160px', min: 128, render: (request) => <StatusTag request={request} viewerId={me} showStage /> },
    { header: '主旨', width: '2fr', min: 160, render: (request) => <SubjectCell request={request} /> },
    {
      header: '目前簽核人',
      width: '1fr',
      min: 96,
      render: (request) => {
        const approver = currentApproverId(request)
        return approver === null ? '—' : userName(approver)
      },
    },
    { header: '申請編號', width: '200px', min: 128, render: (request) => <MonoCell>{request.number ?? '—'}</MonoCell> },
    {
      header: '送出日期',
      width: '100px',
      min: 72,
      render: (request) => <span className="font-mono font-bold">{formatShortDate(request.submittedAt)}</span>,
    },
  ]

  function select(next: RequestStatus | 'all') {
    setStatus(next)
    setPage(1)
  }

  return (
    <section className="flex flex-col gap-8 p-8">
      <PageHeader title="我的申請" actions={<Button onClick={() => navigate(approvalPaths.create)}>建立申請</Button>} />

      <div className="flex flex-wrap gap-3" role="group" aria-label="依狀態篩選">
        <Chip selected={status === 'all'} onClick={() => select('all')}>{`全部 ${mine.length}`}</Chip>
        {statusFilters.map((filter) => (
          <Chip key={filter.value} selected={status === filter.value} onClick={() => select(filter.value)}>
            {filter.label}
          </Chip>
        ))}
      </div>

      <div>
        <RequestTable
          rows={pageSlice(rows, currentPage)}
          columns={columns}
          emptyText="沒有符合的申請"
          hrefOf={(request) => (request.status === 'draft' ? approvalPaths.edit(request.id) : approvalPaths.request(request.id))}
        />
        <Pagination total={rows.length} page={currentPage} onChange={setPage} />
      </div>
    </section>
  )
}
