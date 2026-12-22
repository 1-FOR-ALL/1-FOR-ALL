import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { formTypeLabels, type ApprovalRequest } from '../domain/types'

export interface Column {
  header: string
  /** 設計稿欄寬：固定欄寫 '160px'，分剩下寬度的欄寫 '2fr' */
  width: string
  /** 內容區變窄時最多縮到的寬度（px） */
  min: number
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

/**
 * 簽核列表：灰底表頭，整列可點擊；hrefOf 決定點擊後前往的頁面。
 * 寬度足夠時各欄照設計稿；內容區變窄時各欄縮到 min，比 min 合計還窄時只在表格容器內水平捲動，不讓整頁變寬。
 */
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
  const gridTemplateColumns = columns.map((column) => `minmax(${column.min}px,${column.width})`).join(' ')
  // 各欄 min＋欄距 16＋左右內距 24
  const minWidth = columns.reduce((sum, column) => sum + column.min, 0) + (columns.length - 1) * 16 + 48

  return (
    <div>
      <div className="overflow-x-auto">
        <div role="table" className="w-full" style={{ minWidth }}>
          <div role="row" className="grid h-10 items-center gap-4 bg-paper-soft px-6" style={{ gridTemplateColumns }}>
            {columns.map((column) => (
              <span key={column.header} role="columnheader" className="text-[12px] font-bold text-ink-2">
                {column.header}
              </span>
            ))}
          </div>
          {rows.map((request) => (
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
          ))}
        </div>
      </div>
      {/* 放在捲動容器外，窄視窗下不必捲動就能看到完整提示 */}
      {rows.length === 0 && <p className="border-b border-line px-6 py-10 text-center text-[15px] text-ink-3">{emptyText}</p>}
    </div>
  )
}
