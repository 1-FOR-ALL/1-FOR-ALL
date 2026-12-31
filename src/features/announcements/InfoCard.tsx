import type { ReactNode } from 'react'
import { announcementCreatorName, formatDateTime } from './format'
import type { Announcement } from './types'

function InfoItem({
  label,
  children,
  mono = true,
  labelWidth,
}: {
  label: string
  children: ReactNode
  mono?: boolean
  labelWidth: string
}) {
  return (
    <div className="flex items-center">
      <dt className={`${labelWidth} shrink-0 text-[13px] leading-5 text-ink-2`}>{label}</dt>
      <dd className={mono ? 'font-mono text-[13px] leading-5 font-medium text-ink' : 'text-[15px] leading-6 text-ink'}>{children}</dd>
    </div>
  )
}

/**
 * 公告資訊卡（畫板 4、員工畫板 2）：三欄，發布時間／下架時間／建立者，建立時間／最後更新。
 * 標籤寬：詳情頁 72、唯讀彈窗（compact）64。
 */
export function InfoCard({
  announcement,
  compact = false,
  className = '',
}: {
  announcement: Announcement
  compact?: boolean
  className?: string
}) {
  const labelWidth = compact ? 'w-16' : 'w-18'
  return (
    <dl className={`grid grid-cols-3 gap-x-6 gap-y-2.5 rounded-lg border border-line bg-white px-6 pt-6.5 pb-5.5 ${className}`}>
      <InfoItem labelWidth={labelWidth} label="發布時間">
        {formatDateTime(announcement.publish_at)}
      </InfoItem>
      <InfoItem labelWidth={labelWidth} label="下架時間">
        {formatDateTime(announcement.expire_at)}
      </InfoItem>
      <InfoItem labelWidth={labelWidth} label="建立者" mono={false}>
        {announcementCreatorName(announcement)}
      </InfoItem>
      <InfoItem labelWidth={labelWidth} label="建立時間">
        {formatDateTime(announcement.created_at)}
      </InfoItem>
      <InfoItem labelWidth={labelWidth} label="最後更新">
        {formatDateTime(announcement.updated_at)}
      </InfoItem>
    </dl>
  )
}
