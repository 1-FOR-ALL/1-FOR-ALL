import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { formatShortDate } from './format'
import { PUNCH_LABELS, type AttendanceRequest, type Punch } from './model'
import { RECORDS_PER_PAGE, type AttendanceRecordList } from './queries'
import { AttendanceTag } from './AttendanceTag'

const punches: readonly Punch[] = ['clockIn', 'clockOut']

export function AttendanceRecords({
  records,
  pending = [],
  onCorrection,
  focusDate,
}: {
  records: AttendanceRecordList
  pending?: AttendanceRequest[]
  onCorrection?: (date: string, punch: Punch) => void
  focusDate?: string
}) {
  const [selectedPage, setPage] = useState(() => {
    const index = focusDate ? records.indexOf(focusDate) : 0
    return Math.floor(Math.max(0, index) / RECORDS_PER_PAGE) + 1
  })
  const pageCount = Math.ceil(records.count / RECORDS_PER_PAGE)
  const page = Math.min(selectedPage, Math.max(1, pageCount))
  const offset = (page - 1) * RECORDS_PER_PAGE
  const visible = records.slice(offset, RECORDS_PER_PAGE)
  const pageNumbers =
    pageCount <= 5
      ? Array.from({ length: pageCount }, (_, index) => index + 1)
      : [...new Set([1, page - 1, page, page + 1, pageCount])].filter((number) => number >= 1 && number <= pageCount)
  return (
    <section className="mt-7">
      <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">出缺勤紀錄</h2>
      <div className="mt-3.5 overflow-x-auto border-x border-t border-line">
        <table aria-label="出缺勤紀錄" className="attendance-table min-w-[540px] table-fixed">
          <thead>
            <tr>
              <th scope="col" className="w-[20.3%]">
                日期
              </th>
              <th scope="col" className="w-[16.8%]">
                上班
              </th>
              <th scope="col" className="w-[16.8%]">
                下班
              </th>
              <th scope="col">狀態</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((record) => {
              const missing = record.hasPunchRecord ? punches.filter((punch) => record[punch] === null) : []
              return (
                <tr key={record.date}>
                  <td className="attendance-number">{formatShortDate(record.date)}</td>
                  <td className="attendance-number">{record.clockIn ?? '—'}</td>
                  <td className="attendance-number">{record.clockOut ?? '—'}</td>
                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      {missing.length > 0 ? (
                        <AttendanceTag tone="missing">異常</AttendanceTag>
                      ) : (
                        record.hasPunchRecord && <AttendanceTag>正常</AttendanceTag>
                      )}
                      {record.corrected && <AttendanceTag tone="approved">補登已核准</AttendanceTag>}
                      {record.leave.map((leave, index) => (
                        <div key={index} className="flex flex-wrap items-center gap-2">
                          <AttendanceTag tone="approved">請假</AttendanceTag>
                          <span className="attendance-number text-xs">
                            {leave.leaveType}｜{leave.start}–{leave.end}
                          </span>
                        </div>
                      ))}
                      {missing.map((punch) => {
                        const hasPending = pending.some(
                          ({ application }) =>
                            application.type === 'correction' && application.date === record.date && application.punch === punch,
                        )
                        return (
                          <div key={punch} className="flex items-center gap-2">
                            <AttendanceTag tone="missing">缺{PUNCH_LABELS[punch]}打卡</AttendanceTag>
                            {onCorrection &&
                              (hasPending ? (
                                <AttendanceTag tone="pending">補登待審核</AttendanceTag>
                              ) : (
                                <button
                                  type="button"
                                  className="rounded-sm px-1 py-1 text-sm font-bold text-yellow-800 hover:underline"
                                  aria-label={`申請補登 ${formatShortDate(record.date)} ${PUNCH_LABELS[punch]}`}
                                  aria-haspopup="dialog"
                                  onClick={() => onCorrection(record.date, punch)}
                                >
                                  申請補登 →
                                </button>
                              ))}
                          </div>
                        )
                      })}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {records.count === 0 && <p className="border-b border-line p-6 text-sm text-ink-2">目前沒有出缺勤紀錄。</p>}
      </div>
      {records.count > 0 && (
        <nav aria-label="出缺勤紀錄分頁" className="mt-5 flex flex-wrap items-center justify-center gap-3 text-sm">
          <p className="attendance-number text-ink-2">
            第 {offset + 1}–{offset + visible.length} 筆，共 {records.count} 筆
          </p>
          <div className="flex gap-2">
            {pageNumbers.map((number, index) => (
              <div key={number} className="flex items-center gap-2">
                {index > 0 && number - pageNumbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
                <Button
                  variant={page === number ? 'primary' : 'secondary'}
                  aria-label={`第 ${number} 頁`}
                  aria-current={page === number ? 'page' : undefined}
                  className="attendance-pager-button attendance-number"
                  onClick={() => setPage(number)}
                >
                  {number}
                </Button>
              </div>
            ))}
          </div>
        </nav>
      )}
    </section>
  )
}
