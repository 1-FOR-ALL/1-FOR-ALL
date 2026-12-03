import type { ApprovalRequest } from './types'

/** 操作完成後結果對話框的內容 */
export interface Outcome {
  title: string
  lines: string[]
  note: string
  /** 有值時以警告樣式顯示，例如存檔失敗 */
  warning?: string
}

export type Decision = 'return' | 'reject'

type NameOf = (userId: number) => string

/** 核准後：還有下一關時顯示下一關與簽核人；最後一關時顯示已核准並通知申請人 */
export function approveOutcome(request: ApprovalRequest, nameOf: NameOf): Outcome {
  if (request.status === 'approved') {
    return {
      title: '已核准',
      lines: [`申請編號：${request.number}`, '申請狀態：已核准'],
      note: `系統已通知申請人（${nameOf(request.applicantId)}）。`,
    }
  }
  const index = request.currentStageIndex ?? 0
  const stage = request.stages[index]
  return {
    title: '已核准',
    lines: [
      `申請編號：${request.number}`,
      `已送至下一關：第 ${index + 1} 關・${stage.name}（${nameOf(stage.approverId)}）`,
      '申請狀態：簽核中',
    ],
    note: `系統已通知第 ${index + 1} 關簽核人（${nameOf(stage.approverId)}）。`,
  }
}

const decisionDone: Record<Decision, string> = { return: '已退回', reject: '已駁回' }

/** 退回／駁回後的結果對話框 */
export function decisionOutcome(
  request: ApprovalRequest,
  decision: Decision,
  notifyApplicant: boolean,
  nameOf: NameOf,
): Outcome {
  const done = decisionDone[decision]
  return {
    title: done,
    lines: [`申請編號：${request.number}`, `申請狀態：${done}`],
    note: notifyApplicant ? `系統已通知申請人（${nameOf(request.applicantId)}）。` : '未通知申請人。',
  }
}

/** 送出／重送後確認對話框的內容 */
export function submitConfirmation(request: ApprovalRequest, resubmitted: boolean, nameOf: NameOf): Outcome {
  const first = request.stages[0]
  return {
    title: resubmitted ? '申請已重新送出' : '申請已送出',
    lines: [`申請編號：${request.number}`, `目前關卡：第 1 關・${first.name}（${nameOf(first.approverId)}）`],
    note: '輪到下一關時，系統才會通知該關簽核人。',
  }
}

/** 退回／駁回確認對話框的文字 */
export interface DecisionDialog {
  title: string
  description: string
  reasonLabel: string
  confirm: string
  /** 駁回為紅色確認按鈕 */
  danger: boolean
  /** 原因欄預先帶入頁面上已填的簽核意見 */
  initialReason: string
  notifyLabel: string
}

const decisionDialogCopy: Record<Decision, Pick<DecisionDialog, 'title' | 'description' | 'reasonLabel' | 'confirm'>> = {
  return: {
    title: '退回申請',
    description: '退回後將通知申請人修改並重新送出',
    reasonLabel: '退回原因',
    confirm: '確認退回',
  },
  reject: {
    title: '駁回申請',
    description: '駁回後申請將結案，申請人無法再修改重送。',
    reasonLabel: '駁回原因',
    confirm: '確認駁回',
  },
}

export function decisionDialog(decision: Decision, comment: string, applicantName: string): DecisionDialog {
  return {
    ...decisionDialogCopy[decision],
    danger: decision === 'reject',
    initialReason: comment,
    notifyLabel: `以 Email 及系統通知申請人（${applicantName}）`,
  }
}

