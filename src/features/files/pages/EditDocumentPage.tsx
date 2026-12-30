import { FileX } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { DocumentForm } from '../components/DocumentForm'
import { MessageDialog } from '../components/MessageDialogs'
import { useAreaArchived, useFileProjects } from '../domain/projects'
import { templateInfo } from '../domain/docs'
import { locationLabel } from '../domain/locations'
import { can } from '../domain/permissions'
import type { FileItem } from '../domain/types'
import { LATEST_UNAVAILABLE } from '../domain/messages'
import {
  DOC_CONFLICT,
  PROJECT_ARCHIVED,
  saveDocumentEdit,
  validateDocument,
  hasDocumentErrors,
  type DocumentErrors,
  type DocumentInput,
} from '../store/actions'
import { useFileItems } from '../store/hooks'
import { FILES_PATH, locationHref } from '../routes'
import { useFilesTabs } from '../tabs/useFilesTabs'
import { useSubmitting } from '../components/useSubmitting'
import { loadLatestDocContent, useDocContent } from '../store/docContent'

/** 編輯文件（Edit a document）：只有 DOCS 且有編輯權限時才能進入 */
export function EditDocumentPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const items = useFileItems()
  const projects = useFileProjects(currentUser)
  const item = items.find((candidate) => candidate.id === id)

  // 後端模式的項目沒有內文，由 RemoteEditDocument 讀取
  if (!item || item.kind !== 'doc' || (!item.doc && !item.remote) || !can(currentUser, 'edit', item.area, item).allowed) {
    return <DocumentNotFound />
  }
  const label = locationLabel(items, projects, item.area, item.parentId)
  if (!item.doc) return <RemoteEditDocument key={item.id} item={item} label={label} />
  return <EditDocument key={item.id} item={item} label={label} />
}

/**
 * 後端模式：先讀文件內文（GET /api/files/:id）再顯示表單。
 * 傳給表單的版本是讀到的內文的版本，存檔帶的版本和表單一開始的內容一致。
 */
function RemoteEditDocument({ item, label }: { item: FileItem; label: string }) {
  const content = useDocContent(item)
  if (content.status === 'loading') return <p className="p-8 text-sm text-ink-2">載入中…</p>
  if (content.status === 'failed') {
    return (
      <section className="p-8">
        <EmptyState
          icon={FileX}
          title="無法載入文件"
          description="請稍後再試。"
          action={<Button onClick={content.reload}>重新載入</Button>}
        />
      </section>
    )
  }
  return <EditDocument item={{ ...item, version: content.version, doc: content.doc }} label={label} />
}

function DocumentNotFound() {
  const { leave } = useFilesTabs()
  return (
    <section className="p-8">
      <EmptyState
        icon={FileX}
        title="找不到此文件"
        description="文件可能已被刪除，或您沒有編輯權限。"
        action={<Button onClick={() => leave(FILES_PATH)}>回到檔案管理</Button>}
      />
    </section>
  )
}

function EditDocument({ item, label }: { item: FileItem; label: string }) {
  const { leave } = useFilesTabs()
  const { currentUser } = useCurrentUser()
  const doc = item.doc!
  const [form, setForm] = useState<DocumentInput>({ template: doc.template, title: doc.title, date: doc.date, body: doc.body })
  // 頁籤保持開著時，文件可能在別處被重新命名：使用者沒改過主題名稱就跟著更新，存檔才不會把檔名改回舊名
  const [savedTitle, setSavedTitle] = useState(doc.title)
  if (doc.title !== savedTitle) {
    setSavedTitle(doc.title)
    if (form.title === savedTitle) setForm({ ...form, title: doc.title })
  }
  const [errors, setErrors] = useState<DocumentErrors>({})
  // 開始編輯時的版本：儲存時用來確認文件沒有在別處（例如另一個分頁）存成新版本
  const [baseVersion, setBaseVersion] = useState(item.version)
  const [result, setResult] = useState<
    { type: 'saved'; saved: FileItem } | { type: 'failed'; message: string } | { type: 'conflict' } | { type: 'archived' } | null
  >(null)
  const back = locationHref(item, currentUser)
  // 頁籤保持開著時，專案可能在別處被封存：提示只能檢視，儲存由 saveDocumentEdit 擋下
  const archived = useAreaArchived(item.area)
  // 專案封存後才打開編輯頁（例如舊連結）：非管理員看不到文件內文。
  // 編輯頁開著時才被封存的不算：表單和填到一半的內容留著，復原專案後可以繼續儲存
  const [opened, setOpened] = useState(!archived || currentUser.role === 'admin')
  if (!opened && !archived) setOpened(true)

  const [saving, run] = useSubmitting()
  const save = () =>
    run(async () => {
      const validation = validateDocument(form)
      setErrors(validation)
      if (hasDocumentErrors(validation)) return
      const saved = await saveDocumentEdit(item.id, form, baseVersion, currentUser.id)
      if (saved.ok) return setResult({ type: 'saved', saved: saved.value })
      if (saved.saveFailed) return setResult({ type: 'failed', message: saved.error })
      if (saved.error === DOC_CONFLICT) return setResult({ type: 'conflict' })
      if (saved.error === PROJECT_ARCHIVED) return setResult({ type: 'archived' })
      setErrors({ title: saved.error })
    })

  // 後端模式「重新載入」讀最新內文中；讀取失敗的訊息
  const [reloading, setReloading] = useState(false)
  const [reloadError, setReloadError] = useState<string | null>(null)

  /** 放棄目前的修改，改用別處存好的最新內容 */
  async function reloadLatest() {
    let latest = { doc, version: item.version }
    if (item.remote) {
      // 後端模式：清單可能還沒讀到新版、或新版內文還沒讀到，直接向後端讀最新的內文與版本；
      // 讀到之前表單與版本都不換，失敗時保留草稿，可以再按一次
      if (reloading) return
      setReloading(true)
      setReloadError(null)
      try {
        latest = await loadLatestDocContent(item)
      } catch {
        setReloadError(LATEST_UNAVAILABLE)
        return
      } finally {
        setReloading(false)
      }
    }
    setForm({ template: latest.doc.template, title: latest.doc.title, date: latest.doc.date, body: latest.doc.body })
    setSavedTitle(latest.doc.title)
    setBaseVersion(latest.version)
    setErrors({})
    setResult(null)
  }

  if (!opened) return <DocumentNotFound />

  return (
    <section className="flex min-h-full flex-col p-8">
      {archived && (
        <p role="alert" className="mb-4 rounded border border-warning/30 bg-warning/5 p-3 text-sm">
          {PROJECT_ARCHIVED}
        </p>
      )}
      <DocumentForm
        title={`編輯文件｜${templateInfo(form.template).label}`}
        value={form}
        errors={errors}
        locationText={label}
        backLabel="取消"
        onBack={() => leave(back)}
        onChange={(value) => {
          setForm(value)
          setErrors({})
        }}
        onSave={() => void save()}
        saving={saving}
      />
      {result?.type === 'saved' && (
        <MessageDialog title="文件已儲存" onClose={() => leave(back)} actions={<Button onClick={() => leave(back)}>返回檔案管理頁</Button>}>
          <p>
            「{result.saved.name}」已儲存，版本更新為 {result.saved.version}。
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
      {result?.type === 'archived' && (
        <MessageDialog
          title="專案已封存"
          onClose={() => setResult(null)}
          actions={<Button onClick={() => setResult(null)}>繼續檢視</Button>}
        >
          <p>「{item.name}」所屬的專案已封存，這次的修改尚未儲存。</p>
          <p className="text-ink-2">您填寫的內容已保留；復原專案後可以再次儲存。</p>
        </MessageDialog>
      )}
      {result?.type === 'conflict' && (
        <MessageDialog
          title="文件已被更新"
          onClose={() => {
            // 讀最新內文中按 Esc 也不關閉（和兩個停用的按鈕一致），晚到的內容才不會蓋掉關閉後繼續輸入的文字
            if (reloading) return
            setReloadError(null)
            setResult(null)
          }}
          actions={
            <>
              <Button
                variant="secondary"
                disabled={reloading}
                onClick={() => {
                  setReloadError(null)
                  setResult(null)
                }}
              >
                繼續編輯
              </Button>
              <Button disabled={reloading} onClick={() => void reloadLatest()}>
                {reloading ? '載入中…' : '重新載入'}
              </Button>
            </>
          }
        >
          {reloadError && (
            <p role="alert" className="text-warning">
              {reloadError}
            </p>
          )}
          {item.remote ? (
            <p>{DOC_CONFLICT}，這次的修改尚未儲存。</p>
          ) : (
            <p>
              「{item.name}」已在其他地方儲存為 {item.version}，這次的修改尚未儲存。
            </p>
          )}
          <p className="text-ink-2">重新載入會改用最新內容並捨棄這次的修改；選「繼續編輯」會保留目前的內容，可以先複製需要的部分。</p>
        </MessageDialog>
      )}
    </section>
  )
}
