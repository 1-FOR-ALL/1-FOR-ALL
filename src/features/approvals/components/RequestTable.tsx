import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { formTypeLabels, type ApprovalRequest } from '../domain/types'

export interface Column {
  header: string
  /** grid 欄寬，例如 '160px' 或 'minmax(0,2fr)' */
  width: string
  render: (request: ApprovalRequest) => ReactNode
}

/** 主旨欄：「表單類型｜主旨」粗體 */
export function SubjectCell({ request }: { request: ApprovalRequest }) {
  return (
    <span className="truncate font-bold text-ink">
      {formTypeLabels[request.formType]}
      <span className="px-1 font-normal text-ink-3">｜</span>
      {request.subject}
    </span>
  )
}

export function MonoCell({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[13px] text-ink">{children}</span>
}

/** 簽核列表：灰底表頭，整列可點擊；hrefOf 決定點擊後前往的頁面 */
export function RequestTable({
  rows,
  columns,
  hrefOf,
  emptyText,
}: {
  rows: ApprovalRequest[]
  columns: Column[]
  hrefOf: (request: ApprovalRequest) => string
  emptyText: string
}) {
  const navigate = useNavigate()
  const gridTemplateColumns = columns.map((column) => column.width).join(' ')

  return (
    <div role="table" className="w-full">
      <div role="row" className="grid h-10 items-center gap-4 bg-paper-soft px-6" style={{ gridTemplateColumns }}>
        {columns.map((column) => (
          <span key={column.header} role="columnheader" className="text-[12px] font-bold text-ink-2">
            {column.header}
          </span>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="border-b border-line px-6 py-10 text-center text-[15px] text-ink-3">{emptyText}</p>
      ) : (
        rows.map((request) => (
          <div
            key={request.id}
            role="row"
            tabIndex={0}
            onClick={() => navigate(hrefOf(request))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') navigate(hrefOf(request))
            }}
            className="grid min-h-12 cursor-pointer items-center gap-4 border-b border-line px-6 py-2 text-[15px] hover:bg-yellow-50 focus:bg-yellow-50 focus:outline-none"
            style={{ gridTemplateColumns }}
          >
            {columns.map((column) => (
              <span key={column.header} role="cell" className="flex min-w-0 items-center">
                {column.render(request)}
              </span>
            ))}
          </div>
        ))
      )}
    </div>
  )
}
