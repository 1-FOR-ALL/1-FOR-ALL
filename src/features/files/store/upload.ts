import { splitFileName } from '../domain/format'
import type { StorageLocation } from '../domain/locations'
import type { FileItem } from '../domain/types'
import type { UploadForm } from '../domain/upload'
import { addItems, newId } from './actions'
import { newBlobKey, releaseBlob, saveBlob } from './blobStore'
import { getFileStore } from './fileStore'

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
  /** localStorage 寫入失敗時的訊息（內容已寫入但資訊沒存起來，視同全部失敗） */
  saveError?: string
}

/**
 * 上傳（Upload result）：每個檔案先把內容寫進 IndexedDB，成功的再一次寫入檔案資訊。
 * 寫入失敗的檔案列在 failed，可只重試這些檔案。
 */
export async function uploadEntries(entries: readonly UploadEntry[], userId: number): Promise<UploadOutcome> {
  const results = await Promise.all(
    entries.map(async (entry) => {
      const blobKey = newBlobKey()
      const saved = await saveBlob(blobKey, entry.file)
      return { entry, blobKey, ok: saved.ok }
    }),
  )

  const succeeded: FileItem[] = results
    .filter((result) => result.ok)
    .map(({ entry, blobKey }) => ({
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
    }))
  const failed = results.filter((result) => !result.ok).map((result) => result.entry)

  if (succeeded.length === 0) return { succeeded, failed }
  const committed = addItems(succeeded)
  if (!committed.ok) {
    // 檔案資訊沒存起來：刪掉剛寫入的內容，全部視為失敗
    const remaining = getFileStore().getSnapshot()
    await Promise.all(succeeded.map((item) => releaseBlob(item.blobKey!, remaining)))
    return { succeeded: [], failed: [...entries], saveError: committed.error }
  }
  return { succeeded, failed }
}
