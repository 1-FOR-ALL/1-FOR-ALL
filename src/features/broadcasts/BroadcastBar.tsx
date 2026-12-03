import { ChevronDown, Megaphone, X } from 'lucide-react'
import { useState } from 'react'
import { useBroadcasts } from './broadcastsContext'
import type { Broadcast } from './types'

const jumpButtonClass =
  'flex h-7 shrink-0 items-center rounded bg-ink px-3 text-[15px] font-bold whitespace-nowrap text-white'

/**
 * 單列廣播（Design System「廣播列」）：高 36、yellow-100 → teal-100 水平漸層、左右內距 24、項目間距 24。
 * 管理端預覽時不傳計數與展開鈕，✕ 以 previewClose 顯示為示意。
 */
export function BroadcastRow({
  broadcast,
  counter,
  expandControl,
  onDismiss,
  previewClose = false,
  className = '',
}: {
  broadcast: Pick<Broadcast, 'message' | 'button_text' | 'link_url'>
  counter?: string
  expandControl?: { expanded: boolean; onToggle: () => void }
  onDismiss?: () => void
  /** 管理端預覽用：顯示不可點的 ✕ 示意 */
  previewClose?: boolean
  className?: string
}) {
  return (
    <div className={`flex h-broadcast items-center gap-6 bg-linear-to-r from-yellow-100 to-teal-100 px-6 text-ink ${className}`}>
      <span className="flex shrink-0 items-center gap-1 text-[12px] font-bold">
        <Megaphone className="size-4" strokeWidth={1.5} aria-hidden="true" />
        廣播通知
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <p className="truncate text-[13px] leading-5">{broadcast.message}</p>
        {broadcast.button_text &&
          (broadcast.link_url ? (
            <a href={broadcast.link_url} target="_blank" rel="noopener noreferrer" className={`${jumpButtonClass} hover:bg-ink-2`}>
              {broadcast.button_text}
            </a>
          ) : (
            // 表單預覽時還沒填連結：顯示不可點的按鈕
            <span className={jumpButtonClass}>{broadcast.button_text}</span>
          ))}
      </div>
      {counter && <span className="shrink-0 font-mono text-[13px] font-medium">{counter}</span>}
      {expandControl && (
        <button
          type="button"
          onClick={expandControl.onToggle}
          aria-expanded={expandControl.expanded}
          aria-label={expandControl.expanded ? '收合廣播' : '展開全部廣播'}
          className="shrink-0 rounded p-0.5 hover:bg-black/5"
        >
          <ChevronDown
            className={`size-4 ${expandControl.expanded ? 'rotate-180' : ''}`}
            strokeWidth={1.5}
            aria-hidden="true"
          />
        </button>
      )}
      {previewClose && <X className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={`關閉廣播：${broadcast.message}`}
          className="shrink-0 rounded p-0.5 hover:bg-black/5"
        >
          <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

/**
 * 全站廣播列：放在共用版面最上方，所有角色都看得到播放中的廣播。
 * 已關閉的廣播只記在這個元件的 state（重新整理後會再出現）；共用版面換頁時不會卸載，所以換頁不會重設。
 */
export function BroadcastBar() {
  const { liveBroadcasts } = useBroadcasts()
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const [expanded, setExpanded] = useState(false)

  const visible = liveBroadcasts.filter((item) => !dismissed.has(item.id))
  if (visible.length === 0) return null

  const isExpanded = expanded && visible.length > 1
  const dismiss = (id: string) => setDismissed((prev) => new Set(prev).add(id))
  const [first, ...rest] = visible

  return (
    <div data-broadcast-bar className="sticky top-0 z-40 h-broadcast" role="region" aria-label="全站廣播">
      <BroadcastRow
        broadcast={first}
        counter={`廣播 1／${visible.length}`}
        expandControl={visible.length > 1 ? { expanded: isExpanded, onToggle: () => setExpanded(!isExpanded) } : undefined}
        onDismiss={() => dismiss(first.id)}
      />
      {isExpanded && (
        <div className="absolute inset-x-0 top-full border-b border-line">
          {rest.map((item) => (
            <BroadcastRow key={item.id} broadcast={item} onDismiss={() => dismiss(item.id)} />
          ))}
        </div>
      )}
    </div>
  )
}
