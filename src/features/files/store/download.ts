import { availability } from '../domain/availability'
import { buildDocx, DOCX_MIME } from '../domain/docx'
import { fullName } from '../domain/format'
import type { FileItem } from '../domain/types'
import { loadBlob, type BlobResult } from './blobStore'

/** 讀取上傳檔案的內容（預覽用）；之後改用後端時換成下載檔案內容的 API */
export function loadFileContent(blobKey: string): Promise<BlobResult<Blob>> {
  return loadBlob(blobKey)
}

export type DownloadFormat = 'original' | 'word'

export type DownloadResult = { ok: true; name: string; size: number } | { ok: false; error: string }

/** 讓瀏覽器以指定檔名下載 */
export function saveAs(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * 下載（Download）：一般檔案下載儲存的原內容；DOCS 的 Word 在瀏覽器內產生 .docx。
 * DOCS 的 PDF 不經過這裡，改用列印（printItem）。
 */
export async function downloadItem(item: FileItem, format: DownloadFormat): Promise<DownloadResult> {
  if (format === 'word') {
    if (item.kind !== 'doc' || !item.doc) return { ok: false, error: '只有文件可以下載為 Word' }
    const bytes = buildDocx(item.doc)
    const name = `${item.name}.docx`
    saveAs(new Blob([bytes as BlobPart], { type: DOCX_MIME }), name)
    return { ok: true, name, size: bytes.length }
  }
  const blocked = availability(item, 'download')
  if (blocked) return { ok: false, error: blocked }
  const loaded = await loadBlob(item.blobKey!)
  if (!loaded.ok) return { ok: false, error: '無法讀取檔案內容，請稍後再試。' }
  const name = fullName(item)
  saveAs(loaded.value, name)
  return { ok: true, name, size: loaded.value.size }
}
