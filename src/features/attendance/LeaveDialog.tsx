import { ArrowRight, ChevronDown, List } from 'lucide-react'
import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { Select } from '../../components/ui/Select'
import { TextArea } from '../../components/ui/TextArea'
import type { User } from '../../types'
import { mockUsers } from '../../mocks/users'
import { useCurrentUser } from '../../auth/currentUserContext'
import { AttendanceLoadStatus } from './AttendanceLoadStatus'
import { AttendanceDialog } from './AttendanceDialog'
import { RequestStatus } from './AttendanceRequestTable'
import { AttendanceTag } from './AttendanceTag'
import { ProofButton } from './ProofButton'
import { submitLeave, validateLeave } from './actions'
import { useAttendance } from './attendanceContext'
import { fetchDirectory, LEAVE_RESULT_UNKNOWN } from './attendanceApi'
import { applicationPeriod, formatDemoWorkHours } from './format'
import { LeaveDateTimeField, type LeaveDateTime } from './LeaveDateTimeField'
import { CHILDCARE_POLICY_START, leavePolicyNote, usesPersonalLeaveQuota } from './leavePolicy'
import {
  COMMON_LEAVE_TYPES,
  OTHER_LEAVE_TYPES,
  PROOF_LIMIT_KIB,
  isDate,
  isLocalDateTime,
  offsetDate,
  type Application,
  type LeaveOption,
  type LeaveType,
  type Proof,
} from './model'
import { API_PROOF_LIMIT, MAX_ATTACHMENTS, readProof } from './proof'
import { leaveReviewerRole, submissionDecision } from './queries'

const emptyLeaveDateTime: LeaveDateTime = { date: '', period: 'am', hour: '', minute: '00' }

function leaveDateTimeValue({ date, period, hour, minute }: LeaveDateTime) {
  if (!date || !hour || !minute) return ''
  const hour24 = (Number(hour) % 12) + (period === 'pm' ? 12 : 0)
  return `${date}T${String(hour24).padStart(2, '0')}:${minute}`
}

export function LeaveDialog({ onClose }: { onClose: () => void }) {
  const { currentUser } = useCurrentUser()
  const { store, snapshot, issues } = useAttendance()
  const [submittedId, setSubmittedId] = useState<string>()
  const typesUnavailable = Boolean(store.remote && (issues?.leaveTypes || !snapshot.leaveTypes))
  const formId = useId()
  const moreTypesId = useId()
  const hrEntryId = useId()
  const leaveTypeField = useRef<HTMLDivElement>(null)
  const moreTypesField = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'form' | 'confirm' | 'success' | 'partial' | 'unknown' | 'hr'>('form')
  const previousPhase = useRef(phase)
  const [selection, setSelection] = useState<{ name: LeaveType; option?: LeaveOption } | null>(null)
  const leaveType = selection?.name ?? ''
  const option = selection?.option
  const [commonMenuVersion, setCommonMenuVersion] = useState(0)
  const [moreTypesOpen, setMoreTypesOpen] = useState(false)
  const [start, setStart] = useState(emptyLeaveDateTime)
  const [end, setEnd] = useState(emptyLeaveDateTime)
  const [reason, setReason] = useState('')
  const [proofs, setProofs] = useState<Proof[]>([])
  const proof = proofs[0] ?? null
  const [readingFile, setReadingFile] = useState(false)
  const [proofError, setProofError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, startSaving] = useTransition()
  const fullDay = option?.code === 'PARENTAL' || leaveType === '育兒假'
  const currentOption = snapshot.leaveTypes?.find((item) => item.id === option?.id)
  // 保留已填內容，避免清單更新時同名的新假別直接取代使用者確認的選項。
  if (
    option &&
    !saving &&
    snapshot.leaveTypes &&
    (phase === 'form' || phase === 'confirm') &&
    (!currentOption ||
      currentOption.name !== option.name ||
      currentOption.code !== option.code ||
      currentOption.requires_attachment !== option.requires_attachment)
  ) {
    setSelection(null)
    setPhase('form')
    setFormError('假別資料已變更，請重新選擇假別並確認申請內容。')
  }
  const endExclusive = fullDay && isDate(end.date) ? offsetDate(end.date, 1) : ''
  const requestStart = fullDay ? `${start.date}T00:00` : leaveDateTimeValue(start)
  const requestEnd = fullDay ? `${endExclusive}T00:00` : leaveDateTimeValue(end)
  const application: Extract<Application, { type: 'leave' }> | null = leaveType
    ? {
        type: 'leave',
        leaveType,
        leaveTypeId: option?.id,
        start: requestStart,
        end: requestEnd,
        reason,
        proof: store.remote ? null : proof,
      }
    : null
  const leaveOptions = store.remote
    ? (snapshot.leaveTypes ?? []).map((item) => ({ value: item.id, label: item.name }))
    : COMMON_LEAVE_TYPES.map((value) => ({ value, label: value }))
  if (!store.remote && leaveType && !leaveOptions.some((item) => item.value === leaveType)) {
    leaveOptions.push({ value: leaveType, label: leaveType })
  }
  const policyNote = store.remote ? (option?.requires_attachment ? '此假別核准前須上傳證明文件。' : '') : leavePolicyNote(leaveType)
  const usesSharedQuota = !store.remote && usesPersonalLeaveQuota(leaveType)
  const requestedHours =
    usesSharedQuota && isLocalDateTime(requestStart) && isLocalDateTime(requestEnd) && requestStart < requestEnd
      ? formatDemoWorkHours(requestStart, requestEnd)
      : undefined

  useEffect(() => {
    if (phase === 'form' && previousPhase.current === 'hr') document.getElementById(hrEntryId)?.focus()
    previousPhase.current = phase
  }, [hrEntryId, phase])

  function selectLeaveType(value: string) {
    const next = store.remote ? snapshot.leaveTypes?.find((item) => item.id === value) : undefined
    if (store.remote && !next) return
    const type = (next?.name ?? value) as LeaveType
    const nextFullDay = next?.code === 'PARENTAL' || type === '育兒假'
    if (nextFullDay !== fullDay) {
      setStart(emptyLeaveDateTime)
      setEnd(emptyLeaveDateTime)
    }
    setSelection({ name: type, option: next })
    setMoreTypesOpen(false)
    setFormError('')
  }

  function focusMoreTypesButton() {
    moreTypesField.current?.querySelector('button')?.focus()
  }

  function closeForm() {
    if (moreTypesOpen) {
      setMoreTypesOpen(false)
      focusMoreTypesButton()
      return
    }
    onClose()
  }

  async function selectFiles(files: File[]) {
    if (!files.length) return
    if (store.remote && proofs.length + files.length > MAX_ATTACHMENTS) {
      setProofError('每張假單最多可上傳 5 個附件。')
      return
    }
    setReadingFile(true)
    setProofError('')
    try {
      const selected: Proof[] = []
      for (const file of files) selected.push(await readProof(file, store.remote ? API_PROOF_LIMIT : undefined))
      setProofs(store.remote ? [...proofs, ...selected] : selected)
    } catch (error) {
      setProofError(error instanceof Error ? error.message : '無法讀取證明文件。')
    } finally {
      setReadingFile(false)
    }
  }

  if (phase === 'hr') {
    return (
      <AttendanceDialog
        title="育嬰留職停薪申請"
        onClose={() => setPhase('form')}
        footer={
          <Button variant="secondary" type="button" onClick={() => setPhase('form')}>
            返回請假表單
          </Button>
        }
      >
        <HrInstructions remote={Boolean(store.remote)} userId={currentUser.id} />
        <Link className="mt-3 inline-flex font-bold text-ink underline underline-offset-4" to="/messages" target="_blank" rel="noopener">
          在新分頁開啟通訊管理
        </Link>
      </AttendanceDialog>
    )
  }

  if (phase === 'unknown')
    return (
      <AttendanceDialog title="送件結果待確認" onClose={onClose} footer={<Button onClick={onClose}>關閉</Button>}>
        <p>{formError}</p>
        {proofs.length > 0 && <p className="mt-2">附件尚未上傳。找到原假單後，請從「待審核申請」補傳附件。</p>}
        <AttendanceLoadStatus sources={['personalLeaves']} />
      </AttendanceDialog>
    )

  if (phase === 'partial')
    return (
      <AttendanceDialog title="假單已建立，請補傳附件" onClose={onClose} footer={<Button onClick={onClose}>關閉</Button>}>
        <FieldError>{formError}</FieldError>
      </AttendanceDialog>
    )

  if (phase === 'success' && application) {
    const decision = submissionDecision(snapshot, submittedId, Boolean(issues?.personalLeaves))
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
          審核狀態 <RequestStatus decision={decision} />
        </div>
        <AttendanceLoadStatus sources={['personalLeaves']} />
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
              disabled={saving || typesUnavailable}
              aria-busy={saving}
              onClick={() =>
                startSaving(async () => {
                  const error = await submitLeave(store, currentUser, application, setSubmittedId, proofs)
                  setFormError(error)
                  if (!error) setPhase('success')
                  else if (error === LEAVE_RESULT_UNKNOWN) setPhase('unknown')
                  else if (error.startsWith('假單已建立')) setPhase('partial')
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
        {requestedHours !== undefined && <p className="mt-1 text-sm text-ink-2">示範扣帳時數 {requestedHours}</p>}
        <p className="mt-4 text-sm text-ink-2">
          送出後，申請將由{leaveReviewerRole(currentUser) === 'admin' ? '管理員' : '人資主管'}審核。
        </p>
        <AttendanceLoadStatus sources={['leaveTypes']} />
        {formError && <FieldError>{formError}</FieldError>}
      </AttendanceDialog>
    )
  }

  const hrEntry = (
    <Button id={hrEntryId} variant="text" className="w-full" onClick={() => setPhase('hr')}>
      <span className="flex w-full items-center justify-between gap-2">
        育嬰留職停薪申請
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </span>
    </Button>
  )

  return (
    <AttendanceDialog
      title="請假申請"
      onClose={closeForm}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>
            取消
          </Button>
          <Button className="min-w-28" type="submit" disabled={readingFile || typesUnavailable} form={formId}>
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
          if (typesUnavailable) return
          const error =
            fullDay && isDate(start.date) && isDate(end.date) && start.date > end.date
              ? '結束日期不得早於開始日期。'
              : store.remote
                ? !option
                  ? '請選擇假別。'
                  : !isLocalDateTime(requestStart) || !isLocalDateTime(requestEnd) || requestStart >= requestEnd
                    ? '請確認起訖日期及時間。'
                    : ''
                : validateLeave(leaveType, requestStart, requestEnd)
          setFormError(error)
          if (!error && !proofError && !readingFile) setPhase('confirm')
        }}
      >
        <AttendanceLoadStatus sources={['leaveTypes']} />
        <div className="grid gap-2">
          <div
            ref={leaveTypeField}
            onClick={() => setMoreTypesOpen(false)}
            onBlur={(event) => {
              if (!event.relatedTarget || event.currentTarget.contains(event.relatedTarget)) return
              if (event.currentTarget.querySelector('[role="listbox"]')) setCommonMenuVersion((version) => version + 1)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !event.currentTarget.querySelector('[role="listbox"]')) return
              event.stopPropagation()
              event.currentTarget.querySelector('button')?.focus()
            }}
          >
            <Select
              key={commonMenuVersion}
              label="假別 *"
              aria-label="假別"
              className="w-full"
              placeholder="選擇假別"
              value={option?.id ?? leaveType}
              options={leaveOptions}
              onChange={(type) => {
                leaveTypeField.current?.querySelector('button')?.focus()
                selectLeaveType(type)
              }}
            />
          </div>
          {store.remote ? (
            hrEntry
          ) : (
            <div ref={moreTypesField} className="grid gap-2">
              <Button
                variant="text"
                className="group h-11 w-full rounded-md border border-line bg-paper-soft transition-colors hover:border-teal-300 aria-expanded:border-teal-300 aria-expanded:bg-teal-50 sm:h-10"
                aria-expanded={moreTypesOpen}
                aria-controls={moreTypesId}
                onClick={() => setMoreTypesOpen((open) => !open)}
              >
                <span className="flex w-full items-center justify-between gap-2.5 text-sm text-teal-800">
                  <span className="flex items-center gap-2.5">
                    <List className="size-4" aria-hidden="true" />
                    更多假別
                  </span>
                  <ChevronDown
                    className="size-4 shrink-0 group-aria-expanded:rotate-180 motion-safe:transition-transform"
                    aria-hidden="true"
                  />
                </span>
              </Button>
              <div id={moreTypesId} hidden={!moreTypesOpen}>
                <div className="grid grid-cols-2 gap-2 rounded border border-line p-2">
                  {OTHER_LEAVE_TYPES.map((type) => {
                    const selected = leaveType === type
                    return (
                      <Button
                        key={type}
                        variant={selected ? 'primary' : 'text'}
                        className="h-auto min-h-9 justify-start py-1 whitespace-normal text-left"
                        aria-pressed={selected}
                        onClick={() => {
                          selectLeaveType(type)
                          focusMoreTypesButton()
                        }}
                      >
                        {type}
                      </Button>
                    )
                  })}
                  <div className="col-span-2 border-t border-line pt-2">{hrEntry}</div>
                </div>
              </div>
            </div>
          )}
          {policyNote && <p className="text-sm text-ink-2">{policyNote}</p>}
        </div>
        <div className="@container min-w-0">
          <div className="grid gap-4 @[400px]:grid-cols-2">
            <LeaveDateTimeField
              name="start"
              fullDay={fullDay}
              min={fullDay ? CHILDCARE_POLICY_START : undefined}
              value={start}
              onChange={(value) => {
                setStart(value)
                setFormError('')
              }}
            />
            <LeaveDateTimeField
              name="end"
              fullDay={fullDay}
              min={fullDay ? start.date || CHILDCARE_POLICY_START : undefined}
              value={end}
              onChange={(value) => {
                setEnd(value)
                setFormError('')
              }}
            />
          </div>
        </div>
        {usesSharedQuota && (
          <div className="text-xs text-ink-2" aria-live="polite">
            <p>請至少選一段班表內的時間。工作日依臺灣辦公日曆認定，工時為 09:00–12:00、13:00–18:00。</p>
            {requestedHours !== undefined && <p className="mt-1">本次申請 {requestedHours}，計入事假額度。</p>}
          </div>
        )}
        {formError && <FieldError>{formError}</FieldError>}
        <TextArea
          label="請假原因（選填）"
          maxLength={store.remote ? 500 : undefined}
          rows={2}
          style={{ height: '4.5rem' }}
          placeholder="輸入請假原因"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-bold">證明文件</legend>
          {proofs.map((item, index) => (
            <div key={index} className="flex flex-wrap items-center gap-2">
              <ProofButton proof={item} />
              <AttendanceTag tone="approved">已附檔</AttendanceTag>
              {store.remote && (
                <button
                  type="button"
                  className="text-sm underline"
                  disabled={readingFile}
                  onClick={() => {
                    setProofs(proofs.filter((file) => file !== item))
                    setProofError('')
                  }}
                >
                  移除附件
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-9 cursor-pointer items-center justify-center rounded border border-line px-4 py-1.5 text-sm font-bold text-ink hover:bg-paper-soft focus-within:outline-2">
              ＋ 選擇檔案
              <input
                className="sr-only"
                type="file"
                multiple={Boolean(store.remote)}
                accept="application/pdf,image/png,image/jpeg"
                disabled={readingFile}
                onChange={(event) => {
                  void selectFiles(Array.from(event.currentTarget.files ?? []))
                  event.currentTarget.value = ''
                }}
              />
            </label>
            {((!store.remote && proof) || proofError) && (
              <Button
                type="button"
                variant="secondary"
                disabled={readingFile}
                onClick={() => {
                  if (!store.remote) setProofs([])
                  setProofError('')
                }}
              >
                {store.remote ? '清除錯誤' : '移除附件'}
              </Button>
            )}
          </div>
          <p className="text-xs text-ink-2" aria-live="polite">
            {readingFile
              ? '正在驗證證明文件…'
              : store.remote
                ? '支援 PDF、PNG 或 JPEG，每個檔案上限 5 MB，最多 5 個。'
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

function HrInstructions({ remote, userId }: { remote: boolean; userId: number }) {
  const [users, setUsers] = useState<readonly User[]>(remote ? [] : mockUsers)

  useEffect(() => {
    if (!remote) return
    const controller = new AbortController()
    fetchDirectory(controller.signal).then(setUsers, () => {
      // 通訊錄無法使用時，保留依部門搜尋的說明。
    })
    return () => controller.abort()
  }, [remote])

  const hrContacts = users.filter((user) => user.department === 'hr' && user.id !== userId && user.name?.trim())
  const hrContact = hrContacts.find((user) => user.role === 'manager') ?? hrContacts[0]
  return (
    <>
      <p className="text-sm text-ink-2">
        請先準備預計留停起訖日，再聯絡{hrContact ? `人資部的${hrContact.name}` : '人資部'}確認申請資格及應備文件。
      </p>
      <p className="mt-2 text-sm text-ink-2">
        已加入好友時可直接開啟對話。第一次聯絡時，在通訊管理選「加入好友」，並在企業通訊錄搜尋{hrContact ? `「${hrContact.name}」` : '人資部的同事'}。
      </p>
    </>
  )
}
