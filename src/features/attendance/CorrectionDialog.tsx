import { useId, useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceTag } from './AttendanceTag'
import { submitCorrection } from './actions'
import { useAttendance } from './attendanceContext'
import { formatFullDate } from './format'
import { PUNCH_LABELS, type Punch } from './model'

export function CorrectionDialog({ date, punch, onClose }: { date: string; punch: Punch; onClose: () => void }) {
  const { currentUser } = useCurrentUser()
  const { store } = useAttendance()
  const [time, setTime] = useState('')
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const formId = useId()
  const label = PUNCH_LABELS[punch]

  if (submitted) {
    return <AttendanceDialog title="補登申請已送出" onClose={onClose}
      footer={<button className="attendance-action attendance-action--primary" type="button" onClick={onClose}>完成</button>}>
      <p className="attendance-number mb-3">{formatFullDate(date)} {label}時間 {time}</p>
      <div className="flex items-center gap-3 text-sm">審核狀態 <AttendanceTag tone="pending">待審核</AttendanceTag></div>
    </AttendanceDialog>
  }

  return (
    <AttendanceDialog title="申請補登" onClose={onClose}
      footer={<>
        <button className="attendance-action" type="button" onClick={onClose}>取消</button>
        <button className="attendance-action attendance-action--primary" type="submit" form={formId}>送出申請</button>
      </>}>
      <form className="grid gap-4" id={formId} noValidate onSubmit={(event) => {
        event.preventDefault()
        const failure = submitCorrection(store, currentUser, { type: 'correction', date, punch, time })
        setError(failure)
        if (!failure) setSubmitted(true)
      }}>
        <div><AttendanceTag tone="pending">缺{label}打卡</AttendanceTag></div>
        <label className="attendance-field">
          補登日期
          <input className="attendance-number read-only:bg-paper-soft!" value={formatFullDate(date)} readOnly />
        </label>
        <label className="attendance-field">
          補登{label}時間 *
          <input className="attendance-number" type="time" required value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-warning">{error}</p>}
      </form>
    </AttendanceDialog>
  )
}
