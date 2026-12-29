import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { FieldError } from '../../components/ui/FieldError'
import { useBroadcasts } from './broadcastsContext'
import { broadcastCreatorName, formatDateTime } from './format'
import { LoadStatus } from './LoadStatus'
import { getBroadcastStatus } from './status'
import { MAX_ACTIVE_BROADCASTS, statusLabels, type Broadcast } from './types'
import { REPLACEMENT_UNAVAILABLE_NOTICE } from './usePublishFlow'

/**
 * 已滿 3 則時選一則取代（畫板 2-3）；未選擇前「確認取代」停用。
 * 後端模式下管理清單可能還沒讀到（或讀取失敗）：這時沒有廣播可選，改顯示讀取狀態與「重試」，表單內容不受影響。
 */
export function ReplaceDialog({
  broadcasts,
  now,
  notice,
  onCancel,
  onConfirm,
}: {
  broadcasts: Broadcast[]
  now: Date
  /** 確認取代失敗時的提示（例如選中的廣播已被其他分頁取代） */
  notice?: string | null
  onCancel: () => void
  onConfirm: (replaceId: string) => void
}) {
  const { loadState, reload } = useBroadcasts()
  const [picked, setSelected] = useState<string | null>(null)
  // 選中的廣播已不在清單（已下線或被取代）時視為未選擇，需重新選
  const selected = picked && broadcasts.some((item) => item.id === picked) ? picked : null
  const shownNotice = notice ?? (picked && !selected ? REPLACEMENT_UNAVAILABLE_NOTICE : null)

  return (
    <Dialog
      title={`已達 ${MAX_ACTIVE_BROADCASTS} 則上限，要取代哪一則？`}
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
          <Button variant="danger" disabled={!selected} onClick={() => selected && onConfirm(selected)}>
            確認取代
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6">
        目前已有 {MAX_ACTIVE_BROADCASTS} 則廣播。請選一則，發布後它會立即下線並移到歷史廣播（下線原因：被取代）：
      </p>
      {shownNotice && <FieldError>{shownNotice}</FieldError>}
      {loadState.manage !== 'ready' && broadcasts.length === 0 && (
        <LoadStatus compact state={loadState.manage} onRetry={() => reload('manage')} errorText="無法載入目前的廣播，請稍後再試" />
      )}
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="要取代的廣播">
        {broadcasts.map((broadcast, index) => {
          const checked = selected === broadcast.id
          return (
            <label
              key={broadcast.id}
              className={`flex cursor-pointer gap-3 rounded p-3 pr-4 ${checked ? 'bg-teal-50 outline-2 -outline-offset-2 outline-ink' : 'border border-line bg-white'}`}
            >
              <input
                type="radio"
                name="replace"
                checked={checked}
                onChange={() => setSelected(broadcast.id)}
                className="mt-1 size-4 shrink-0 accent-ink"
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-[15px] leading-6 font-bold text-ink">
                  <span className="mr-2 font-mono text-[13px] font-medium">#{index + 1}</span>
                  {broadcast.message}
                </span>
                <span className="text-[13px] leading-5 text-ink-2">
                  {statusLabels[getBroadcastStatus(broadcast, now)]}｜原定結束{' '}
                  <span className="font-mono">{formatDateTime(broadcast.end_at)}</span>｜建立者 {broadcastCreatorName(broadcast)}
                </span>
              </span>
            </label>
          )
        })}
      </div>
    </Dialog>
  )
}

/** 發布成功（畫板 2-4）：立即上線與排程上線顯示不同標題 */
export function PublishSuccessDialog({ broadcast, now, onConfirm }: { broadcast: Broadcast; now: Date; onConfirm: () => void }) {
  const scheduled = getBroadcastStatus(broadcast, now) === 'scheduled'
  return (
    <Dialog title={scheduled ? '✓ 廣播已排程' : '✓ 廣播已上線'} onClose={onConfirm} actions={<Button onClick={onConfirm}>確定</Button>}>
      <p className="text-[15px] leading-6">
        {scheduled ? (
          <>
            將於 <span className="font-mono">{formatDateTime(broadcast.start_at)}</span> 上線，
          </>
        ) : (
          '已顯示在全站最上方，'
        )}
        <span className="font-mono">{formatDateTime(broadcast.end_at)}</span> 自動下線
      </p>
    </Dialog>
  )
}
