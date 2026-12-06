import { fullName } from '../domain/format'
import { descendantsOf } from '../domain/listing'
import type { FileArea, FileItem } from '../domain/types'
import { openDeniedLines } from '../domain/messages'
import { deleteItem } from '../store/actions'
import { getFileStore } from '../store/fileStore'
import { DeleteDialog, MessageDialog } from './MessageDialogs'
import { NewFolderDialog } from './NewFolderDialog'
import { RenameDialog } from './RenameDialog'

/** 首頁目前開著的對話框 */
export type FileDialogState =
  | { type: 'newFolder' }
  | { type: 'rename'; item: FileItem }
  | { type: 'delete'; item: FileItem }
  | { type: 'openDenied'; item: FileItem }
  | { type: 'message'; title: string; lines: string[] }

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
}: {
  dialog: FileDialogState | null
  setDialog: (dialog: FileDialogState | null) => void
  onDone: (notice: string) => void
  area: FileArea | null
  parentId: string | null
  locationLabel: string
  userId: number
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
