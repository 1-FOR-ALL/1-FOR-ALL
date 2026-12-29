import type { ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import { ApprovalNotFound } from '../pages/ApprovalNotFound'
import { getApprovalStore } from '../store/approvalStore'
import { useApprovalsStatus, type MissingRequest } from '../store/hooks'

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

/** 後端模式第一次讀取清單時顯示載入中，讀不到時顯示錯誤與重新載入；讀到之後（以及示範模式）直接顯示內容 */
export function ApprovalsLoadGate({ children }: { children: ReactNode }) {
  const status = useApprovalsStatus()
  if (status === 'loading' || status === 'idle') return <Loading />
  if (status === 'error') return <LoadFailed onRetry={() => void getApprovalStore().reload()} />
  return children
}

/** 申請不在清單裡時：補讀中、讀不到（可重試）或確定找不到 */
export function MissingRequestState({ missing, onRetry }: { missing: MissingRequest; onRetry: () => void }) {
  if (missing === 'loading') return <Loading />
  if (missing === 'error') return <LoadFailed onRetry={onRetry} />
  return <ApprovalNotFound />
}
