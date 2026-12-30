import { useAttendance } from './attendanceContext'
import type { AttendanceSource } from './storage'

const labels: Record<AttendanceSource, string> = {
  holidays: '公司行事曆',
  records: '個人出勤紀錄',
  leaveTypes: '假別選項',
  personalLeaves: '我的請假申請',
  personalCorrections: '我的補登申請',
  pendingLeaves: '待審核請假清單',
  pendingCorrections: '待審核補登清單',
  processedLeaves: '請假審核紀錄',
  processedCorrections: '補登審核紀錄',
}

export function AttendanceLoadStatus({ sources }: { sources: AttendanceSource[] }) {
  const { issues, store, limited } = useAttendance()
  return sources.map((source) => {
    const issue = issues?.[source]
    const label = labels[source]
    if (!issue)
      return limited?.[source] ? (
        <p key={source} role="status" className="my-3 text-sm text-ink-2">
          {label}已達查詢上限，僅顯示已載入的資料。
        </p>
      ) : null
    if (issue === 'loading') {
      return (
        <p key={source} role="status" className="my-3 text-sm text-ink-2">
          正在讀取{label}。
        </p>
      )
    }
    return (
      <div
        key={source}
        role="alert"
        className="my-3 flex flex-wrap items-center gap-2 rounded border border-warning/30 bg-warning/5 p-3 text-sm"
      >
        {issue === 'stale' ? (
          <span>{label}更新失敗，以下顯示上次取得的資料。</span>
        ) : (
          <span>
            {issue === 'denied' ? '你沒有權限讀取' : '無法讀取'}
            {label}。
          </span>
        )}
        <button
          type="button"
          className="font-bold underline"
          aria-label={`重新讀取${label}`}
          onClick={() => void store.remote?.retry(source)}
        >
          重新讀取
        </button>
      </div>
    )
  })
}
