import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { StatusTag } from '../../../components/ui/StatusTag'
import { isApiEnabled } from '../../../lib/api/client'
import { Card, Page } from '../components/ui'
import { loginRecordsOf, recentLoginRecords } from '../data/accountMock'
import { API_PASSWORD_STALE, API_PASSWORD_UNAVAILABLE, useApiPasswordStatus } from '../data/useApiPasswordStatus'
import { PASSWORD_UNREADABLE, usePasswordStatus } from '../data/usePasswordStatus'
import { formatCompactDateTime, formatDate, formatDateTime, passwordDueDate } from '../dates'
import { accountPaths } from '../routes'
import { useIsActiveTab } from '../tabs/activeTab'

// 寬螢幕維持原本欄寬（280／320／240），內容區變窄時各欄縮到最小寬度；
// 比各欄最小寬度合計（min-w-148，592px）還窄時，只在表格容器內水平捲動
const columns = 'grid grid-cols-[minmax(152px,280px)_minmax(168px,320px)_minmax(128px,240px)_minmax(64px,1fr)] items-center gap-4 px-4'

/** 示範模式：密碼資料由登入模組管理（localStorage `eip.login.v1`），密碼每 3 個月須變更 */
function DemoPasswordStatus({ userId }: { userId: number }) {
  const { changedAt, unreadable } = usePasswordStatus(userId)
  if (unreadable) {
    return (
      <p className="mt-1 text-[15px] leading-6" role="status">
        {PASSWORD_UNREADABLE}
      </p>
    )
  }
  return (
    <>
      <p className="mt-1 text-[15px] leading-6">上次變更時間：{formatDateTime(changedAt)}</p>
      <p className="mt-1 text-[13px] leading-5 text-ink-2">密碼每 3 個月須變更・下次到期日：{formatDate(passwordDueDate(changedAt))}</p>
    </>
  )
}

/** 後端模式：上次變更時間來自後端；後端沒有密碼到期規則，不顯示到期日 */
function ApiPasswordStatusText() {
  const { state, reload } = useApiPasswordStatus(useIsActiveTab())
  if (state.status === 'loading') {
    return (
      <p className="mt-1 text-[15px] leading-6" role="status">
        正在讀取密碼資料…
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="mt-1 flex flex-wrap items-center gap-2" role="status">
        <p className="text-[15px] leading-6">{API_PASSWORD_UNAVAILABLE}</p>
        <Button variant="text" onClick={reload}>
          重新讀取
        </Button>
      </div>
    )
  }
  const { changedAt, stale } = state
  return (
    <>
      <p className="mt-1 text-[15px] leading-6">
        上次變更時間：{changedAt === null ? '尚未變更過密碼' : changedAt === undefined ? '—' : formatDateTime(changedAt)}
      </p>
      {/* 重新取得失敗：保留上一次的時間，說明可能不是最新的 */}
      {stale && (
        <div className="mt-1 flex flex-wrap items-center gap-2" role="status">
          <p className="text-[13px] leading-5 text-ink-2">{API_PASSWORD_STALE}</p>
          <Button variant="text" onClick={reload}>
            重新讀取
          </Button>
        </div>
      )}
    </>
  )
}

/** 密碼與隱私：密碼狀態與最近 7 筆登入紀錄（示範資料，不記錄實際登入） */
export function SecurityPage() {
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()
  const records = recentLoginRecords(loginRecordsOf(currentUser.id))

  return (
    <Page title="密碼與隱私">
      <Card className="flex items-center gap-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] leading-6 font-bold">密碼</h2>
          {isApiEnabled() ? <ApiPasswordStatusText /> : <DemoPasswordStatus userId={currentUser.id} />}
        </div>
        <Button className="h-11 px-4" onClick={() => navigate(accountPaths.password)}>
          變更密碼
        </Button>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] leading-6 font-bold">登入紀錄</h2>
          <p className="text-[13px] leading-5 text-ink-2">顯示最近 7 筆</p>
        </div>
        <p className="mt-1 text-[13px] leading-5 text-ink-2">示範資料：以下為固定的範例紀錄，不會記錄實際登入。</p>
        <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="登入紀錄">
          <div role="table" aria-label="登入紀錄" className="min-w-148">
            <div role="row" className={`${columns} h-10 bg-paper-soft text-[12px] leading-4 font-bold text-ink-2`}>
              <span role="columnheader">登入時間</span>
              <span role="columnheader">裝置 / 瀏覽器</span>
              <span role="columnheader">IP 位址</span>
              <span role="columnheader">狀態</span>
            </div>
            {records.map((record) => (
              <div role="row" key={`${record.time}-${record.ip}`} className={`${columns} h-12 border-b border-line`}>
                <span role="cell" className="font-mono text-[13px] font-medium">
                  {formatCompactDateTime(record.time)}
                </span>
                <span role="cell" className="text-[15px]">
                  {record.device}
                </span>
                <span role="cell" className="font-mono text-[13px] font-medium">
                  {record.ip}
                </span>
                <span role="cell">
                  {record.status === 'success' ? <StatusTag type="已完成">成功</StatusTag> : <StatusTag type="退回錯誤">失敗</StatusTag>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </Page>
  )
}
