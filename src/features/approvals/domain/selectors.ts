import type { ApprovalRequest } from './types'

/** 舊版在文件簽核申請的請假：請假已改由出缺勤模組處理，這些申請只能檢視，不能簽核、修改或撤銷 */
export function isReadOnlyLegacy(request: ApprovalRequest): boolean {
  return request.formType === 'leave'
}

/** 目前關卡的簽核人 id；非簽核中時為 null */
export function currentApproverId(request: ApprovalRequest): number | null {
  if (request.status !== 'in_review' || request.currentStageIndex === null) return null
  return request.stages[request.currentStageIndex]?.approverId ?? null
}

/** 這筆申請是否正等待 userId 簽核（唯讀的舊請假申請不算，不會出現在待簽核與側欄紅點） */
export function isAwaiting(request: ApprovalRequest, userId: number): boolean {
  return !isReadOnlyLegacy(request) && currentApproverId(request) === userId
}

export function pendingFor(requests: readonly ApprovalRequest[], userId: number): ApprovalRequest[] {
  return requests.filter((request) => isAwaiting(request, userId))
}

/** userId 曾核准、退回或駁回過的申請 */
export function reviewedBy(requests: readonly ApprovalRequest[], userId: number): ApprovalRequest[] {
  return requests.filter((request) =>
    request.history.some(
      (entry) => entry.actorId === userId && (entry.action === 'approve' || entry.action === 'return' || entry.action === 'reject'),
    ),
  )
}

export function ownedBy(requests: readonly ApprovalRequest[], userId: number): ApprovalRequest[] {
  return requests.filter((request) => request.applicantId === userId)
}

/** 最後一筆退回或駁回紀錄（顯示退回／駁回意見橫幅用） */
export function lastDecisionComment(request: ApprovalRequest) {
  for (let index = request.history.length - 1; index >= 0; index--) {
    const entry = request.history[index]
    if (entry.action === 'return' || entry.action === 'reject') return entry
    if (entry.action === 'resubmit') return undefined
  }
  return undefined
}

/** 依最後活動時間由新到舊排序 */
export function byLatestActivity(a: ApprovalRequest, b: ApprovalRequest): number {
  return b.updatedAt.localeCompare(a.updatedAt)
}

/** 修改頁只開放申請人本人的草稿與退回件 */
export function isEditableBy(request: ApprovalRequest, userId: number): boolean {
  return !isReadOnlyLegacy(request) && (request.status === 'draft' || request.status === 'returned') && request.applicantId === userId
}
