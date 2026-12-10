import { useMemo } from 'react'
import type { FeatureNotification } from '../../../app/featureModules'
import { useCurrentUser } from '../../../auth/currentUserContext'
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
      detail: '檔案管理｜個人檔案區',
      message: files.map(fullName).join('、'),
      time: at,
    }
  })
}

/** featureModule.useNotifications：目前使用者收到的派發通知 */
export function useFilesNotifications(): readonly FeatureNotification[] {
  const { currentUser } = useCurrentUser()
  const items = useFileItems()
  return useMemo(() => dispatchNotifications(items, currentUser.id), [items, currentUser.id])
}
