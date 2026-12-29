import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { CONFIRM_IDLE, type ConfirmState } from './confirmState'

interface ConfirmProps {
  state?: ConfirmState
  onCancel: () => void
  onConfirm: () => void
}

function ConfirmDelete({ title, text, state = CONFIRM_IDLE, onCancel, onConfirm }: ConfirmProps & { title: string; text: string }) {
  return (
    <Dialog
      title={title}
      // 送出期間不能關閉（Esc 沒有作用）
      onClose={state.busy ? undefined : onCancel}
      actions={
        <>
          <Button variant="secondary" disabled={state.busy} onClick={onCancel}>
            取消
          </Button>
          <Button variant="danger" disabled={state.busy} onClick={onConfirm}>
            確定刪除
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6 text-ink">{text}</p>
      {state.error && <FieldError>{state.error}</FieldError>}
    </Dialog>
  )
}

/** 畫板 4-2a：刪除留言＝移至已刪除區 */
export function DeletePostDialog(props: ConfirmProps) {
  return <ConfirmDelete title="確定刪除留言？" text="留言將移至已刪除區，可於已刪除區還原。" {...props} />
}

/** 畫板 4-3a：刪除回覆（可在留言內還原） */
export function DeleteReplyDialog(props: ConfirmProps) {
  return <ConfirmDelete title="確定刪除回覆？" text="回覆刪除後，可於此留言中還原。" {...props} />
}
