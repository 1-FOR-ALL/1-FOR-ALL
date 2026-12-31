import { useMemo, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { isRemoteMode } from '../mode'
import type { User } from '../../../types'
import { projectActions } from '../actions'
import { submitOnEnter, useCancellableWrite } from '../hooks'
import { remainingErrors, validateProjectForm } from '../store'
import type { ProjectFormErrors, ProjectFormValues } from '../types'
import { Dialog } from './ModalDialog'
import { ErrorNotice } from './parts'
import { PeopleSearch } from './PeopleSearch'
import { ProjectFields } from './ProjectFields'

type Step = 'form' | 'saving' | 'confirmDiscard' | 'done'

/**
 * 新增專案對話框（設計稿 2-1 系列）：560 寬。主管的部門固定為自己的部門，管理員可選。
 * 存檔失敗時對話框不關、顯示錯誤提示，已填的內容保留。
 */
export function NewProjectDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const initial: ProjectFormValues = {
    name: '',
    department: user.role === 'manager' ? (user.department ?? '') : '',
    description: '',
    startDate: '',
    endDate: '',
  }
  const [values, setValues] = useState(initial)
  const [memberIds, setMemberIds] = useState<number[]>([])
  const [errors, setErrors] = useState<ProjectFormErrors>({})
  const [failure, setFailure] = useState('')
  const [step, setStep] = useState<Step>('form')
  const write = useCancellableWrite()
  const unavailable = useMemo(() => new Map([[user.id, '建立者']]), [user.id])
  const dirty = memberIds.length > 0 || (Object.keys(initial) as (keyof ProjectFormValues)[]).some((key) => values[key] !== initial[key])

  function change(next: ProjectFormValues) {
    setValues(next)
    setErrors((current) => remainingErrors(current, next))
  }

  async function submit() {
    const found = validateProjectForm(values)
    setErrors(found)
    setFailure('')
    if (Object.keys(found).length > 0) return
    setStep('saving')
    const result = await projectActions().create(user, values, memberIds, { signal: write.start() })
    // 對話框已關閉、請求已取消：不顯示這次的結果
    if (!result.ok && result.cancelled) return
    if (result.ok) return setStep('done')
    setErrors(result.fields ?? {})
    if (!result.fields) setFailure(result.error)
    setStep('form')
  }

  const cancel = () => (dirty ? setStep('confirmDiscard') : onClose())

  if (step === 'done') {
    return <Dialog title="✓ 專案已建立" onClose={onClose} actions={<Button onClick={onClose}>確定</Button>} />
  }
  if (step === 'confirmDiscard') {
    return (
      <Dialog
        title="確定放棄？"
        onClose={() => setStep('form')}
        actions={
          <>
            <Button variant="secondary" onClick={() => setStep('form')}>
              返回編輯
            </Button>
            <Button onClick={onClose}>確定放棄</Button>
          </>
        }
      >
        <p className="text-[15px] leading-6 text-ink">已填寫的內容將不會保存</p>
      </Dialog>
    )
  }
  const saving = step === 'saving'
  // 後端模式的等待時間可能很長：建立途中可以關閉對話框，關閉時取消請求。示範模式照舊，等這一下結束
  const leave = () => {
    write.cancel()
    onClose()
  }
  const closable = isRemoteMode()
  return (
    <Dialog
      title="新增專案"
      width={560}
      onClose={saving ? (closable ? leave : undefined) : cancel}
      actions={
        <>
          <Button variant="secondary" onClick={saving ? leave : cancel} disabled={saving && !closable}>
            取消
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? '建立中…' : '建立'}
          </Button>
        </>
      }
    >
      {/* display: contents：不影響對話框的排版，只用來接欄位裡的 Enter */}
      <div className="contents" onKeyDown={submitOnEnter(submit)}>
        <ProjectFields values={values} errors={errors} onChange={change} departmentLocked={user.role !== 'admin'} disabled={saving} />
      </div>
      <PeopleSearch
        label="邀請初始成員（選填）"
        selectedIds={memberIds}
        onChange={setMemberIds}
        unavailable={unavailable}
        disabled={saving}
      />
      {failure && (
        <ErrorNotice>
          {failure}
          {/[。！？]$/.test(failure) ? '' : '。'}已填寫的內容已保留。
        </ErrorNotice>
      )}
    </Dialog>
  )
}
