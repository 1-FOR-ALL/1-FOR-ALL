import type { MenuAction } from './menu'
import type { FileItem } from './types'

export const DEMO_NO_CONTENT = '示範資料，無實際檔案'
export const CANNOT_PRINT = '此格式無法列印，請下載後列印'
/** 後端沒有複製 API（F2E05_projectData#9） */
export const BACKEND_UNSUPPORTED = '後端尚未支援'
/** 後端的 PDF 存在 Backblaze B2，不允許跨網域讀取，無法讀成 Blob 列印（files-api design 的 Open Questions） */
export const REMOTE_PDF_PRINT = '無法直接列印，請下載後列印'

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg']

/** 預覽方式：DOCS 文字、圖片、PDF、無法預覽的格式、示範資料示意頁 */
export type ContentKind = 'doc' | 'image' | 'pdf' | 'other' | 'demo'

export function contentKind(item: FileItem): ContentKind {
  // 後端的文件內文在需要時才讀（store/docContent.ts），後端的檔案內容向後端取得網址
  if (item.kind === 'doc' && (item.doc || item.remote)) return 'doc'
  if (!item.blobKey && !item.remote) return 'demo'
  const ext = item.ext.toLowerCase()
  if (IMAGE_EXTS.includes(ext) || item.mimeType?.startsWith('image/')) return 'image'
  if (ext === '.pdf' || item.mimeType === 'application/pdf') return 'pdf'
  return 'other'
}

/**
 * 與權限無關的停用原因（DOCS 下載與預覽、Browser print）：
 * 示範資料沒有內容不能下載與列印；只有 DOCS、圖片、PDF 可以列印；後端的項目不能複製（後端沒有複製 API）。
 */
export function availability(item: FileItem, action: MenuAction): string | null {
  const kind = contentKind(item)
  switch (action) {
    case 'copy':
      return item.remote ? BACKEND_UNSUPPORTED : null
    case 'download':
      return kind === 'demo' ? DEMO_NO_CONTENT : null
    case 'print':
    case 'downloadPdf':
      if (kind === 'demo') return DEMO_NO_CONTENT
      if (kind === 'pdf' && item.remote && action === 'print') return REMOTE_PDF_PRINT
      return kind === 'other' ? CANNOT_PRINT : null
    default:
      return null
  }
}
