import { Button } from '../../../components/ui/Button'
import { formatSize, fullName } from '../domain/format'
import { descendantsOf } from '../domain/listing'
import type { FileArea, FileItem } from '../domain/types'
import { openDeniedLines } from '../domain/messages'
import { deleteItem } from '../store/actions'
import type { DownloadFormat } from '../store/download'
import { getFileStore } from '../store/fileStore'
import { DeleteDialog, MessageDialog } from './MessageDialogs'
import { NewFolderDialog } from './NewFolderDialog'
import { PreviewDialog } from './PreviewDialog'
import { RenameDialog } from './RenameDialog'

/** 首頁目前開著的對話框 */
export type FileDialogState =
  | { type: 'newFolder' }
  | { type: 'rename'; item: FileItem }
  | { type: 'delete'; item: FileItem }
  | { type: 'openDenied'; item: FileItem }
  | { type: 'message'; title: string; lines: string[] }
  | { type: 'preview'; item: FileItem }
  | { type: 'downloadDone'; name: string; size: number }
  | { type: 'downloadFailed'; item: FileItem; format: DownloadFormat; error: string }

/**
 * 依狀態顯示對話框；動作成功時呼叫 onDone（完成提示列文字），
 * 儲存失敗時換成「儲存失敗」訊息對話框。
 */
export function FileDialogs({
  dialog,
  setDialog,
  onDone,
  area,
  parentId,
  locationLabel,
  userId,
  onDownload,
  onPrint,
}: {
  dialog: FileDialogState | null
  setDialog: (dialog: FileDialogState | null) => void
  onDone: (notice: string) => void
  area: FileArea | null
  parentId: string | null
  locationLabel: string
  userId: number
  onDownload: (item: FileItem, format: DownloadFormat) => void
  onPrint: (item: FileItem) => void
}) {
  if (!dialog) return null
  const close = () => setDialog(null)
  const saveFailed = (message: string) => setDialog({ type: 'message', title: '儲存失敗', lines: [message] })
  const done = (notice: string) => {
    setDialog(null)
    onDone(notice)
  }

  switch (dialog.type) {
    case 'newFolder':
      return area ? (
        <NewFolderDialog
          area={area}
          parentId={parentId}
          locationLabel={locationLabel}
          userId={userId}
          onClose={close}
          onCreated={(folder) => done(`已建立資料夾「${folder.name}」。`)}
          onSaveFailed={saveFailed}
        />
      ) : null
    case 'rename':
      return (
        <RenameDialog
          item={dialog.item}
          onClose={close}
          onRenamed={(renamed) => done(`已將${renamed.kind === 'folder' ? '資料夾名稱' : '檔名'}改為「${fullName(renamed)}」。`)}
          onSaveFailed={saveFailed}
        />
      )
    case 'delete': {
      const item = dialog.item
      const childCount = item.kind === 'folder' ? descendantsOf(getFileStore().getSnapshot(), item.id).length : 0
      return (
        <DeleteDialog
          item={item}
          childCount={childCount}
          onClose={close}
          onConfirm={() => {
            const result = deleteItem(item.id)
            if (result.ok) done(`已刪除「${fullName(item)}」。`)
            else saveFailed(result.error)
          }}
        />
      )
    }
    case 'openDenied':
      return (
        <MessageDialog title="權限不足" onClose={close}>
          {openDeniedLines(dialog.item).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </MessageDialog>
      )
    case 'preview': {
      const item = dialog.item
      return (
        <PreviewDialog
          item={item}
          onClose={close}
          onPrint={() => onPrint(item)}
          onDownload={() => onDownload(item, item.kind === 'doc' ? 'word' : 'original')}
        />
      )
    }
    case 'downloadDone':
      return (
        <MessageDialog title="下載完成" onClose={close}>
          <p>
            已將「{dialog.name}」（{formatSize(dialog.size)}）儲存至「下載」資料夾。
          </p>
        </MessageDialog>
      )
    case 'downloadFailed': {
      const { item, format } = dialog
      return (
        <MessageDialog
          title="下載失敗"
          onClose={close}
          actions={
            <>
              <Button variant="secondary" onClick={close}>
                取消
              </Button>
              <Button onClick={() => onDownload(item, format)}>重新下載</Button>
            </>
          }
        >
          <p>
            「{fullName(item)}」下載失敗：{dialog.error}
          </p>
        </MessageDialog>
      )
    }
    case 'message':
      return (
        <MessageDialog title={dialog.title} onClose={close}>
          {dialog.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </MessageDialog>
      )
  }
}
