import type { ApprovalRequest } from '../domain/types'
import { approvalSubpageTitles, requestIdFromPath } from '../routes'
import { normalizePath } from './openTabs'

const NOT_FOUND = '找不到頁面'

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

/**
 * 子頁面頁籤的標題：申請詳情、修改、簽核詳情以申請編號為標題（草稿顯示「草稿」，
 * 找不到申請顯示「找不到此申請」）；其他子頁面依路徑前綴（取最長者），都不符合時為「找不到頁面」。
 */
export function getTabTitle(pathname: string, findRequest: (id: string) => ApprovalRequest | undefined): string {
  const path = normalizePath(pathname)
  const id = requestIdFromPath(path)
  if (id !== null) {
    const request = findRequest(id)
    if (!request) return '找不到此申請'
    return request.number ?? '草稿'
  }
  const subpage = approvalSubpageTitles
    .filter(({ prefix }) => matchesPrefix(path, prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length)[0]
  return subpage ? subpage.title : NOT_FOUND
}
