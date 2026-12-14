import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import type { User } from '../../../types'
import { DocumentForm, TemplateCards } from '../../files/components/DocumentForm'
import { useSubmitting } from '../../files/components/useSubmitting'
import { templateInfo } from '../../files/domain/docs'
import { today } from '../../files/domain/format'
import type { DocTemplate } from '../../files/domain/types'
import { PROJECT_ARCHIVED, createDocument, validateDocument, type DocumentInput } from '../../files/store/actions'
import { projectStorageLocation } from '../fileLinks'
import type { Project } from '../types'
import { Dialog } from './ModalDialog'
import { ErrorNotice } from './parts'

const WIDTH = 960

/**
 * 在專案頁新增文件：兩步驟和檔案管理的新增文件頁（files/pages/NewDocumentPage）相同，只是放在對話框裡，
 * 而且存放位置固定是這個專案的專案檔案區最上層（不顯示選單，只顯示位置文字）。
 * 模板、欄位、驗證和寫入全部用檔案管理的元件和函式，不另外寫規則。
 */
export function NewDocumentDialog({
  project,
  user,
  onClose,
  onDone,
}: {
  project: Project
  user: User
  onClose: () => void
  onDone: (notice: string) => void
}) {
  const location = projectStorageLocation(project)
  const [step, setStep] = useState<1 | 2>(1)
  const [template, setTemplate] = useState<DocTemplate>('blank')
  const [initialDate] = useState(() => today())
  const [form, setForm] = useState<DocumentInput>({ template: 'blank', title: '', date: initialDate, body: '' })
  const [errors, setErrors] = useState<{ title?: string; date?: string }>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)

  // 進到步驟 2 之後，和這個模板一開始的內容不同就算有填寫
  const dirty = step === 2 && (form.title !== '' || form.date !== initialDate || form.body !== templateInfo(form.template).outline)
  const cancel = () => (dirty ? setConfirmingDiscard(true) : onClose())

  const [saving, run] = useSubmitting()

  function goNext() {
    // 換了模板才重填大綱；回上一步再進來時保留已填的內容
    if (form.template !== template) setForm({ ...form, template, body: templateInfo(template).outline })
    setStep(2)
  }

  function save() {
    const validation = validateDocument(form)
    setErrors(validation)
    setFailure(null)
    if (validation.title || validation.date) return
    // 寫入要等檔案管理的儲存完成；這段期間停用儲存按鈕，避免連點存兩份
    void run(async () => {
      const saved = await createDocument(location.area, location.parentId, form, user.id)
      if (saved.ok) {
        onDone(`「${saved.value.name}」已儲存。`)
        return onClose()
      }
      // 對話框開著時專案在別處被封存：不是主題名稱的問題，和儲存失敗一樣顯示在表單下方的訊息條
      if (saved.saveFailed || saved.error === PROJECT_ARCHIVED) return setFailure(saved.error)
      setErrors({ title: saved.error })
    })
  }

  if (confirmingDiscard) {
    return (
      <Dialog
        title="確定放棄？"
        onClose={() => setConfirmingDiscard(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmingDiscard(false)}>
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

  if (step === 1) {
    return (
      <Dialog
        title="新增文件"
        width={WIDTH}
        showClose
        onClose={cancel}
        actions={
          <>
            <Button variant="secondary" onClick={cancel}>
              取消
            </Button>
            <Button onClick={goNext}>下一步</Button>
          </>
        }
      >
        <h3 className="flex gap-4 text-[15px] leading-6 font-bold text-ink">
          <span>步驟 1／2</span>
          <span>選擇文件模板</span>
        </h3>
        <TemplateCards value={template} onChange={setTemplate} />
        <p className="text-[13px] leading-5 text-ink-2">存放位置：{location.label}</p>
      </Dialog>
    )
  }

  return (
    // 步驟 2 的「上一步」「儲存」在檔案管理的 DocumentForm 裡，對話框自己的按鈕列只放取消
    <Dialog
      title="新增文件"
      width={WIDTH}
      showClose
      onClose={cancel}
      actions={
        <Button variant="text" onClick={cancel}>
          取消
        </Button>
      }
    >
      <div className="flex min-h-[420px] flex-col">
        <DocumentForm
          title={`填寫文件｜${templateInfo(form.template).label}`}
          step="步驟 2／2"
          value={form}
          errors={errors}
          locationText={location.label}
          backLabel="上一步"
          onBack={() => setStep(1)}
          onChange={(value) => {
            setForm(value)
            setErrors({})
          }}
          onSave={save}
          saving={saving}
        />
      </div>
      {failure && (
        <ErrorNotice>
          {failure}
          {/* 專案已封存時再試也存不了，不提示重試 */}
          {failure !== PROJECT_ARCHIVED && '您填寫的內容已保留，可以再試一次。'}
        </ErrorNotice>
      )}
    </Dialog>
  )
}
