import { isAwaiting } from '../domain/selectors'
import type { ApprovalRequest } from '../domain/types'

export type TagTone = 'yellow' | 'teal' | 'warning' | 'approved' | 'withdrawn'

/** Tailwind 需要完整的 class 字串才能產生樣式 */
export const toneClasses: Record<TagTone, string> = {
  yellow: 'bg-yellow-200 text-yellow-800',
  teal: 'bg-teal-200 text-teal-800',
  warning: 'bg-warning-soft text-warning-strong',
  approved: 'border border-ink bg-white text-ink',
  withdrawn: 'border border-line bg-paper-soft text-ink-2',
}

export interface TagContent {
  label: string
  tone: TagTone
}

/**
 * 狀態標籤的文字與樣式。
 * 簽核中：等待 viewer 簽核時顯示「待簽核」，否則顯示「簽核中」（showStage 時加上「・第 N 關」）。
 */
export function statusTagContent(request: ApprovalRequest, viewerId: number, showStage = false): TagContent {
  switch (request.status) {
    case 'draft':
      return { label: '草稿', tone: 'yellow' }
    case 'in_review':
      if (isAwaiting(request, viewerId)) return { label: '待簽核', tone: 'yellow' }
      return {
        label: showStage ? `簽核中・第 ${(request.currentStageIndex ?? 0) + 1} 關` : '簽核中',
        tone: 'teal',
      }
    case 'returned':
      return { label: '已退回', tone: 'warning' }
    case 'approved':
      return { label: '已核准', tone: 'approved' }
    case 'rejected':
      return { label: '已駁回', tone: 'warning' }
    case 'withdrawn':
      return { label: '已撤銷', tone: 'withdrawn' }
  }
}
