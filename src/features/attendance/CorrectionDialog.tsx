import { useId, useState, useTransition } from 'react'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { TextField } from '../../components/ui/TextField'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendanceLoadStatus } from './AttendanceLoadStatus'
import { AttendanceDialog } from './AttendanceDialog'
import { RequestStatus } from './AttendanceRequestTable'
import { AttendanceTag } from './AttendanceTag'
import { submitCorrection } from './actions'
import { useAttendance } from './attendanceContext'
import { formatFullDate } from './format'
import { correctionTimes, PUNCH_LABELS, type Punch } from './model'
import { leaveReviewerRole, submissionDecision } from './queries'

export function CorrectionDialog({ date, punch, onClose }: { date: string; punch: Punch; onClose: () => void }) {
  const { currentUser } = useCurrentUser()
  const { store, snapshot, issues } = useAttendance()
  const [submittedId, setSubmittedId] = useState<string>()
  const [reason, setReason] = useState('')
  const [time, setTime] = useState('')
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [saving, startSaving] = useTransition()
  const formId = useId()
  const label = PUNCH_LABELS[punch]
  const record = snapshot.records.find((item) => item.date === date && item.employeeId === currentUser.id)
  const pending =
    record?.pendingCorrections?.includes(punch) ||
    snapshot.requests.some((request) => {
      const other = request.application
      return (
        request.employeeId === currentUser.id &&
        !request.decision &&
        other.type === 'correction' &&
        other.date === date &&
        correctionTimes(other).some(([field]) => field === punch)
      )
    })
  const completed = Boolean(store.remote && (record?.completedCorrections?.includes(punch) || record?.[punch]))
  const close = () => {
    if (!saving) onClose()
  }

  if (submitted) {
    const decision = submissionDecision(snapshot, submittedId, Boolean(issues?.personalCorrections))
    return (
      <AttendanceDialog
        title="補登申請已送出"
        onClose={onClose}
        footer={
          <Button className="min-w-28" type="button" onClick={onClose}>
            完成
          </Button>
        }
      >
        <p className="font-mono tabular-nums mb-3">
          {formatFullDate(date)} {label}時間 {time}
        </p>
        <div className="flex items-center gap-3 text-sm">
          審核狀態 <RequestStatus decision={decision} />
        </div>
        {decision === null && (
          <p className="mt-3 text-sm text-ink-2">申請將由{leaveReviewerRole(currentUser) === 'admin' ? '管理員' : '人資主管'}審核。</p>
        )}
        <AttendanceLoadStatus sources={['personalCorrections']} />
      </AttendanceDialog>
    )
  }

  return (
    <AttendanceDialog
      title="申請補登"
      onClose={close}
      footer={
        <>
          <Button variant="secondary" type="button" disabled={saving} onClick={close}>
            取消
          </Button>
          <Button className="min-w-28" type="submit" form={formId} disabled={saving || completed || pending} aria-busy={saving}>
            {saving ? '儲存中…' : '送出申請'}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4"
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (saving || completed || pending) return
          startSaving(async () => {
            if (store.remote && !reason.trim()) {
              setError('請填寫補登原因。')
              return
            }
            const failure = await submitCorrection(store, currentUser, { type: 'correction', date, punch, time, reason }, setSubmittedId)
            setError(failure)
            if (!failure) setSubmitted(true)
          })
        }}
      >
        <div>
          <AttendanceTag tone="pending">缺{label}打卡</AttendanceTag>
        </div>
        <TextField label="補登日期" inputClassName="font-mono tabular-nums" value={formatFullDate(date)} readOnly />
        <TextField
          label={`補登${label}時間 *`}
          inputClassName="font-mono tabular-nums"
          type="time"
          required
          disabled={saving}
          value={time}
          onChange={(event) => setTime(event.target.value)}
        />
        {store.remote && (
          <TextField
            label="補登原因 *"
            required
            maxLength={500}
            value={reason}
            disabled={saving}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
        {error && <FieldError>{error}</FieldError>}
      </form>
    </AttendanceDialog>
  )
}
