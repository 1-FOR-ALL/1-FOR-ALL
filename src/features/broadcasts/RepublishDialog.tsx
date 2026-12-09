import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { BroadcastFormFields } from './BroadcastFormFields'
import { useBroadcasts } from './broadcastsContext'
import { creatorName, formatDateTime } from './format'
import { PublishSuccessDialog, ReplaceDialog } from './PublishDialogs'
import { endReasonLabels, MAX_ACTIVE_BROADCASTS, type Broadcast } from './types'
import { useBroadcastForm } from './useBroadcastForm'

/**
 * 重新發布（畫板 6-1）：帶入原文字、按鈕、連結，開始與結束要重新設定；
 * 送出走與建立相同的檢查、3 則上限與成功對話框，建立新廣播，原廣播留在歷史。
 */
export function RepublishDialog({ original, onClose }: { original: Broadcast; onClose: () => void }) {
  const { now, activeBroadcasts, createBroadcast, replaceAndCreate } = useBroadcasts()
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
  const [replacing, setReplacing] = useState(false)
  const [created, setCreated] = useState<Broadcast | null>(null)

  const submit = () => {
    if (!form.validate({ now: new Date(), mode: 'republish' })) return
    if (activeBroadcasts.length >= MAX_ACTIVE_BROADCASTS) setReplacing(true)
    else setCreated(createBroadcast(form.values))
  }

  if (created) return <PublishSuccessDialog broadcast={created} now={new Date()} onConfirm={onClose} />

  return (
    <>
      <Dialog
        title="重新發布廣播"
        width={800}
        showClose
        onClose={replacing ? undefined : onClose}
        actions={
          <>
            <Button variant="secondary" onClick={onClose}>
              取消
            </Button>
            <Button onClick={submit}>重新發布</Button>
          </>
        }
      >
        <p className="text-[13px] leading-5 text-ink-2">
          原廣播：
          <span className="font-mono">
            {formatDateTime(original.start_at)} – {formatDateTime(original.ended_at ?? original.end_at)}
          </span>
          ｜建立者 {creatorName(original.created_by)}｜下線原因 {endReasonLabels[original.end_reason ?? 'expired']}
        </p>
        <BroadcastFormFields values={form.values} errors={form.errors} setField={form.setField} now={now} variant="dialog" />
      </Dialog>
      {replacing && (
        <ReplaceDialog
          broadcasts={activeBroadcasts}
          now={now}
          onCancel={() => setReplacing(false)}
          onConfirm={(replaceId) => {
            setReplacing(false)
            // 取代視窗可能開了一段時間：用按下確認的當下時間重新檢查，時間已過就回到表單顯示錯誤，保留原廣播
            if (!form.validate({ now: new Date(), mode: 'republish' })) return
            setCreated(replaceAndCreate(replaceId, form.values))
          }}
        />
      )}
    </>
  )
}
