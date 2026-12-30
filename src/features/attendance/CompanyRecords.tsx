import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { attendanceError, companyAttendance, currentDay } from './attendanceApi'
import { formatDepartment } from './format'
import { isDate } from './model'

const labels: Record<string, string> = {
  normal: '正常',
  late: '遲到',
  early_leave: '早退',
  missing_punch: '缺卡',
  in_progress: '上班中',
  absent: '缺勤',
}

export function CompanyRecords() {
  const [date, setDate] = useState(currentDay)
  const [revision, setRevision] = useState(0)
  return (
    <section>
      <h2 className="border-b-2 border-ink pb-3 text-xl font-black">全公司打卡紀錄</h2>
      <div className="my-4 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold">
          出勤日期
          <input
            type="date"
            className="ml-2 rounded border border-line px-2 py-1"
            value={date}
            max={currentDay()}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>
          重新讀取
        </Button>
      </div>
      {isDate(date) && date <= currentDay() ? (
        <DailyRecords key={date + '-' + revision} date={date} />
      ) : (
        <p role="status">請選擇今天或更早的日期。</p>
      )}
    </section>
  )
}

function DailyRecords({ date }: { date: string }) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof companyAttendance>>>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    companyAttendance(date)
      .then((data) => {
        if (active) setRows(data)
      })
      .catch((failure) => {
        if (active) setError(attendanceError(failure))
      })
    return () => {
      active = false
    }
  }, [date])
  if (error) return <p role="alert">{error}</p>
  if (!rows) return <p role="status">正在讀取打卡紀錄…</p>
  if (!rows.length) return <p>當日沒有打卡紀錄。</p>
  return (
    <>
      <p className="text-sm text-ink-2">
        已載入 {rows.length} 筆{rows.length >= 500 && '，已達查詢上限，可能還有其他紀錄。'}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table aria-label="全公司打卡紀錄" className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-paper-soft">
            <tr>
              {['員工編號', '姓名', '部門', '上班', '下班', '狀態'].map((label) => (
                <th key={label} className="p-3" scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line">
                {[
                  row.employeeNumber,
                  row.name,
                  formatDepartment(row.department),
                  row.clockIn,
                  row.clockOut,
                  labels[row.status] ?? row.status,
                ].map((value, index) => (
                  <td key={index} className="p-3">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
