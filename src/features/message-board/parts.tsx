import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { userName } from './format'

/** 頭像：圓形 yellow-200 底、2px 白外框、姓名第一個字；sm＝24（列表、作者列），md＝28（回覆） */
export function Avatar({ userId, size = 'sm' }: { userId: number; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'size-6 text-[11px]' : 'size-7 text-[13px]'
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-yellow-200 font-bold text-ink ring-2 ring-white ${box}`}
      aria-hidden="true"
    >
      {[...userName(userId)][0]}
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
export function AuthorLine({ userId, time, hideAvatar = false }: { userId: number; time: string; hideAvatar?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {!hideAvatar && <Avatar userId={userId} />}
      <span className="text-[13px] leading-5 font-bold text-ink">{userName(userId)}</span>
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
