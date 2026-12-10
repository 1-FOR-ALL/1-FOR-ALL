import type { ApprovalRequest, HistoryEntry } from './types'

export type TimelineState = 'done' | 'current' | 'upcoming' | 'returned' | 'rejected' | 'withdrawn'

export interface TimelineItem {
  key: string
  state: TimelineState
  /** 例如「申請送出」「第 1 關・部門主管」 */
  title: string
  /** 簽核人或操作者 */
  personId: number
  /** 例如「已核准」「待簽核」「未開始（尚未通知）」；送出類節點為空字串 */
  statusText: string
  at?: string
  comment?: string
}

/** stageName 為紀錄當時的關卡名稱；沒有時（尚未發生的關卡、舊資料）用目前的關卡清單 */
function stageTitle(request: ApprovalRequest, stageIndex: number, stageName?: string): string {
  const name = stageName ?? request.stages[stageIndex]?.name ?? '已移除的關卡'
  return `第 ${stageIndex + 1} 關・${name}`
}

function entryStageTitle(request: ApprovalRequest, entry: HistoryEntry): string {
  return stageTitle(request, entry.stageIndex ?? 0, entry.stageName)
}

function fromEntry(request: ApprovalRequest, entry: HistoryEntry): TimelineItem {
  const base = { key: entry.id, personId: entry.actorId, at: entry.at, comment: entry.comment }
  switch (entry.action) {
    case 'submit':
      return { ...base, state: 'done', title: '申請送出', statusText: '' }
    case 'resubmit':
      return { ...base, state: 'done', title: '修改後重送', statusText: '' }
    case 'withdraw':
      return { ...base, state: 'withdrawn', title: '申請撤銷', statusText: '已撤銷' }
    case 'approve':
      return { ...base, state: 'done', title: entryStageTitle(request, entry), statusText: '已核准' }
    case 'return':
      return { ...base, state: 'returned', title: entryStageTitle(request, entry), statusText: '已退回' }
    case 'reject':
      return { ...base, state: 'rejected', title: entryStageTitle(request, entry), statusText: '已駁回' }
  }
}

/**
 * 簽核歷程：先列出已發生的紀錄，簽核中時再接上目前關卡（待簽核）與之後的關卡（未開始）。
 * 舊紀錄顯示寫入當時的關卡名稱，重送時修改了關卡也不會改變；尚未發生的關卡以目前的關卡清單顯示。
 */
export function buildTimeline(request: ApprovalRequest): TimelineItem[] {
  const items = request.history.map((entry) => fromEntry(request, entry))
  if (request.status !== 'in_review' || request.currentStageIndex === null) return items

  request.stages.forEach((stage, index) => {
    if (index < request.currentStageIndex!) return
    const isCurrent = index === request.currentStageIndex
    items.push({
      key: `pending-${stage.id}`,
      state: isCurrent ? 'current' : 'upcoming',
      title: stageTitle(request, index),
      personId: stage.approverId,
      statusText: isCurrent ? '待簽核' : '未開始（尚未通知）',
    })
  })
  return items
}
