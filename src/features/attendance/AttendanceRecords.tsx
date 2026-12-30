import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Pagination } from '../../components/ui/Pagination'
import { formatShortDate } from './format'
import { correctionTimes, PUNCH_LABELS, type AttendanceRequest, type Punch } from './model'
import { isAttendanceAnomaly, RECORDS_PER_PAGE, type AttendanceRecordList, type AttendanceRow } from './queries'
import { AttendanceTag } from './AttendanceTag'

const punches: readonly Punch[] = ['clockIn', 'clockOut']

export function AttendanceRecords({
  records,
  title = '出缺勤紀錄',
  pending = [],
  canCorrect,
  onCorrection,
  focusDate,
  stackOnNarrow = false,
  emptyMessage = '目前沒有出缺勤紀錄。',
}: {
  records: AttendanceRecordList
  title?: string
  pending?: AttendanceRequest[]
  canCorrect?: (date: string) => boolean
  onCorrection?: (date: string, punch: Punch) => void
  focusDate?: string
  stackOnNarrow?: boolean
  emptyMessage?: string
}) {
  const [selectedPage, setPage] = useState(() => {
    const index = focusDate ? records.indexOf(focusDate) : 0
    return Math.floor(Math.max(0, index) / RECORDS_PER_PAGE) + 1
  })
  const [pageInput, setPageInput] = useState<string | null>(null)
  const pageCount = Math.ceil(records.count / RECORDS_PER_PAGE)
  const page = Math.min(selectedPage, Math.max(1, pageCount))
  const offset = (page - 1) * RECORDS_PER_PAGE
  const visible = records.slice(offset, RECORDS_PER_PAGE)
  function changePage(number: number) {
    setPage(number)
    setPageInput(null)
  }
  return (
    <section className={stackOnNarrow ? '@container mt-7' : 'mt-7'}>
      <h2 className="border-b-2 border-ink pb-3 text-xl leading-7 font-black">{title}</h2>
      {stackOnNarrow && visible.length > 0 && (
        <ul aria-label={title} className="mt-3.5 divide-y divide-line rounded border border-line @[542px]:hidden">
          {visible.map((record) => (
            <li key={record.date} className="attendance-card wrap-anywhere space-y-2 px-1 py-3 text-sm @[112px]:px-2">
              <p className="font-mono tabular-nums font-bold">{formatShortDate(record.date)}</p>
              <dl className="grid gap-x-3 gap-y-1 @[112px]:grid-cols-[max-content_minmax(0,1fr)] @[112px]:items-baseline @[112px]:gap-y-2">
                <dt className="text-ink-2">上班</dt>
                <dd className="font-mono tabular-nums">{record.clockIn ?? '—'}</dd>
                <dt className="text-ink-2">下班</dt>
                <dd className="font-mono tabular-nums">{record.clockOut ?? '—'}</dd>
                <dt className="text-ink-2 @[112px]:col-span-2">狀態</dt>
                <dd className="min-w-0 @[112px]:col-span-2">
                  <RecordStatus
                    record={record}
                    pending={pending}
                    onCorrection={canCorrect?.(record.date) === false ? undefined : onCorrection}
                  />
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
      <div className={`mt-3.5 overflow-x-auto border-x border-t border-line ${stackOnNarrow ? 'hidden @[542px]:block' : ''}`}>
        <table
          aria-label={title}
          className="w-full border-collapse [&_th]:bg-paper-soft [&_th]:font-bold [&_tr>*]:h-12 [&_tr>*]:border-b [&_tr>*]:border-line [&_tr>*]:px-4 [&_tr>*]:py-1 [&_tr>*]:text-left [&_tr>*]:align-middle min-w-[540px] table-fixed"
        >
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
            {visible.map((record) => (
              <tr key={record.date}>
                <td className="font-mono tabular-nums">{formatShortDate(record.date)}</td>
                <td className="font-mono tabular-nums">{record.clockIn ?? '—'}</td>
                <td className="font-mono tabular-nums">{record.clockOut ?? '—'}</td>
                <td>
                  <RecordStatus
                    record={record}
                    pending={pending}
                    onCorrection={canCorrect?.(record.date) === false ? undefined : onCorrection}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {records.count === 0 && (
        <p
          className={`border border-line p-6 text-sm text-ink-2 ${stackOnNarrow ? 'mt-3.5 @[542px]:mt-0 @[542px]:border-t-0' : 'border-t-0'}`}
        >
          {emptyMessage}
        </p>
      )}
      {records.count > 0 && (
        <div
          className={`mt-5 flex flex-wrap items-center justify-center gap-3 text-sm ${stackOnNarrow ? 'wrap-anywhere [&_nav]:min-w-0 [&_nav]:flex-wrap [&_nav]:justify-center' : ''}`}
        >
          <p className="font-mono tabular-nums text-ink-2">
            第 {offset + 1}–{offset + visible.length} 筆，共 {records.count} 筆
          </p>
          {pageCount <= 5 ? (
            <Pagination page={page} pageCount={pageCount} onChange={changePage} />
          ) : (
            <nav aria-label="出缺勤紀錄分頁">
              <form
                className="flex max-w-full flex-wrap items-center gap-2 [&_button]:h-auto [&_button]:min-h-9 [&_button]:max-w-full [&_button]:whitespace-normal"
                onSubmit={(event) => {
                  event.preventDefault()
                  const target = Number(pageInput ?? page)
                  if (Number.isInteger(target) && target >= 1 && target <= pageCount) changePage(target)
                }}
              >
                <Button variant="secondary" disabled={page === 1} onClick={() => changePage(page - 1)}>
                  上一頁
                </Button>
                <label className="flex max-w-full min-w-0 items-center gap-1">
                  第
                  <input
                    className="h-9 w-22 min-w-0 rounded border border-line px-2 font-mono"
                    name="page"
                    type="number"
                    min={1}
                    max={pageCount}
                    value={pageInput ?? page}
                    onChange={(event) => setPageInput(event.target.value)}
                    required
                    aria-label="頁碼"
                  />
                  頁
                </label>
                <Button type="submit" variant="text">
                  前往
                </Button>
                <Button variant="secondary" disabled={page === pageCount} onClick={() => changePage(page + 1)}>
                  下一頁
                </Button>
              </form>
            </nav>
          )}
        </div>
      )}
    </section>
  )
}

function RecordStatus({
  record,
  pending,
  onCorrection,
}: {
  record: AttendanceRow
  pending: AttendanceRequest[]
  onCorrection?: (date: string, punch: Punch) => void
}) {
  const missing = record.hasPunchRecord && !record.inProgress ? punches.filter((punch) => record[punch] === null) : []
  const anomaly = record.hasPunchRecord && isAttendanceAnomaly(record)
  const label = record.status === 'late' ? '遲到' : record.status === 'early_leave' ? '早退' : '異常'
  return (
    <div className="flex flex-wrap items-center gap-2">
      {anomaly && <AttendanceTag tone="missing">{label}</AttendanceTag>}
      {record.inProgress && <AttendanceTag tone="pending">出勤中</AttendanceTag>}
      {record.hasPunchRecord && !anomaly && !record.inProgress && <AttendanceTag>正常</AttendanceTag>}
      {record.corrected && <AttendanceTag tone="approved">補登已核准</AttendanceTag>}
      {record.status === 'leave' && !record.leave.length && <AttendanceTag tone="approved">請假</AttendanceTag>}
      {record.leave.map((leave, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2">
          <AttendanceTag tone="approved">請假</AttendanceTag>
          <span className="font-mono tabular-nums text-xs">
            {leave.leaveType}｜{leave.start}–{leave.end}
          </span>
        </div>
      ))}
      {missing.map((punch) => {
        if (record.completedCorrections?.includes(punch)) {
          return (
            <AttendanceTag key={punch} tone="approved">
              {PUNCH_LABELS[punch]}補登已完成，等待出勤同步
            </AttendanceTag>
          )
        }
        const matching = pending.find(
          ({ application }) =>
            application.type === 'correction' &&
            application.date === record.date &&
            correctionTimes(application).some(([field]) => field === punch),
        )
        return (
          <div key={punch} className="flex flex-wrap items-center gap-2">
            <AttendanceTag tone="missing">缺{PUNCH_LABELS[punch]}打卡</AttendanceTag>
            {matching || record.pendingCorrections?.includes(punch) ? (
              <AttendanceTag tone="pending">{matching?.remote?.awaitingStatus ? '補登狀態暫時無法確認' : '補登待審核'}</AttendanceTag>
            ) : (
              onCorrection && (
                <button
                  type="button"
                  className="rounded-sm px-1 py-1 text-sm font-bold text-yellow-800 hover:underline"
                  aria-label={`申請補登 ${formatShortDate(record.date)} ${PUNCH_LABELS[punch]}`}
                  aria-haspopup="dialog"
                  onClick={() => onCorrection(record.date, punch)}
                >
                  申請補登 →
                </button>
              )
            )}
          </div>
        )
      })}
    </div>
  )
}
