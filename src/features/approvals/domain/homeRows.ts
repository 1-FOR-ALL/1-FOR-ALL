import { isAwaiting } from './selectors'
import type { ApprovalRequest } from './types'

/** 簽核首頁「申請人／進度」欄：等待自己簽核顯示申請人，自己的申請顯示進度 */
export function progressText(request: ApprovalRequest, viewerId: number, applicantName: string): string {
  if (request.applicantId !== viewerId) return `申請人：${applicantName}`
  switch (request.status) {
    case 'draft':
      return '我的申請・草稿'
    case 'in_review':
      return `我的申請・第 ${(request.currentStageIndex ?? 0) + 1} 關`
    case 'returned':
      return '我的申請・請修改後重送'
    case 'approved':
      return '我的申請・已結案'
    case 'rejected':
      return '我的申請・已駁回'
    case 'withdrawn':
      return '我的申請・已撤銷'
  }
}

/** 最近動態：等待 viewer 簽核或 viewer 自己的申請，依最後活動時間由新到舊，最多 limit 筆 */
export function recentActivity(requests: readonly ApprovalRequest[], viewerId: number, limit = 10): ApprovalRequest[] {
  return requests
    .filter((request) => isAwaiting(request, viewerId) || request.applicantId === viewerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit)
}
