import { useMemo } from 'react'
import type { BackendNotification, FeatureNotification, NotificationDisplay } from '../../../app/featureModules'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { isApiEnabled } from '../../../lib/api/client'
import { mockUsers } from '../../../mocks/users'
import { fullName } from '../domain/format'
import type { FileItem } from '../domain/types'
import { useFileItems } from './hooks'

/**
 * 派發通知：目前使用者個人檔案區裡帶 dispatchNotice 的檔案，依同一次派發（batchId）合成一則。
 * id 為 batchId，同一次派發的通知 id 固定；對方刪掉這些檔案後通知跟著消失。
 */
export function dispatchNotifications(items: readonly FileItem[], userId: number): FeatureNotification[] {
  const batches = new Map<string, FileItem[]>()
  for (const item of items) {
    if (!item.dispatchNotice || item.area.type !== 'personal' || item.area.ownerId !== userId) continue
    const batch = batches.get(item.dispatchNotice.batchId) ?? []
    batch.push(item)
    batches.set(item.dispatchNotice.batchId, batch)
  }
  return [...batches.entries()].map(([batchId, files]) => {
    const { senderId, at } = files[0].dispatchNotice!
    const sender = mockUsers.find((user) => user.id === senderId)?.name ?? '有人'
    return {
      id: batchId,
      title: `${sender} 派發了 ${files.length} 個檔案給你`,
      detail: DISPATCH_DETAIL,
      message: files.map(fullName).join('、'),
      time: at,
    }
  })
}

/** 派發通知在鈴鐺上的 detail（兩種模式相同） */
const DISPATCH_DETAIL = '檔案管理｜個人檔案區'

/**
 * 後端模式的派發通知（type file_dispatched）在鈴鐺上的文字，格式同示範模式。
 * 後端只給第一個檔案的檔名（title）與檔案數（data.count），多個檔案時顯示「<檔名> 等 N 個檔案」；
 * data.count 不是正整數時當成 1，沒有派發者時顯示「有人」。
 */
export function formatDispatchNotification(notice: BackendNotification): NotificationDisplay {
  const raw = notice.data.count
  const count = typeof raw === 'number' && Number.isInteger(raw) && raw > 0 ? raw : 1
  return {
    title: `${notice.actor?.name ?? '有人'} 派發了 ${count} 個檔案給你`,
    detail: DISPATCH_DETAIL,
    message: count === 1 ? notice.title : `${notice.title} 等 ${count} 個檔案`,
  }
}

function useDemoNotifications(): readonly FeatureNotification[] {
  const { currentUser } = useCurrentUser()
  const items = useFileItems()
  return useMemo(() => dispatchNotifications(items, currentUser.id), [items, currentUser.id])
}

const NONE: readonly FeatureNotification[] = []
const useNoNotifications = () => NONE

/**
 * featureModule.useNotifications：目前使用者收到的派發通知。
 * 後端模式回傳空清單，也不讀取檔案區（鈴鐺在每一頁都會用到）：派發通知由共用鈴鐺讀取後端通知，
 * 文字由 formatDispatchNotification（featureModule.notificationTypes.file_dispatched）產生。
 * 是否為後端模式在整個執行期間固定，呼叫的 hook 不會在兩次渲染之間改變。
 */
export function useFilesNotifications(): readonly FeatureNotification[] {
  const use = isApiEnabled() ? useNoNotifications : useDemoNotifications
  return use()
}
