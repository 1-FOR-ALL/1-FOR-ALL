/** 文件簽核的路由路徑與頂部列子頁籤標題，頁面與 tabs/tabTitles 都讀這份資料 */

export const APPROVALS_PATH = '/approvals'

export const approvalPaths = {
  home: APPROVALS_PATH,
  create: `${APPROVALS_PATH}/new`,
  pending: `${APPROVALS_PATH}/pending`,
  mine: `${APPROVALS_PATH}/mine`,
  review: (id: string) => `${APPROVALS_PATH}/review/${id}`,
  request: (id: string) => `${APPROVALS_PATH}/requests/${id}`,
  edit: (id: string) => `${APPROVALS_PATH}/requests/${id}/edit`,
}

/** 申請詳情、修改、簽核詳情路徑中的申請 id；其他路徑回傳 null */
export function requestIdFromPath(path: string): string | null {
  const match = path.match(/^\/approvals\/(?:review|requests)\/([^/]+)(?:\/edit)?\/?$/)
  return match ? decodeURIComponent(match[1]) : null
}

/** 子路徑前綴對應的頁籤標題；申請詳情、簽核詳情的頁籤改以申請編號為標題（見 tabs/tabTitles.ts 的 getTabTitle） */
export const approvalSubpageTitles: { prefix: string; title: string }[] = [
  { prefix: `${APPROVALS_PATH}/new`, title: '建立申請' },
  { prefix: `${APPROVALS_PATH}/pending`, title: '待簽核' },
  { prefix: `${APPROVALS_PATH}/review`, title: '待簽核' },
  { prefix: `${APPROVALS_PATH}/mine`, title: '我的申請' },
  { prefix: `${APPROVALS_PATH}/requests`, title: '我的申請' },
]
