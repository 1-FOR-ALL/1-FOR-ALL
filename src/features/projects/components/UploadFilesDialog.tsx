import { FileText, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { FieldError } from '../../../components/ui/FieldError'
import { Pagination } from '../../../components/ui/Pagination'
import type { User } from '../../../types'
import { Dropzone } from '../../files/components/Dropzone'
import { UploadCard } from '../../files/components/UploadCard'
import { InfoText } from '../../files/components/ui'
import { formatSize, today } from '../../files/domain/format'
import { pageCountOf, pageSlice } from '../../files/domain/listing'
import {
  addSelected,
  canGoNext,
  CARD_PAGE_SIZE,
  countError,
  firstErrorPage,
  hasErrors,
  initialForm,
  oversizeMessage,
  SELECTED_PAGE_SIZE,
  validateForms,
  type UploadForm,
  type UploadFormErrors,
} from '../../files/domain/upload'
import { useFileItems } from '../../files/store/hooks'
import { uploadEntries, type UploadEntry } from '../../files/store/upload'
import { projectStorageLocation } from '../fileLinks'
import type { Project } from '../types'
import { Dialog } from './ModalDialog'

interface Selected {
  id: string
  file: File
}

interface Failure {
  failed: UploadEntry[]
  conflicts: UploadEntry[]
  succeeded: number
  saveError?: string
}

const WIDTH = 880
let selectionCounter = 0

/**
 * 在專案頁上傳檔案：兩步驟和檔案管理的上傳頁（files/pages/UploadPage）相同，只是放在對話框裡，
 * 而且存放位置固定是這個專案的專案檔案區最上層。
 * 這裡只負責組裝：選檔限制、預設值、驗證和寫入全部呼叫檔案管理的函式，不另外寫規則。
 */
export function UploadFilesDialog({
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
  const items = useFileItems()
  const location = projectStorageLocation(project)
  const locations = [location]

  const [step, setStep] = useState<1 | 2>(1)
  const [selected, setSelected] = useState<Selected[]>([])
  const [oversized, setOversized] = useState<File[]>([])
  const [listPage, setListPage] = useState(1)
  const [forms, setForms] = useState<Record<string, UploadForm>>({})
  const [errors, setErrors] = useState<UploadFormErrors[] | null>(null)
  const [cardPage, setCardPage] = useState(1)
  const [uploading, setUploading] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)

  function addFiles(files: File[]) {
    const incoming = files.map((file) => ({ id: `project-sel-${++selectionCounter}`, file, name: file.name, size: file.size }))
    const added = addSelected(
      selected.map((entry) => ({ ...entry, name: entry.file.name, size: entry.file.size })),
      incoming,
    )
    setSelected(added.selected.map(({ id, file }) => ({ id, file })))
    setOversized(added.oversized.map((entry) => entry.file))
  }

  function goNext() {
    setForms((current) =>
      Object.fromEntries(selected.map(({ id, file }) => [id, current[id] ?? initialForm(file.name, location.key, today())])),
    )
    setErrors(null)
    setCardPage(1)
    setStep(2)
  }

  async function upload(entries: UploadEntry[]) {
    setUploading(true)
    const outcome = await uploadEntries(entries, user.id)
    setUploading(false)
    if (outcome.failed.length === 0) {
      onDone(`${entries.length} 個檔案已上傳。`)
      return onClose()
    }
    setFailure({ failed: outcome.failed, conflicts: outcome.conflicts, succeeded: outcome.succeeded.length, saveError: outcome.saveError })
  }

  /** 驗證卡片：有錯誤時顯示在卡片上並跳到第一張有錯的卡；全部正確且 send 為 true 才上傳 */
  function validateAndUpload(list: readonly Selected[], send: boolean) {
    const ordered = list.map(({ id, file }) => ({ id, file, form: forms[id] }))
    const validation = validateForms(
      ordered.map((entry) => entry.form),
      ordered.map((entry) => entry.file.name),
      items,
      locations,
    )
    setErrors(validation)
    const errorPage = firstErrorPage(validation)
    if (errorPage !== null) return setCardPage(errorPage)
    if (send) void upload(ordered.map((entry) => ({ ...entry, location })))
  }

  /** 關閉失敗訊息：已上傳成功的檔案從清單移除，只留失敗的；同名的卡片會顯示「檔名已存在」，改名後再上傳 */
  function keepFailed(failed: readonly UploadEntry[], send: boolean) {
    setFailure(null)
    const remaining = selected.filter((entry) => failed.some((item) => item.id === entry.id))
    setSelected(remaining)
    setCardPage(1)
    validateAndUpload(remaining, send)
  }

  // 卡片裡的下拉選單展開後可能超出對話框下緣（最後一張卡片、或最後一頁只有一張卡片時）而被裁掉：
  // 選單一出現就把它捲進對話框的可視範圍，每個選項都點得到
  const cardsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const cards = cardsRef.current
    if (!cards) return
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && node.getAttribute('role') === 'listbox') node.scrollIntoView?.({ block: 'nearest' })
        }
      }
    })
    observer.observe(cards, { childList: true, subtree: true })
    return () => observer.disconnect()
  })

  const cancel = () => (selected.length > 0 ? setConfirmingDiscard(true) : onClose())

  if (confirmingDiscard) {
    return (
      <Dialog
        title="確定放棄？"
        onClose={() => setConfirmingDiscard(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmingDiscard(false)}>
              返回上傳
            </Button>
            <Button onClick={onClose}>確定放棄</Button>
          </>
        }
      >
        <p className="text-[15px] leading-6 text-ink">已選擇的檔案和填寫的內容將不會保存</p>
      </Dialog>
    )
  }

  if (failure) {
    const hasConflicts = failure.conflicts.length > 0
    return (
      <Dialog
        title="上傳失敗"
        // 用 Esc 關閉：已上傳成功的檔案一樣從清單移除，只留失敗的讓使用者再上傳
        onClose={() => keepFailed(failure.failed, false)}
        actions={
          // 只重試失敗的檔案；有同名衝突時重試一定失敗，改成回到卡片修改檔名
          <Button onClick={() => keepFailed(failure.failed, !hasConflicts)}>{hasConflicts ? '修改檔名' : '重新上傳'}</Button>
        }
      >
        <div className="flex flex-col gap-2 text-[15px] leading-6 text-ink">
          <p>{failure.saveError ?? '以下檔案上傳失敗，請重新上傳：'}</p>
          <ul className="list-disc pl-5">
            {failure.failed.map((entry) => (
              <li key={entry.id}>
                {entry.file.name}
                {failure.conflicts.some((conflict) => conflict.id === entry.id) && '（此位置已有同名檔案，請修改檔名）'}
              </li>
            ))}
          </ul>
          {failure.succeeded > 0 && <p className="text-ink-2">其他 {failure.succeeded} 個檔案已上傳成功。</p>}
        </div>
      </Dialog>
    )
  }

  if (step === 1) {
    const tooMany = countError(selected.length)
    const listPages = pageCountOf(selected.length, SELECTED_PAGE_SIZE)
    return (
      <Dialog
        title="上傳檔案"
        width={WIDTH}
        showClose
        onClose={cancel}
        actions={
          <>
            <Button variant="secondary" onClick={cancel}>
              取消
            </Button>
            <Button disabled={!canGoNext(selected.length)} onClick={goNext}>
              下一步
            </Button>
          </>
        }
      >
        <h3 className="flex gap-4 text-[15px] leading-6 font-bold text-ink">
          <span>步驟 1／2</span>
          <span>選擇檔案</span>
        </h3>
        <div className="flex flex-col gap-3">
          <Dropzone onFiles={addFiles} />
          <InfoText>不限檔案格式，單檔大小上限 50MB，一次最多 10 個檔案</InfoText>
          {oversized.map((file) => (
            <div key={file.name + file.size} className="flex flex-col">
              <span className="text-[13px] leading-5 font-bold text-ink">{file.name}</span>
              <FieldError>{oversizeMessage(file.size)}</FieldError>
            </div>
          ))}
          {tooMany && <FieldError>{tooMany}</FieldError>}
        </div>
        {selected.length > 0 && (
          <>
            <ul className="flex flex-col gap-2" aria-label="已選檔案">
              {pageSlice(selected, listPage, SELECTED_PAGE_SIZE).map(({ id, file }) => (
                <li key={id} className="flex h-12 items-center gap-2 rounded border border-line bg-white px-4">
                  <FileText className="size-4 shrink-0 text-ink-2" strokeWidth={1.5} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-[15px] leading-6 font-bold text-ink">{file.name}</span>
                  <span className="font-mono text-[13px] font-medium text-ink-2">{formatSize(file.size)}</span>
                  <button
                    type="button"
                    aria-label={`移除 ${file.name}`}
                    onClick={() => setSelected((list) => list.filter((entry) => entry.id !== id))}
                    className="ml-2 flex size-8 items-center justify-center rounded text-ink hover:bg-paper-soft"
                  >
                    <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center">
              <p className="text-[13px] leading-5 text-ink-2">已選 {selected.length} 個檔案</p>
              <Pagination page={Math.min(listPage, listPages)} pageCount={listPages} onChange={setListPage} />
            </div>
          </>
        )}
        <p className="text-[13px] leading-5 text-ink-2">存放位置：{location.label}</p>
      </Dialog>
    )
  }

  return (
    <Dialog
      title="填寫文件資訊"
      width={WIDTH}
      showClose
      onClose={uploading ? undefined : cancel}
      actions={
        <>
          <Button variant="secondary" onClick={() => setStep(1)} disabled={uploading}>
            上一步
          </Button>
          <Button onClick={() => validateAndUpload(selected, true)} disabled={uploading}>
            {uploading ? '上傳中…' : '上傳'}
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6 font-bold text-ink-2">步驟 2／2</p>
      <div ref={cardsRef} className="flex flex-col gap-4">
        {pageSlice(
          selected.map((entry, index) => ({ ...entry, index })),
          cardPage,
          CARD_PAGE_SIZE,
        ).map(({ id, file, index }) => (
          <UploadCard
            key={id}
            index={index + 1}
            total={selected.length}
            file={file}
            form={forms[id]}
            errors={errors?.[index] ?? {}}
            locations={locations}
            onChange={(form) => {
              setForms((current) => ({ ...current, [id]: form }))
              if (errors && hasErrors(errors[index])) {
                setErrors((list) => list && list.map((entryErrors, entryIndex) => (entryIndex === index ? {} : entryErrors)))
              }
            }}
          />
        ))}
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center">
        <p className="text-[13px] leading-5 text-ink-2">共 {selected.length} 個檔案</p>
        <Pagination page={cardPage} pageCount={pageCountOf(selected.length, CARD_PAGE_SIZE)} onChange={setCardPage} />
      </div>
    </Dialog>
  )
}
