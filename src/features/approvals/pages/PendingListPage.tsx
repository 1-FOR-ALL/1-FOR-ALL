import { useState } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { ContentTabs } from '../../../components/ui/ContentTabs'
import { Pagination } from '../components/Pagination'
import { clampPage, pageSlice } from '../components/paging'
import { MonoCell, RequestTable, SubjectCell, type Column } from '../components/RequestTable'
import { StatusTag, Tag } from '../components/StatusTag'
import { PageHeader, inputBaseClass } from '../components/ui'
import { filterRequests } from '../domain/listFilters'
import { pendingFor, reviewedBy } from '../domain/selectors'
import { formTypeLabels, formTypes, type FormType } from '../domain/types'
import { formatShortDate, userName } from '../format'
import { approvalPaths } from '../routes'
import { useApprovals } from '../store/hooks'

type TabValue = 'pending' | 'reviewed'

/** 待簽核列表：待簽核／已簽核頁籤、搜尋、表單類型篩選、分頁 */
export function PendingListPage() {
  const { currentUser } = useCurrentUser()
  const requests = useApprovals()
  const me = currentUser.id

  const [tab, setTab] = useState<TabValue>('pending')
  const [query, setQuery] = useState('')
  const [formType, setFormType] = useState<FormType | 'all'>('all')
  const [page, setPage] = useState(1)

  const pending = pendingFor(requests, me)
  const source = tab === 'pending' ? pending : reviewedBy(requests, me)
  const rows = filterRequests(source, { query, formType, applicantName: (request) => userName(request.applicantId) })
  const currentPage = clampPage(page, rows.length)

  const firstColumn: Column =
    tab === 'pending'
      ? {
          header: '目前關卡',
          width: '120px',
          min: 88,
          render: (request) => <Tag label={`第 ${(request.currentStageIndex ?? 0) + 1} 關`} tone="yellow" />,
        }
      : {
          header: '狀態',
          width: '160px',
          min: 128,
          render: (request) => <StatusTag request={request} viewerId={me} showStage />,
        }

  const columns: Column[] = [
    firstColumn,
    { header: '主旨', width: '2fr', min: 160, render: (request) => <SubjectCell request={request} /> },
    { header: '申請人', width: '1fr', min: 96, render: (request) => userName(request.applicantId) },
    { header: '申請編號', width: '200px', min: 128, render: (request) => <MonoCell>{request.number}</MonoCell> },
    {
      header: '送出日期',
      width: '100px',
      min: 72,
      render: (request) => <span className="font-mono font-bold">{formatShortDate(request.submittedAt)}</span>,
    },
  ]

  return (
    <section className="flex flex-col gap-8 p-8">
      <PageHeader title="待簽核" />
      <ContentTabs
        label="簽核狀態"
        tabs={[
          { value: 'pending', label: `待簽核 ${pending.length}` },
          { value: 'reviewed', label: '已簽核' },
        ]}
        value={tab}
        onChange={(value) => {
          setTab(value)
          setPage(1)
        }}
      />

      {/* 內容區變窄時表單類型換到搜尋框下一列 */}
      <div className="flex flex-wrap gap-6">
        <input
          type="search"
          aria-label="搜尋"
          className={`${inputBaseClass} h-9 min-w-60 flex-1`}
          placeholder="搜尋申請編號、主旨或申請人"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(1)
          }}
        />
        <select
          aria-label="表單類型"
          className={`${inputBaseClass} h-9 w-[260px] max-w-full shrink-0`}
          value={formType}
          onChange={(event) => {
            setFormType(event.target.value as FormType | 'all')
            setPage(1)
          }}
        >
          <option value="all">全部表單類型</option>
          {formTypes.map((type) => (
            <option key={type} value={type}>
              {formTypeLabels[type]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <RequestTable
          rows={pageSlice(rows, currentPage)}
          columns={columns}
          emptyText={tab === 'pending' ? '目前沒有等待您簽核的申請' : '目前沒有已簽核的申請'}
          hrefOf={(request) => approvalPaths.review(request.id)}
        />
        <Pagination total={rows.length} page={currentPage} onChange={setPage} />
      </div>
    </section>
  )
}
