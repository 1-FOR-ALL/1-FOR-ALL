import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { BroadcastFormFields } from './BroadcastFormFields'
import { useBroadcasts } from './broadcastsContext'
import { broadcastCreatorName, formatDateTime } from './format'
import { PublishSuccessDialog, ReplaceDialog } from './PublishDialogs'
import { endReasonLabels, type Broadcast } from './types'
import { useBroadcastForm } from './useBroadcastForm'
import { usePublishFlow } from './usePublishFlow'

/**
 * 重新發布（畫板 6-1）：帶入原文字、按鈕、連結，開始與結束要重新設定；
 * 送出走與建立相同的檢查、3 則上限與成功對話框，建立新廣播，原廣播留在歷史。
 */
export function RepublishDialog({ original, onClose }: { original: Broadcast; onClose: () => void }) {
  const { now, trustLocalClock, activeBroadcasts } = useBroadcasts()
  const form = useBroadcastForm({
    initial: {
      message: original.message,
      button_text: original.button_text ?? '',
      link_url: original.link_url ?? '',
      start_mode: 'now',
      start_at: '',
      end_at: '',
    },
  })
  const flow = usePublishFlow(form, 'republish')
  /** 關閉視窗：同步取消還在排隊的發布 */
  const close = () => {
    flow.cancelPending()
    onClose()
  }

  if (flow.created) return <PublishSuccessDialog broadcast={flow.created} now={new Date()} onConfirm={onClose} />

  return (
    <>
      <Dialog
        title="重新發布廣播"
        width={800}
        showClose
        onClose={flow.replacing ? undefined : close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              取消
            </Button>
            <Button onClick={flow.submit}>重新發布</Button>
          </>
        }
      >
        <p className="text-[13px] leading-5 text-ink-2">
          原廣播：
          <span className="font-mono">
            {formatDateTime(original.start_at)} – {formatDateTime(original.ended_at ?? original.end_at)}
          </span>
          ｜建立者 {broadcastCreatorName(original)}｜下線原因 {endReasonLabels[original.end_reason ?? 'expired']}
        </p>
        <BroadcastFormFields
          values={form.values}
          errors={form.errors}
          setField={form.setField}
          now={trustLocalClock ? now : null}
          variant="dialog"
        />
        {flow.formNotice && <FieldError>{flow.formNotice}</FieldError>}
      </Dialog>
      {flow.replacing && (
        <ReplaceDialog
          broadcasts={activeBroadcasts}
          now={now}
          notice={flow.replaceNotice}
          onCancel={flow.cancelReplace}
          onConfirm={flow.confirmReplace}
        />
      )}
    </>
  )
}
