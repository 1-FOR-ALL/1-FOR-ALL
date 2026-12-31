import { splitFileName } from '../domain/format'
import type { StorageLocation } from '../domain/locations'
import type { FileItem } from '../domain/types'
import type { UploadForm } from '../domain/upload'
import { addItems, newId } from './actions'
import { newBlobKey, releaseBlob, saveBlob } from './blobStore'
import { getApiFileStore, getFileStore } from './fileStore'
import { remoteUpload } from './apiActions'

export interface UploadEntry {
  /** 已選檔案的識別（重新上傳時用來找出失敗的檔案） */
  id: string
  file: File
  form: UploadForm
  location: StorageLocation
}

export interface UploadOutcome {
  succeeded: FileItem[]
  failed: UploadEntry[]
  /** failed 中因存放位置已有同名檔案而沒寫入的檔案（需改名，重試也會失敗） */
  conflicts: UploadEntry[]
  /** localStorage 寫入失敗時的訊息（內容已寫入但資訊沒存起來，視同全部失敗） */
  saveError?: string
}

/**
 * 上傳（Upload result）：每個檔案先把內容寫進 IndexedDB，成功的再一次寫入檔案資訊。
 * 寫入資訊前會用當下資料再檢查同名，衝突的檔案列在 conflicts；寫入失敗的檔案列在 failed，可只重試這些檔案。
 */
export async function uploadEntries(entries: readonly UploadEntry[], userId: number): Promise<UploadOutcome> {
  const remote = getApiFileStore()
  if (remote) return remoteUpload(remote, entries)
  const results = await Promise.all(
    entries.map(async (entry) => {
      const blobKey = newBlobKey()
      const saved = await saveBlob(blobKey, entry.file)
      return { entry, blobKey, ok: saved.ok }
    }),
  )

  const saved = results
    .filter((result) => result.ok)
    .map(({ entry, blobKey }) => ({
      entry,
      item: {
        id: newId('file'),
        kind: 'file',
        area: entry.location.area,
        parentId: entry.location.parentId,
        name: entry.form.name.trim(),
        ext: splitFileName(entry.file.name).ext,
        category: entry.form.category,
        version: entry.form.version.trim(),
        date: entry.form.date,
        size: entry.file.size,
        uploaderId: userId,
        confidential: false,
        blobKey,
        mimeType: entry.file.type || undefined,
      } satisfies FileItem,
    }))
  const writeFailed = results.filter((result) => !result.ok).map((result) => result.entry)

  if (saved.length === 0) return { succeeded: [], failed: writeFailed, conflicts: [] }
  const committed = await addItems(saved.map(({ item }) => item))
  if (!committed.ok) {
    // 檔案資訊沒存起來：刪掉剛寫入的內容，全部視為失敗
    const remaining = getFileStore().getSnapshot()
    await Promise.all(saved.map(({ item }) => releaseBlob(item.blobKey, remaining)))
    return { succeeded: [], failed: [...entries], conflicts: [], saveError: committed.error }
  }

  // 同名衝突的檔案沒寫入清單：刪掉剛寫入的內容
  const conflictIds = new Set(committed.value.conflicts.map((item) => item.id))
  const conflictSaved = saved.filter(({ item }) => conflictIds.has(item.id))
  const remaining = getFileStore().getSnapshot()
  await Promise.all(conflictSaved.map(({ item }) => releaseBlob(item.blobKey, remaining)))

  const conflicts = conflictSaved.map(({ entry }) => entry)
  const failedIds = new Set([...writeFailed, ...conflicts].map((entry) => entry.id))
  return {
    succeeded: committed.value.added,
    // 維持使用者選擇的順序，卡片錯誤才能對應
    failed: entries.filter((entry) => failedIds.has(entry.id)),
    conflicts,
  }
}
