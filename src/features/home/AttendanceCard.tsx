import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import type { AttendanceRow } from '../attendance/queries'

export function AttendanceCard({ today, status }: { today?: AttendanceRow; status?: string }) {
  return (
    <Link
      to="/attendance"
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
              {today.leave.length ? '請假' : today.clockIn ? (today.clockOut ? '正常出勤' : '尚未下班打卡') : '打卡未齊'}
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
