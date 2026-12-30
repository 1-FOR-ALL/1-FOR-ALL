import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import type { AttendanceRow } from '../attendance/queries'

function attendanceStatus(today: AttendanceRow) {
  if (today.status === 'late') return '遲到'
  if (today.status === 'early_leave') return '早退'
  if (today.inProgress) return '出勤中'
  if (!today.clockIn && !today.clockOut && (today.status === 'leave' || (!today.hasPunchRecord && today.leave.length))) return '請假'
  if (!today.clockIn) return '打卡未齊'
  return today.clockOut ? '正常出勤' : '尚未下班打卡'
}

export function AttendanceCard({ today, status }: { today?: AttendanceRow; status?: string }) {
  return (
    <Link
      to="/attendance?view=personal"
      aria-label="查看出缺勤明細"
      className="group flex min-h-56 flex-1 flex-col gap-3 rounded-lg bg-paper-soft p-6 hover:bg-teal-50"
    >
      {today && !status ? (
        <dl className="divide-y divide-line leading-5">
          <div className="pb-1">
            <dt className="font-semibold">上班打卡</dt>
            <dd className="text-sm text-ink-2">{today.clockIn ?? '尚未打卡'}</dd>
          </div>
          <div className="py-1">
            <dt className="font-semibold">下班打卡</dt>
            <dd className="text-sm text-ink-2">{today.clockOut ?? '尚未打卡'}</dd>
          </div>
          <div className="pt-1">
            <dt className="font-semibold">出勤狀況</dt>
            <dd className="text-sm text-ink-2">
              {attendanceStatus(today)}
              {today.leave.map(({ leaveType, start, end }) => (
                <span key={leaveType + start + end} className="block font-mono tabular-nums">
                  {leaveType} {start}–{end}
                </span>
              ))}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-ink-2">{status ?? '今日尚無打卡紀錄'}</p>
      )}
      <span className="mt-auto inline-flex items-center gap-2 self-end font-semibold group-hover:underline">
        查看出缺勤明細 <ArrowRight size={16} aria-hidden="true" />
      </span>
    </Link>
  )
}
