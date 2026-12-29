import { CircleAlert, CircleCheck, ChevronLeft, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { userName } from './format'

/** 頭像：圓形 yellow-200 底、2px 白外框、姓名第一個字；sm＝24（列表、作者列），md＝28（回覆） */
export function Avatar({ userId, name, size = 'sm' }: { userId?: number; name?: string; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'size-6 text-[11px]' : 'size-7 text-[13px]'
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-yellow-200 font-bold text-ink ring-2 ring-white ${box}`}
      aria-hidden="true"
    >
      {[...(name ?? userName(userId ?? -1))][0]}
    </span>
  )
}

/** 返回連結：chevron-left 16＋文字 700 13 ink-2 */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="flex w-fit items-center gap-1 text-[13px] leading-5 font-bold text-ink-2 hover:text-ink">
      <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
      {children}
    </Link>
  )
}

/** 作者列：頭像、姓名 700 13、時間 mono 500 13 ink-2 */
export function AuthorLine({
  userId,
  name,
  time,
  hideAvatar = false,
}: {
  userId?: number
  name?: string
  time: string
  hideAvatar?: boolean
}) {
  const shown = name ?? userName(userId ?? -1)
  return (
    <div className="flex items-center gap-2">
      {!hideAvatar && <Avatar name={shown} />}
      <span className="text-[13px] leading-5 font-bold text-ink">{shown}</span>
      <span className="ml-1 font-mono text-[13px] leading-5 font-medium text-ink-2">{time}</span>
    </div>
  )
}

/** 統計：回覆數 R｜點擊數 V（13 ink-2） */
export function PostStats({ replies, views }: { replies: number; views: number }) {
  return (
    <span className="shrink-0 text-[13px] leading-5 text-ink-2">
      回覆數 {replies}｜點擊數 {views}
    </span>
  )
}

/**
 * 提示列：白底 1px line、圓角 4、高 44、寬 620（內容區較窄時縮小，左右各留 32），置中在內容區頂部列下方 28px。
 * 「完成」會自動隱藏；「失敗」（有 onClose）不會自動隱藏，訊息完整顯示並附關閉按鈕。
 */
export function Toast({ message, onClose }: { message: string; onClose?: () => void }) {
  const failed = onClose !== undefined
  return (
    <div
      role={failed ? 'alert' : 'status'}
      className={`absolute top-7 left-1/2 z-40 flex w-[620px] max-w-[calc(100%-4rem)] -translate-x-1/2 items-center gap-2 rounded border bg-white px-4 text-[15px] leading-6 text-ink shadow-sm ${failed ? 'min-h-11 border-warning py-2' : 'h-11 border-line'}`}
    >
      {failed ? (
        <CircleAlert className="size-4 shrink-0 text-warning" strokeWidth={1.5} aria-hidden="true" />
      ) : (
        <CircleCheck className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      )}
      <span className="shrink-0 font-bold">{failed ? '失敗' : '完成'}</span>
      <span className="text-ink-3" aria-hidden="true">
        ｜
      </span>
      <span className={failed ? 'min-w-0 flex-1' : 'truncate'}>{message}</span>
      {failed && (
        <button
          type="button"
          aria-label="關閉提示"
          onClick={onClose}
          className="flex size-6 shrink-0 items-center justify-center rounded text-ink-2 outline-offset-2 hover:text-ink focus-visible:outline focus-visible:outline-ink"
        >
          <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

/** 卡片右上的文字操作：圖示 16＋文字 13，高 24 */
export function ActionButton({
  icon: Icon,
  label,
  onClick,
  disabled = false,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="relative z-10 flex h-6 items-center gap-1 rounded px-1 text-[13px] leading-5 font-bold text-ink-2 outline-offset-2 hover:bg-teal-50 hover:text-ink focus-visible:outline focus-visible:outline-ink disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-transparent"
    >
      <Icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
      {label}
    </button>
  )
}
