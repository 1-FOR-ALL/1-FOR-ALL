import { useId, useRef, useState, useTransition } from 'react'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { Select } from '../../components/ui/Select'
import { TextArea } from '../../components/ui/TextArea'
import { TextField } from '../../components/ui/TextField'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendanceDialog } from './AttendanceDialog'
import { AttendanceTag } from './AttendanceTag'
import { ProofButton } from './ProofButton'
import { submitLeave, validateLeave } from './actions'
import { useAttendance } from './attendanceContext'
import { applicationPeriod } from './format'
import { LEAVE_TYPES, PROOF_LIMIT_KIB, type Application, type LeaveType, type Proof } from './model'
import { readProof } from './proof'

const leaveOptions = LEAVE_TYPES.map((value) => ({ value, label: value }))

export function LeaveDialog({ onClose }: { onClose: () => void }) {
  const { currentUser } = useCurrentUser()
  const { store } = useAttendance()
  const formId = useId()
  const leaveTypeField = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'form' | 'confirm' | 'success'>('form')
  const [leaveType, setLeaveType] = useState<LeaveType | ''>('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reason, setReason] = useState('')
  const [proof, setProof] = useState<Proof | null>(null)
  const [readingFile, setReadingFile] = useState(false)
  const [proofError, setProofError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, startSaving] = useTransition()
  const application: Extract<Application, { type: 'leave' }> | null = leaveType
    ? { type: 'leave', leaveType, start, end, reason, proof }
    : null

  async function selectFile(file: File | undefined) {
    if (!file) return
    setReadingFile(true)
    setProofError('')
    try {
      setProof(await readProof(file))
    } catch (error) {
      setProofError(error instanceof Error ? error.message : '無法讀取證明文件。')
    } finally {
      setReadingFile(false)
    }
  }

  if (phase === 'success' && application) {
    return (
      <AttendanceDialog
        title="請假申請已送出"
        onClose={onClose}
        footer={
          <Button className="min-w-28" type="button" onClick={onClose}>
            完成
          </Button>
        }
      >
        <p className="font-mono tabular-nums mb-3">{applicationPeriod(application)}</p>
        <div className="flex items-center gap-3 text-sm">
          審核狀態 <AttendanceTag tone="pending">待審核</AttendanceTag>
        </div>
      </AttendanceDialog>
    )
  }

  if (phase === 'confirm' && application) {
    const back = () => {
      if (saving) return
      setFormError('')
      setPhase('form')
    }
    return (
      <AttendanceDialog
        title="確定送出？"
        onClose={back}
        footer={
          <>
            <Button variant="secondary" type="button" disabled={saving} onClick={back}>
              取消
            </Button>
            <Button
              className="min-w-28"
              type="button"
              disabled={saving}
              aria-busy={saving}
              onClick={() =>
                startSaving(async () => {
                  const error = await submitLeave(store, currentUser, application)
                  setFormError(error)
                  if (!error) setPhase('success')
                })
              }
            >
              {saving ? '儲存中…' : '確定送出'}
            </Button>
          </>
        }
      >
        <p className="font-bold">{application.leaveType}</p>
        <p className="font-mono tabular-nums mt-1 text-sm">{applicationPeriod(application)}</p>
        <p className="mt-4 text-sm text-ink-2">送出後，申請將進入待審核。</p>
        {formError && <FieldError>{formError}</FieldError>}
      </AttendanceDialog>
    )
  }

  return (
    <AttendanceDialog
      title="請假申請"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            取消
          </Button>
          <Button className="min-w-28" type="submit" disabled={readingFile} form={formId}>
            送出申請
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 pb-1"
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const error = validateLeave(leaveType, start, end)
          setFormError(error)
          if (!error && !proofError && !readingFile) setPhase('confirm')
        }}
      >
        <div
          ref={leaveTypeField}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !event.currentTarget.querySelector('[role="listbox"]')) return
            event.stopPropagation()
            event.currentTarget.querySelector('button')?.focus()
          }}
        >
          <Select
            label="假別 *"
            aria-label="假別"
            className="w-full"
            placeholder="選擇假別"
            value={leaveType}
            options={leaveOptions}
            onChange={(type) => {
              leaveTypeField.current?.querySelector('button')?.focus()
              setLeaveType(type)
              setFormError('')
            }}
          />
        </div>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <TextField
            label="開始時間 *"
            className="min-w-0"
            inputClassName="font-mono tabular-nums"
            name="start"
            type="datetime-local"
            value={start}
            onChange={(event) => {
              setStart(event.target.value)
              setFormError('')
            }}
            required
          />
          <TextField
            label="結束時間 *"
            className="min-w-0"
            inputClassName="font-mono tabular-nums"
            name="end"
            type="datetime-local"
            value={end}
            onChange={(event) => {
              setEnd(event.target.value)
              setFormError('')
            }}
            required
          />
        </div>
        {formError && <FieldError>{formError}</FieldError>}
        <TextArea
          label="請假原因（選填）"
          rows={2}
          style={{ height: '4.5rem' }}
          placeholder="輸入請假原因"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-bold">證明文件</legend>
          {proof && (
            <div className="flex flex-wrap items-center gap-2">
              <ProofButton proof={proof} />
              <AttendanceTag tone="approved">已附檔</AttendanceTag>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-9 cursor-pointer items-center justify-center rounded border border-line px-4 py-1.5 text-sm font-bold text-ink hover:bg-paper-soft focus-within:outline-2">
              ＋ 選擇檔案
              <input
                className="sr-only"
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                disabled={readingFile}
                onChange={(event) => {
                  void selectFile(event.currentTarget.files?.[0])
                  event.currentTarget.value = ''
                }}
              />
            </label>
            {(proof || proofError) && (
              <Button
                type="button"
                variant="secondary"
                disabled={readingFile}
                onClick={() => {
                  setProof(null)
                  setProofError('')
                }}
              >
                移除附件
              </Button>
            )}
          </div>
          <p className="text-xs text-ink-2" aria-live="polite">
            {readingFile
              ? '正在驗證證明文件…'
              : proof
                ? '按檔名可預覽已附的證明文件。'
                : `選填，支援 PDF、PNG 或 JPEG，上限 ${PROOF_LIMIT_KIB} KiB。`}
          </p>
          {proofError && <FieldError>{proofError}</FieldError>}
        </fieldset>
      </form>
    </AttendanceDialog>
  )
}
