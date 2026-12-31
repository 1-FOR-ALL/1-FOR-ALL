import { availability } from '../domain/availability'
import { buildDocx, DOCX_MIME } from '../domain/docx'
import { fullName } from '../domain/format'
import type { FileItem } from '../domain/types'
import { downloadUrl } from './apiCalls'
import { loadBlob, type BlobResult } from './blobStore'
import { loadDocContent } from './docContent'

/** 後端模式取不到下載網址時（網路、檔案已刪除、伺服器錯誤） */
export const DOWNLOAD_FAILED = '無法下載檔案，請稍後再試'

/** 讓瀏覽器開啟後端給的短效網址；網址回應帶 Content-Disposition: attachment，瀏覽器會存檔 */
function openUrl(url: string) {
  const link = document.createElement('a')
  link.href = url
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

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
    if (item.kind !== 'doc' || (!item.doc && !item.remote)) return { ok: false, error: '只有文件可以下載為 Word' }
    let doc = item.doc
    if (!doc) {
      try {
        doc = await loadDocContent(item)
      } catch {
        return { ok: false, error: DOWNLOAD_FAILED }
      }
    }
    const bytes = buildDocx(doc)
    const name = `${item.name}.docx`
    saveAs(new Blob([bytes as BlobPart], { type: DOCX_MIME }), name)
    return { ok: true, name, size: bytes.length }
  }
  const blocked = availability(item, 'download')
  if (blocked) return { ok: false, error: blocked }
  if (item.remote) {
    // 網址 5 分鐘內有效：每次下載重新取得，不保存
    try {
      openUrl(await downloadUrl(item.id, false))
    } catch {
      return { ok: false, error: DOWNLOAD_FAILED }
    }
    return { ok: true, name: fullName(item), size: item.size }
  }
  const loaded = await loadBlob(item.blobKey!)
  if (!loaded.ok) return { ok: false, error: '無法讀取檔案內容，請稍後再試。' }
  const name = fullName(item)
  saveAs(loaded.value, name)
  return { ok: true, name, size: loaded.value.size }
}
