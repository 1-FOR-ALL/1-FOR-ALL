import { useState } from 'react'
import { useLocation } from 'react-router'
import { sameArea } from '../domain/listing'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Select } from '../../../components/ui/Select'
import { DocumentForm, TemplateCards } from '../components/DocumentForm'
import { MessageDialog } from '../components/MessageDialogs'
import { FooterActions, PageHeader } from '../components/ui'
import { useFileProjects } from '../domain/projects'
import { templateInfo } from '../domain/docs'
import { today } from '../domain/format'
import { defaultLocationKey, locationKey as keyOf, storageLocations, type StorageLocation } from '../domain/locations'
import { can } from '../domain/permissions'
import type { DocTemplate } from '../domain/types'
import {
  createDocument,
  MISSING_FOLDER,
  validateDocument,
  hasDocumentErrors,
  type DocumentErrors,
  type DocumentInput,
} from '../store/actions'
import { useFileItems } from '../store/hooks'
import { homeHref, locationHref, parseLocation, resolveArea } from '../routes'
import { useFilesTabs } from '../tabs/useFilesTabs'
import { useSubmitting } from '../components/useSubmitting'

type Result =
  | { type: 'saved'; title: string; location: StorageLocation }
  | { type: 'failed'; message: string }
  | { type: 'missing'; label: string }
  | { type: 'denied'; label: string; reason: string }

/** 新增文件（設計稿 2、2-1、2-2、2-3）：步驟 1 選模板與存放位置、步驟 2 填寫文件 */
export function NewDocumentPage() {
  const { currentUser } = useCurrentUser()
  const { leave } = useFilesTabs()
  const { search } = useLocation()
  const items = useFileItems()
  const projects = useFileProjects(currentUser)

  const fromLocation = parseLocation(search)
  const originArea = resolveArea(fromLocation, currentUser)
  const origin = originArea ? { area: originArea, parentId: fromLocation.folderId } : null
  const backHref = homeHref(fromLocation)

  // 存放位置選項即時計算；步驟 1 選的位置不見了（換使用者、資料夾被刪除）時，下拉選單改回預設位置
  // 記住這個頁籤開啟過的位置：頁籤重用時網址換成新位置，先前選的資料夾仍保留在選項裡
  const [visited, setVisited] = useState(origin ? [origin] : [])
  if (origin && !visited.some((place) => place.parentId === origin.parentId && sameArea(place.area, origin.area))) {
    setVisited([...visited, origin])
  }
  const locations = storageLocations(currentUser, items, projects, origin, visited)
  // 進來時的位置先記下：專案的權限還沒讀到時不在選項裡（下拉選單暫時顯示預設位置），讀到且允許後自動選回來
  const [locationKey, setLocationKey] = useState(() =>
    origin ? keyOf(origin.area, origin.parentId) : defaultLocationKey(locations, origin),
  )
  const [step, setStep] = useState<1 | 2>(1)
  const [template, setTemplate] = useState<DocTemplate>('blank')
  const [form, setForm] = useState<DocumentInput>({ template: 'blank', title: '', date: today(), body: '' })
  const [errors, setErrors] = useState<DocumentErrors>({})
  const [result, setResult] = useState<Result | null>(null)

  const location =
    locations.find((option) => option.key === locationKey) ??
    locations.find((option) => option.key === defaultLocationKey(locations, origin))!
  // 進入步驟 2 時確定的存放位置：之後資料夾被刪除也不偷偷改存別處，儲存時提示重新選擇
  const [chosen, setChosen] = useState<StorageLocation>(location)
  const chosenNow = locations.find((option) => option.key === chosen.key)

  function goNext() {
    setLocationKey(location.key)
    setChosen(location)
    // 換了模板才重填大綱；回上一步再進來時保留已填的內容
    if (form.template !== template) setForm({ ...form, template, body: templateInfo(template).outline })
    setStep(2)
  }

  const [saving, run] = useSubmitting()
  const save = () =>
    run(async () => {
      const validation = validateDocument(form)
      setErrors(validation)
      if (hasDocumentErrors(validation)) return
      if (!chosenNow) {
        // 表單開著時權限改成不允許（例如專案的 can_upload 變成 false）：不送出、不改存別處，請使用者重新選擇
        const permission = can(currentUser, 'upload', chosen.area)
        if (!permission.allowed) return setResult({ type: 'denied', label: chosen.label, reason: permission.reason })
        return setResult({ type: 'missing', label: chosen.label })
      }
      const saved = await createDocument(chosenNow.area, chosenNow.parentId, form, currentUser.id)
      if (saved.ok) return setResult({ type: 'saved', title: saved.value.name, location: chosenNow })
      if (saved.saveFailed) return setResult({ type: 'failed', message: saved.error })
      if (saved.error === MISSING_FOLDER) return setResult({ type: 'missing', label: chosenNow.label })
      setErrors({ title: saved.error })
    })

  return (
    <section className="flex min-h-full flex-col gap-6 p-8">
      {step === 1 ? (
        <>
          <PageHeader title="新增文件" />
          <h2 className="flex gap-4 text-[15px] leading-6 font-bold text-ink">
            <span>步驟 1／2</span>
            <span>選擇文件模板</span>
          </h2>
          <TemplateCards value={template} onChange={setTemplate} />
          <Select
            label="存放位置"
            className="w-full max-w-108"
            value={location.key}
            onChange={setLocationKey}
            options={locations.map((option) => ({ value: option.key, label: option.label }))}
          />
          <FooterActions>
            <Button variant="secondary" onClick={() => leave(backHref)}>
              取消
            </Button>
            <Button onClick={goNext}>下一步</Button>
          </FooterActions>
        </>
      ) : (
        <DocumentForm
          title={`填寫文件｜${templateInfo(form.template).label}`}
          step="步驟 2／2"
          value={form}
          errors={errors}
          locationText={(chosenNow ?? chosen).label}
          backLabel="上一步"
          onBack={() => setStep(1)}
          onChange={(value) => {
            setForm(value)
            setErrors({})
          }}
          onSave={() => void save()}
          saving={saving}
        />
      )}

      {result?.type === 'saved' && (
        <MessageDialog
          title="文件已儲存"
          onClose={() => leave(locationHref(result.location, currentUser))}
          actions={<Button onClick={() => leave(locationHref(result.location, currentUser))}>返回檔案管理頁</Button>}
        >
          <p>
            「{result.title}」已存至{result.location.label}。
          </p>
        </MessageDialog>
      )}
      {result?.type === 'failed' && (
        <MessageDialog
          title="儲存失敗"
          onClose={() => setResult(null)}
          actions={<Button onClick={() => setResult(null)}>重回填寫文件</Button>}
        >
          <p>{result.message}</p>
          <p className="text-ink-2">您填寫的內容已保留，可以重回填寫文件後再試一次。</p>
        </MessageDialog>
      )}
      {result?.type === 'missing' && (
        <MessageDialog
          title="存放位置已不存在"
          onClose={() => setResult(null)}
          actions={
            <Button
              onClick={() => {
                setResult(null)
                setStep(1)
              }}
            >
              重新選擇存放位置
            </Button>
          }
        >
          <p>「{result.label}」已被刪除，文件尚未儲存。</p>
          <p className="text-ink-2">您填寫的內容已保留，請重新選擇存放位置後再儲存。</p>
        </MessageDialog>
      )}
      {result?.type === 'denied' && (
        <MessageDialog
          title="無法存到這個位置"
          onClose={() => setResult(null)}
          actions={
            <Button
              onClick={() => {
                setResult(null)
                setStep(1)
              }}
            >
              重新選擇存放位置
            </Button>
          }
        >
          <p>
            無法存到「{result.label}」：{result.reason.replace(/。$/, '')}。文件尚未儲存。
          </p>
          <p className="text-ink-2">您填寫的內容已保留，請重新選擇存放位置後再儲存。</p>
        </MessageDialog>
      )}
    </section>
  )
}
