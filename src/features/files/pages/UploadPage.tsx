import { FileText, X } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { FieldError } from '../../../components/ui/FieldError'
import { Pagination } from '../../../components/ui/Pagination'
import { Dropzone } from '../components/Dropzone'
import { MessageDialog } from '../components/MessageDialogs'
import { UploadCard } from '../components/UploadCard'
import { FooterActions, InfoText, PageHeader } from '../components/ui'
import { useFileProjects } from '../domain/projects'
import { formatSize, today } from '../domain/format'
import { pageCountOf, pageSlice, sameArea } from '../domain/listing'
import { defaultLocationKey, storageLocations } from '../domain/locations'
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
} from '../domain/upload'
import { useFileItems } from '../store/hooks'
import { uploadEntries, type UploadEntry } from '../store/upload'
import { homeHref, locationHref, parseLocation, resolveArea } from '../routes'
import { useFilesTabs } from '../tabs/useFilesTabs'

interface Selected {
  id: string
  file: File
}

type Result =
  | { type: 'done'; count: number; label: string; href: string }
  | { type: 'partial'; failed: UploadEntry[]; conflicts: UploadEntry[]; succeeded: number; saveError?: string }

let selectionCounter = 0

/** 上傳檔案（設計稿 3、3-1、3-2、3-3）：步驟 1 選擇檔案、步驟 2 逐檔填寫資訊 */
export function UploadPage() {
  const { currentUser } = useCurrentUser()
  const { leave } = useFilesTabs()
  const { search } = useLocation()
  const items = useFileItems()
  const projects = useFileProjects(currentUser)

  const fromLocation = parseLocation(search)
  const originArea = resolveArea(fromLocation, currentUser)
  const origin = originArea ? { area: originArea, parentId: fromLocation.folderId } : null
  const backHref = homeHref(fromLocation)

  // 存放位置選項依目前使用者與現有資料夾即時計算：頁籤保持掛載時換了使用者、或資料夾被刪除，選項跟著更新；
  // 已選的位置不在選項裡時，驗證會在該卡片顯示「請選擇存放位置」
  // 記住這個頁籤開啟過的位置：頁籤重用時網址換成新位置，先前選的資料夾仍保留在選項裡
  const [visited, setVisited] = useState(origin ? [origin] : [])
  if (origin && !visited.some((place) => place.parentId === origin.parentId && sameArea(place.area, origin.area))) {
    setVisited([...visited, origin])
  }
  const locations = storageLocations(currentUser, items, projects, origin, visited)
  const defaultKey = defaultLocationKey(locations, origin)

  const [step, setStep] = useState<1 | 2>(1)
  const [selected, setSelected] = useState<Selected[]>([])
  const [oversized, setOversized] = useState<File[]>([])
  const [listPage, setListPage] = useState(1)
  const [forms, setForms] = useState<Record<string, UploadForm>>({})
  const [errors, setErrors] = useState<UploadFormErrors[] | null>(null)
  const [cardPage, setCardPage] = useState(1)
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  function addFiles(files: File[]) {
    const incoming = files.map((file) => ({ id: `sel-${++selectionCounter}`, file, name: file.name, size: file.size }))
    const added = addSelected(
      selected.map((entry) => ({ ...entry, name: entry.file.name, size: entry.file.size })),
      incoming,
    )
    setSelected(added.selected.map(({ id, file }) => ({ id, file })))
    setOversized(added.oversized.map((entry) => entry.file))
  }

  function remove(id: string) {
    setSelected((list) => list.filter((entry) => entry.id !== id))
  }

  function goNext() {
    setForms((current) =>
      Object.fromEntries(selected.map(({ id, file }) => [id, current[id] ?? initialForm(file.name, defaultKey, today())])),
    )
    setErrors(null)
    setCardPage(1)
    setStep(2)
  }

  async function upload(entries: UploadEntry[]) {
    setUploading(true)
    const outcome = await uploadEntries(entries, currentUser.id)
    setUploading(false)
    if (outcome.failed.length === 0) {
      const locationsUsed = new Set(entries.map((entry) => entry.location.key))
      const single = locationsUsed.size === 1 ? entries[0].location : null
      setResult({
        type: 'done',
        count: entries.length,
        label: single ? single.label : '各存放位置',
        href: single ? locationHref(single, currentUser) : backHref,
      })
    } else {
      setResult({
        type: 'partial',
        failed: outcome.failed,
        conflicts: outcome.conflicts,
        succeeded: outcome.succeeded.length,
        saveError: outcome.saveError,
      })
    }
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
    if (send) {
      void upload(ordered.map((entry) => ({ ...entry, location: locations.find((location) => location.key === entry.form.locationKey)! })))
    }
  }

  function submit() {
    validateAndUpload(selected, true)
  }

  /** 關閉失敗對話框：已上傳成功的檔案從清單移除，只留失敗的；同名衝突的卡片會顯示「檔名已存在」，改名後再上傳 */
  function keepFailed(failed: readonly UploadEntry[], send: boolean) {
    setResult(null)
    const remaining = selected.filter((entry) => failed.some((item) => item.id === entry.id))
    setSelected(remaining)
    setCardPage(1)
    validateAndUpload(remaining, send)
  }

  const tooMany = countError(selected.length)

  return (
    <section className="flex min-h-full flex-col gap-6 p-8">
      {step === 1 ? (
        <>
          <PageHeader title="上傳檔案" />
          <h2 className="flex gap-4 text-[15px] leading-6 font-bold text-ink">
            <span>步驟 1／2</span>
            <span>選擇檔案</span>
          </h2>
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
                      onClick={() => remove(id)}
                      className="ml-2 flex size-8 items-center justify-center rounded text-ink hover:bg-paper-soft"
                    >
                      <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center">
                <p className="text-[13px] leading-5 text-ink-2">已選 {selected.length} 個檔案</p>
                <Pagination
                  page={Math.min(listPage, pageCountOf(selected.length, SELECTED_PAGE_SIZE))}
                  pageCount={pageCountOf(selected.length, SELECTED_PAGE_SIZE)}
                  onChange={setListPage}
                />
              </div>
            </>
          )}
          <FooterActions>
            <Button variant="secondary" onClick={() => leave(backHref)}>
              取消
            </Button>
            <Button disabled={!canGoNext(selected.length)} onClick={goNext}>
              下一步
            </Button>
          </FooterActions>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <PageHeader title="填寫文件資訊" />
            <span className="text-[15px] leading-6 font-bold text-ink-2">步驟 2／2</span>
          </div>
          <div className="flex flex-col gap-4">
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
          <FooterActions>
            <Button variant="secondary" onClick={() => setStep(1)} disabled={uploading}>
              上一步
            </Button>
            <Button onClick={submit} disabled={uploading}>
              {uploading ? '上傳中…' : '上傳'}
            </Button>
          </FooterActions>
        </>
      )}

      {result?.type === 'done' && (
        <MessageDialog
          title="上傳完成"
          onClose={() => leave(result.href)}
          actions={<Button onClick={() => leave(result.href)}>返回檔案列表</Button>}
        >
          <p>
            {result.count} 個檔案已上傳至{result.label}。
          </p>
        </MessageDialog>
      )}
      {result?.type === 'partial' && (
        <MessageDialog
          title="上傳失敗"
          // 用 Esc 或 × 關閉：已上傳成功的檔案一樣從清單移除，只留失敗的讓使用者再上傳
          onClose={() => keepFailed(result.failed, false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => leave(backHref)}>
                返回檔案列表
              </Button>
              {/* 只重試失敗的檔案；有同名衝突時重試一定失敗，改成回到卡片修改檔名 */}
              <Button onClick={() => keepFailed(result.failed, result.conflicts.length === 0)}>
                {result.conflicts.length > 0 ? '修改檔名' : '重新上傳'}
              </Button>
            </>
          }
        >
          <p>{result.saveError ?? '以下檔案上傳失敗，請重新上傳：'}</p>
          <ul className="list-disc pl-5">
            {result.failed.map((entry) => (
              <li key={entry.id}>
                {entry.file.name}
                {result.conflicts.some((conflict) => conflict.id === entry.id) && '（此位置已有同名檔案，請修改檔名）'}
              </li>
            ))}
          </ul>
          {result.succeeded > 0 && <p className="text-ink-2">其他 {result.succeeded} 個檔案已上傳成功。</p>}
        </MessageDialog>
      )}
    </section>
  )
}
