import type { ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import { ApprovalNotFound } from '../pages/ApprovalNotFound'
import { getApprovalStore } from '../store/approvalStore'
import { useApprovalsSkipped, useApprovalsStatus, type MissingRequest } from '../store/hooks'

function Loading() {
  return (
    <section className="p-8">
      <p role="status" className="text-[15px] text-ink-2">
        載入中…
      </p>
    </section>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="flex flex-col items-start gap-4 p-8">
      <p role="alert" className="text-[15px] text-warning">
        無法載入簽核資料，請稍後再試
      </p>
      <Button variant="secondary" onClick={onRetry}>
        重新載入
      </Button>
    </section>
  )
}

/** 清單有申請格式不正確、略過沒顯示時的提示 */
export const SKIPPED_MESSAGE = '有申請的資料格式不正確，暫時無法顯示；其他申請照常顯示，請稍後重新載入或聯絡系統管理員'

/**
 * 後端模式第一次讀取清單時顯示載入中，讀不到時顯示錯誤與重新載入；讀到之後（以及示範模式）直接顯示內容。
 * 有申請因格式不正確被略過時，在內容上方提示
 */
export function ApprovalsLoadGate({ children }: { children: ReactNode }) {
  const status = useApprovalsStatus()
  const skipped = useApprovalsSkipped()
  if (status === 'loading' || status === 'idle') return <Loading />
  if (status === 'error') return <LoadFailed onRetry={() => void getApprovalStore().reload()} />
  if (!skipped) return children
  return (
    <>
      <p role="status" className="mx-8 mt-6 rounded border border-line bg-paper-soft px-4 py-3 text-[15px] text-warning">
        {SKIPPED_MESSAGE}
      </p>
      {children}
    </>
  )
}

/** 申請不在清單裡時：補讀中、讀不到（可重試）或確定找不到 */
export function MissingRequestState({ missing, onRetry }: { missing: MissingRequest; onRetry: () => void }) {
  if (missing === 'loading') return <Loading />
  if (missing === 'error') return <LoadFailed onRetry={onRetry} />
  return <ApprovalNotFound />
}
