import { Info } from 'lucide-react'
import { useId, useState } from 'react'
import { renumberHint, stageNameError } from '../domain/stageEditing'
import type { Stage } from '../domain/types'
import { userWithDepartment } from '../format'
import { useApproverDirectory } from '../store/directory'
import { Dialog } from './Dialog'
import { Button } from '../../../components/ui/Button'
import { Field, InfoNote, inputClass } from './ui'

/**
 * 新增簽核關卡：關卡名稱、簽核人（排除申請人）、加入位置。
 * 預設加在最後一關之後；onAdd 收到新關卡與插入的索引（0 起算）。
 */
export function AddStageDialog({
  stages,
  applicantId,
  onAdd,
  onClose,
}: {
  stages: Stage[]
  applicantId: number
  onAdd: (stage: Stage, insertAt: number) => void
  onClose: () => void
}) {
  const nameId = useId()
  const approverId = useId()
  // 背景頁籤保持掛載，兩個表單頁籤可能同時開著這個對話框；群組名稱要各自獨立
  const positionGroup = useId()
  const [name, setName] = useState('')
  const [approver, setApprover] = useState<number | ''>('')
  const [insertAt, setInsertAt] = useState(stages.length)
  const [errors, setErrors] = useState<{ name?: string; approver?: string }>({})

  // 示範模式是 mock 使用者，後端模式是通訊錄的啟用中帳號；申請人不能擔任簽核人
  const directory = useApproverDirectory()
  const candidates = directory.users.filter((user) => user.id !== applicantId)

  const positions = [
    { value: 0, label: '第 1 關之前（最先簽核）' },
    ...stages.map((stage, index) => ({
      value: index + 1,
      label: `第 ${index + 1} 關「${stage.name}」之後${index === stages.length - 1 ? '（最後一關）' : ''}`,
    })),
  ]

  function submit() {
    const nextErrors = {
      name: stageNameError(name) ?? undefined,
      approver: approver === '' ? '請選擇簽核人' : undefined,
    }
    setErrors(nextErrors)
    if (nextErrors.name || nextErrors.approver) return
    onAdd({ id: crypto.randomUUID(), name: name.trim(), approverId: approver as number }, insertAt)
  }

  return (
    <Dialog
      title="新增簽核關卡"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button onClick={submit}>加入關卡</Button>
        </>
      }
    >
      <Field label="關卡名稱" htmlFor={nameId} required error={errors.name}>
        <input
          id={nameId}
          className={`${inputClass} h-9`}
          value={name}
          placeholder="例如：法務審核"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>

      <Field label="簽核人帳號" htmlFor={approverId} required error={errors.approver}>
        <select
          id={approverId}
          className={`${inputClass} h-9`}
          value={approver}
          disabled={directory.status !== 'ready'}
          onChange={(event) => setApprover(event.target.value ? Number(event.target.value) : '')}
        >
          <option value="">{directory.status === 'ready' ? '請選擇簽核人' : '載入中…'}</option>
          {candidates.map((user) => (
            <option key={user.id} value={user.id}>
              {userWithDepartment(user.id)}
            </option>
          ))}
        </select>
      </Field>
      {directory.status === 'error' && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-[13px] text-warning">
            無法載入人員名單
          </p>
          <Button variant="secondary" onClick={directory.retry}>
            重新載入
          </Button>
        </div>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-[12px] font-bold text-ink">加入位置 *</legend>
        {positions.map((position) => (
          <label key={position.value} className="flex items-center gap-3 text-[15px] text-ink">
            <input
              type="radio"
              name={positionGroup}
              className="size-5 shrink-0 accent-ink"
              checked={insertAt === position.value}
              onChange={() => setInsertAt(position.value)}
            />
            {position.label}
          </label>
        ))}
        <p className="pl-8 text-[13px] text-ink-2">{renumberHint(stages, insertAt, name)}</p>
      </fieldset>

      <InfoNote icon={<Info size={18} aria-hidden="true" />}>
        <strong className="mr-2">資訊</strong>依序通知：前一關核准後，此關簽核人才會收到通知。
      </InfoNote>
    </Dialog>
  )
}
