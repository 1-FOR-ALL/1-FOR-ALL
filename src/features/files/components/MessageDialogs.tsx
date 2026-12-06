import type { ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { fullName } from '../domain/format'
import type { FileItem } from '../domain/types'

/** 只有一個「確定」按鈕的訊息對話框（權限不足、儲存失敗、完成結果） */
export function MessageDialog({
  title,
  children,
  onClose,
  actions,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  actions?: ReactNode
}) {
  return (
    <Dialog title={title} onClose={onClose} actions={actions ?? <Button onClick={onClose}>確定</Button>}>
      <div className="flex flex-col gap-2 text-[15px] leading-6">{children}</div>
    </Dialog>
  )
}

/** 刪除確認（設計稿 5-5）：資料夾會說明連同刪除的項目數 */
export function DeleteDialog({
  item,
  childCount,
  onClose,
  onConfirm,
}: {
  item: FileItem
  childCount: number
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog
      title={item.kind === 'folder' ? '刪除資料夾' : '刪除檔案'}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            刪除
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2 text-[15px] leading-6">
        <p>確定要刪除「{fullName(item)}」嗎？刪除後將無法復原。</p>
        {item.kind === 'folder' && childCount > 0 && <p className="text-warning">資料夾內的 {childCount} 個項目也會一併刪除。</p>}
      </div>
    </Dialog>
  )
}
