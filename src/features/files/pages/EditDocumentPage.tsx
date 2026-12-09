import { FileX } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { DocumentForm } from '../components/DocumentForm'
import { MessageDialog } from '../components/MessageDialogs'
import { demoProjects } from '../domain/demoData'
import { templateInfo } from '../domain/docs'
import { locationLabel } from '../domain/locations'
import { can } from '../domain/permissions'
import type { FileItem } from '../domain/types'
import { saveDocumentEdit, validateDocument, type DocumentInput } from '../store/actions'
import { useFileItems } from '../store/hooks'
import { FILES_PATH, locationHref } from '../routes'
import { useFilesTabs } from '../tabs/useFilesTabs'
import { useSubmitting } from '../components/useSubmitting'

/** 編輯文件（Edit a document）：只有 DOCS 且有編輯權限時才能進入 */
export function EditDocumentPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const { leave } = useFilesTabs()
  const items = useFileItems()
  const item = items.find((candidate) => candidate.id === id)

  if (!item || item.kind !== 'doc' || !item.doc || !can(currentUser, 'edit', item.area, item).allowed) {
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
  return <EditDocument key={item.id} item={item} label={locationLabel(items, demoProjects, item.area, item.parentId)} />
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
  const [errors, setErrors] = useState<{ title?: string; date?: string }>({})
  const [result, setResult] = useState<{ type: 'saved'; saved: FileItem } | { type: 'failed'; message: string } | null>(null)
  const back = locationHref(item, currentUser)

  const [saving, run] = useSubmitting()
  const save = () =>
    run(async () => {
      const validation = validateDocument(form)
      setErrors(validation)
      if (validation.title || validation.date) return
      const saved = await saveDocumentEdit(item.id, form)
      if (saved.ok) return setResult({ type: 'saved', saved: saved.value })
      if (saved.saveFailed) return setResult({ type: 'failed', message: saved.error })
      setErrors({ title: saved.error })
    })

  return (
    <section className="flex min-h-full flex-col p-8">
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
    </section>
  )
}
