import { FileX } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { EmptyState } from '../../../components/ui/EmptyState'
import { FileDialogs, type FileDialogState } from '../components/FileDialogs'
import { PreviewActions, PreviewContent } from '../components/PreviewDialog'
import { demoProjects } from '../domain/demoData'
import { fullName } from '../domain/format'
import { locationLabel } from '../domain/locations'
import { can } from '../domain/permissions'
import type { FileItem } from '../domain/types'
import { downloadItem, type DownloadFormat } from '../store/download'
import { useFileItems } from '../store/hooks'
import { printItem } from '../store/print'

/** 整頁預覽（點檔名另開瀏覽器分頁）：檔案資訊、預覽區與分頁、列印、下載 */
export function PreviewPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const items = useFileItems()
  const [dialog, setDialog] = useState<FileDialogState | null>(null)
  const item = items.find((candidate) => candidate.id === id)

  if (!item || item.kind === 'folder' || !can(currentUser, 'open', item.area, item).allowed) {
    return (
      <section className="p-8">
        <EmptyState icon={FileX} title="找不到此檔案" description="檔案可能已被刪除，或您沒有開啟權限。" />
      </section>
    )
  }

  async function runDownload(target: FileItem, format: DownloadFormat) {
    const result = await downloadItem(target, format)
    if (result.ok) setDialog({ type: 'downloadDone', name: result.name, size: result.size })
    else setDialog({ type: 'downloadFailed', item: target, format, error: result.error })
  }
  async function runPrint(target: FileItem) {
    const result = await printItem(target)
    if (!result.ok) setDialog({ type: 'message', title: '列印失敗', lines: [result.error] })
  }

  return (
    <section className="flex flex-col gap-6 p-8">
      <div className="flex min-h-9 items-center justify-between gap-4">
        <h1 className="min-w-0 truncate text-[28px] leading-9 font-black text-ink">{fullName(item)}</h1>
        <div className="flex shrink-0 items-center gap-3">
          <PreviewActions
            item={item}
            onPrint={() => void runPrint(item)}
            onDownload={() => void runDownload(item, item.kind === 'doc' ? 'word' : 'original')}
          />
        </div>
      </div>
      <PreviewContent key={item.id} item={item} />
      <FileDialogs
        dialog={dialog}
        setDialog={setDialog}
        onDone={() => setDialog(null)}
        area={item.area}
        parentId={item.parentId}
        locationLabel={locationLabel(items, demoProjects, item.area, item.parentId)}
        userId={currentUser.id}
        onDownload={(target, format) => void runDownload(target, format)}
        onPrint={(target) => void runPrint(target)}
      />
    </section>
  )
}
