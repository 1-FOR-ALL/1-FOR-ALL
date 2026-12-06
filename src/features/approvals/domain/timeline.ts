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

function stageTitle(request: ApprovalRequest, stageIndex: number): string {
  const stage = request.stages[stageIndex]
  return `第 ${stageIndex + 1} 關・${stage?.name ?? '已移除的關卡'}`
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
      return { ...base, state: 'done', title: stageTitle(request, entry.stageIndex ?? 0), statusText: '已核准' }
    case 'return':
      return { ...base, state: 'returned', title: stageTitle(request, entry.stageIndex ?? 0), statusText: '已退回' }
    case 'reject':
      return { ...base, state: 'rejected', title: stageTitle(request, entry.stageIndex ?? 0), statusText: '已駁回' }
  }
}

/**
 * 簽核歷程：先列出已發生的紀錄，簽核中時再接上目前關卡（待簽核）與之後的關卡（未開始）。
 * 舊紀錄的關卡名稱以目前的關卡清單顯示；重送時若修改了關卡，舊紀錄會顯示新名稱。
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
