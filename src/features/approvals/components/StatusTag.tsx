import { Check } from 'lucide-react'
import type { ApprovalRequest } from '../domain/types'
import { statusTagContent, toneClasses, type TagContent } from './statusTagContent'

export function Tag({ label, tone }: TagContent) {
  return (
    <span
      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded px-2 text-[13px] leading-5 font-bold whitespace-nowrap ${toneClasses[tone]}`}
    >
      {tone === 'approved' && <Check size={16} aria-hidden="true" />}
      {label}
    </span>
  )
}

/** 全部簽核頁面共用的狀態標籤 */
export function StatusTag({
  request,
  viewerId,
  showStage,
}: {
  request: ApprovalRequest
  viewerId: number
  showStage?: boolean
}) {
  return <Tag {...statusTagContent(request, viewerId, showStage)} />
}
