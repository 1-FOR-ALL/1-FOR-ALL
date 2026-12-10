import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'

/** 放棄變更確認（畫板 4-1b） */
export function DiscardDialog({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <Dialog
      title="放棄變更？"
      onClose={onKeep}
      actions={
        <>
          <Button variant="secondary" onClick={onKeep}>
            繼續編輯
          </Button>
          <Button variant="danger" onClick={onDiscard}>
            放棄變更
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6">你修改的內容尚未儲存，離開後將不會保留。</p>
    </Dialog>
  )
}
