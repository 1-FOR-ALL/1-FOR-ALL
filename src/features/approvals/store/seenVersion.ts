import type { ApprovalRequest } from '../domain/types'
import { requestVersion } from './approvalStore'

/** 頁面記下的申請版本；記著申請 id，換成另一筆申請時重新記錄 */
export interface SeenVersion {
  id: string
  version: string
}

/**
 * 這次渲染要使用的已見版本。
 * - 申請第一次出現時記下當時的版本（包括開頁時還沒載入、之後才從 IndexedDB 載入的情況）。
 * - 已記下同一筆申請的版本時沿用，不跟著其他分頁的更新改變。
 * - 申請還沒出現時維持原值。
 */
export function nextSeenVersion(seen: SeenVersion | null, request: ApprovalRequest | undefined): SeenVersion | null {
  if (!request) return seen
  if (seen?.id === request.id) return seen
  return { id: request.id, version: requestVersion(request) }
}
