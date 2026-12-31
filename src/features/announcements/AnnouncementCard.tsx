import { StatusTag } from '../../components/ui/StatusTag'
import { announcementCreatorName, displayTitle, formatDate, scopeLabel } from './format'
import { getAnnouncementStatus } from './logic'
import type { Announcement } from './types'

/**
 * 公告卡片（畫板 1）：DS「卡片」白底 560×150、1px line、圓角 8、內距 24。
 * 上下內距 20：標題 700 16 →(8) 範圍標籤＋狀態標籤 →(12) 公告期間 13 ink-2（日期 mono）→(2) 建立者 13 ink-2。
 * 公告區不顯示狀態標籤（showStatus=false）。
 */
export function AnnouncementCard({
  announcement,
  now,
  showStatus = true,
  onOpen,
}: {
  announcement: Announcement
  now: Date
  showStatus?: boolean
  onOpen: () => void
}) {
  const status = getAnnouncementStatus(announcement, now)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[150px] min-w-0 flex-col items-start rounded-lg border border-line bg-white px-6 py-5 text-left hover:border-ink-3 focus-visible:outline focus-visible:outline-ink"
    >
      <h2 className="w-full shrink-0 truncate text-[16px] leading-6 font-bold text-ink">{displayTitle(announcement)}</h2>
      <span className="mt-2 flex shrink-0 flex-wrap gap-2">
        <StatusTag type="範圍">{scopeLabel(announcement)}</StatusTag>
        {showStatus &&
          (status === 'scheduled' ? <StatusTag type="等待他人">排程中</StatusTag> : <StatusTag type="已完成">已發布</StatusTag>)}
      </span>
      <span className="mt-3 flex shrink-0 flex-col gap-0.5">
        <span className="text-[13px] leading-5 text-ink-2">
          公告期間{' '}
          <span className="font-mono">
            {formatDate(announcement.publish_at)} – {formatDate(announcement.expire_at)}
          </span>
        </span>
        <span className="text-[13px] leading-5 text-ink-2">建立者：{announcementCreatorName(announcement)}</span>
      </span>
    </button>
  )
}
