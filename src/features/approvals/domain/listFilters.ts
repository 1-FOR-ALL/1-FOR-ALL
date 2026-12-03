import type { ApprovalRequest, FormType, RequestStatus } from './types'

export interface ListFilter {
  /** 比對申請編號、主旨、申請人姓名（不分大小寫，前後空白忽略） */
  query?: string
  formType?: FormType | 'all'
  status?: RequestStatus | 'all'
  applicantName: (request: ApprovalRequest) => string
}

/** 依送出時間（草稿用最後修改時間）由新到舊 */
function sortTime(request: ApprovalRequest): string {
  return request.submittedAt ?? request.updatedAt
}

/** 列表篩選：搜尋、表單類型、狀態同時作用，結果依時間由新到舊 */
export function filterRequests(requests: readonly ApprovalRequest[], filter: ListFilter): ApprovalRequest[] {
  const query = filter.query?.trim().toLowerCase() ?? ''
  return requests
    .filter((request) => !filter.formType || filter.formType === 'all' || request.formType === filter.formType)
    .filter((request) => !filter.status || filter.status === 'all' || request.status === filter.status)
    .filter((request) => {
      if (!query) return true
      return [request.number ?? '', request.subject, filter.applicantName(request)].some((text) =>
        text.toLowerCase().includes(query),
      )
    })
    .sort((a, b) => sortTime(b).localeCompare(sortTime(a)))
}
