import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { TextField } from '../../components/ui/TextField'

/** 提前下架確認（畫板 4-2） */
export function UnpublishDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return (
    <Dialog
      title="提前下架此公告？"
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            確認下架
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6">下架後員工端將立即看不到這則公告，並移到「歷史公告」。</p>
    </Dialog>
  )
}

/** 刪除確認（畫板 4-3）：輸入值與標題完全相同（不去空白）才啟用「刪除」 */
export function DeleteDialog({ title, onCancel, onConfirm }: { title: string; onCancel: () => void; onConfirm: () => void }) {
  const [typed, setTyped] = useState('')
  return (
    <Dialog
      title="刪除此公告？"
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
          <Button variant="danger" disabled={typed !== title} onClick={onConfirm}>
            刪除
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6">刪除後無法復原。</p>
      <TextField label={`請輸入公告標題「${title}」以確認：`} value={typed} onChange={(event) => setTyped(event.target.value)} autoFocus />
    </Dialog>
  )
}
