import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { StatusTag } from '../../components/ui/StatusTag'
import type { AttendanceRow } from '../attendance/queries'

const demoPunches = { clockIn: '09:00', clockOut: '18:00', leave: [] }

export function AttendanceCard({ today, status }: { today?: AttendanceRow; status?: string }) {
  const [simulate, setSimulate] = useState(false)
  const record = import.meta.env.DEV && simulate ? demoPunches : status ? undefined : today

  return (
    <div className="flex min-h-56 flex-1 flex-col gap-3 rounded-lg bg-paper-soft p-6">
      {simulate && (
        <div>
          <StatusTag type="範圍">本次測試資料</StatusTag>
        </div>
      )}
      {record ? (
        <dl className="divide-y divide-line">
          <div className="py-2 first:pt-0">
            <dt className="font-semibold">上班打卡</dt>
            <dd className="text-sm text-ink-2">{record.clockIn ?? '尚未打卡'}</dd>
          </div>
          <div className="py-2">
            <dt className="font-semibold">下班打卡</dt>
            <dd className="text-sm text-ink-2">{record.clockOut ?? '尚未打卡'}</dd>
          </div>
          <div className="pt-2">
            <dt className="font-semibold">出勤狀況</dt>
            <dd className="text-sm text-ink-2">
              {record.leave.length ? '請假' : record.clockIn && record.clockOut ? '正常出勤' : '打卡未齊'}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-ink-2">{status ?? '今日尚無打卡紀錄'}</p>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        {import.meta.env.DEV && (
          <Button variant="text" className="px-2 text-sm" onClick={() => setSimulate(!simulate)}>
            {simulate ? '清除模擬' : '模擬今日打卡'}
          </Button>
        )}
        <Link to="/attendance" className="inline-flex items-center gap-2 font-semibold hover:underline">
          查看出缺勤明細 <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </div>
  )
}
