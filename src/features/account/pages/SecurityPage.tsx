import { useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { StatusTag } from '../../../components/ui/StatusTag'
import { ApiError, isApiEnabled } from '../../../lib/api/client'
import { Card, ErrorBanner, Page } from '../components/ui'
import { loginRecordsOf, recentLoginRecords, type LoginRecord } from '../data/accountMock'
import {
  API_OLD_PASSWORD_BANNER,
  API_OUTCOME_UNKNOWN,
  isOutcomeUnknown,
  isPasswordChangeLocked,
  isWrongCurrentPassword,
  markPasswordChangeSeen,
  subscribePasswordChange,
  unseenPasswordChange,
} from '../data/passwordApi'
import { useApiLoginRecords } from '../data/useApiLoginRecords'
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

/**
 * 後端模式：變更密碼頁送出後就離開、之後才完成的結果，在這裡顯示，按「知道了」才移除；
 * 結果不明時一直顯示，直到重新登入（見 isPasswordChangeLocked），提醒不要再用原本的舊密碼送出
 */
function ApiPasswordChangeNotice({ userId }: { userId: number }) {
  const unseen = useSyncExternalStore(subscribePasswordChange, () => unseenPasswordChange(userId))
  const locked = useSyncExternalStore(subscribePasswordChange, () => isPasswordChangeLocked(userId))
  if (locked) return <ErrorBanner title={API_OUTCOME_UNKNOWN.title} message={API_OUTCOME_UNKNOWN.message} />
  if (!unseen) return null
  const notice = changeNotice(unseen.failure)
  return (
    <div
      role={notice.ok ? 'status' : 'alert'}
      className={`flex min-h-12 flex-wrap items-center gap-3 rounded px-4 py-3 text-[15px] leading-6 ${
        notice.ok ? 'bg-teal-50 text-teal-800' : 'bg-warning-soft text-warning-strong'
      }`}
    >
      <p className="min-w-0 flex-1">
        <span className="font-bold">{notice.title}</span>
        <span className="ml-3">{notice.message}</span>
      </p>
      <Button variant="text" onClick={() => markPasswordChangeSeen(userId, unseen)}>
        知道了
      </Button>
    </div>
  )
}

/** 離開變更密碼頁後才完成的結果要怎麼說；結果不明另由鎖住時的提示顯示 */
function changeNotice(failure: { error: unknown } | null): { ok: boolean; title: string; message: string } {
  if (failure === null) return { ok: true, title: '密碼已變更', message: '新密碼已生效，下次登入請使用新密碼。' }
  const { error } = failure
  if (isWrongCurrentPassword(error))
    return { ok: false, title: '密碼尚未變更', message: `${API_OLD_PASSWORD_BANNER.title}，${API_OLD_PASSWORD_BANNER.message}` }
  if (isOutcomeUnknown(error)) return { ok: false, ...API_OUTCOME_UNKNOWN }
  if (error instanceof ApiError && error.status === 400)
    return { ok: false, title: '密碼尚未變更', message: '新密碼不符合規則，請重新變更。' }
  if (error instanceof ApiError && error.status === 401)
    return { ok: false, title: '密碼尚未變更', message: '登入已失效，請重新登入後再變更。' }
  return { ok: false, title: '密碼尚未變更', message: '無法變更密碼，請稍後再試。' }
}

/** 登入紀錄表格，示範模式與後端模式共用；沒有紀錄時保留標題列，下方顯示 empty */
function LoginRecordsTable({ records, empty }: { records: LoginRecord[]; empty?: string }) {
  return (
    <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="登入紀錄">
      <div role="table" aria-label="登入紀錄" className="min-w-148">
        <div role="row" className={`${columns} h-10 bg-paper-soft text-[12px] leading-4 font-bold text-ink-2`}>
          <span role="columnheader">登入時間</span>
          <span role="columnheader">裝置 / 瀏覽器</span>
          <span role="columnheader">IP 位址</span>
          <span role="columnheader">狀態</span>
        </div>
        {records.map((record, index) => (
          <div
            role="row"
            key={record.id ?? `${record.time}-${record.ip}-${index}`}
            className={`${columns} min-h-12 border-b border-line py-3`}
          >
            <span role="cell" className="font-mono text-[13px] font-medium">
              {formatCompactDateTime(record.time)}
            </span>
            <span role="cell" className="text-[15px]">
              {record.device}
            </span>
            {/* 完整的 IPv6 比欄寬長，在欄內換行，不蓋住右邊的狀態 */}
            <span role="cell" className="font-mono text-[13px] font-medium break-all">
              {record.ip}
            </span>
            <span role="cell">
              {record.status === 'success' ? <StatusTag type="已完成">成功</StatusTag> : <StatusTag type="退回錯誤">失敗</StatusTag>}
            </span>
          </div>
        ))}
      </div>
      {records.length === 0 && empty && <p className="px-4 py-4 text-[15px] leading-6 text-ink-2">{empty}</p>}
    </div>
  )
}

/** 示範模式：固定的範例紀錄，所有帳號相同，不記錄實際登入 */
function DemoLoginRecords({ userId }: { userId: number }) {
  return (
    <>
      <p className="mt-1 text-[13px] leading-5 text-ink-2">示範資料：以下為固定的範例紀錄，不會記錄實際登入。</p>
      <LoginRecordsTable records={recentLoginRecords(loginRecordsOf(userId))} />
    </>
  )
}

/** 後端模式：本人最近的登入紀錄來自 GET /api/auth/me/login-records */
function ApiLoginRecords() {
  const { state, reload } = useApiLoginRecords(useIsActiveTab())
  if (state.status === 'loading') {
    return (
      <p className="mt-5 text-[15px] leading-6" role="status">
        正在讀取登入紀錄…
      </p>
    )
  }
  if (state.status === 'passwordChangeRequired') {
    return (
      <p className="mt-5 text-[15px] leading-6" role="status">
        請先變更密碼後再查看登入紀錄
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-2" role="status">
        <p className="text-[15px] leading-6">目前無法取得登入紀錄，請稍後再試</p>
        <Button variant="text" onClick={reload}>
          重新讀取
        </Button>
      </div>
    )
  }
  return (
    <>
      {/* 重新取得失敗：保留上一次的紀錄，說明可能不是最新的 */}
      {state.stale && (
        <div className="mt-1 flex flex-wrap items-center gap-2" role="status">
          <p className="text-[13px] leading-5 text-ink-2">目前無法取得最新的登入紀錄，以下可能不是最新的</p>
          <Button variant="text" onClick={reload}>
            重新讀取
          </Button>
        </div>
      )}
      <LoginRecordsTable records={state.records} empty="目前沒有登入紀錄" />
    </>
  )
}

/** 密碼與隱私：密碼狀態與最近 7 筆登入紀錄（示範模式為固定範例，後端模式為本人的實際登入） */
export function SecurityPage() {
  const navigate = useNavigate()
  const { currentUser } = useCurrentUser()

  return (
    <Page title="密碼與隱私">
      {isApiEnabled() && <ApiPasswordChangeNotice userId={currentUser.id} />}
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
        {isApiEnabled() ? <ApiLoginRecords /> : <DemoLoginRecords userId={currentUser.id} />}
      </Card>
    </Page>
  )
}
