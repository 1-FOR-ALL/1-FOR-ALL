import type { MenuAction } from './menu'
import type { FileItem } from './types'

export const DEMO_NO_CONTENT = '示範資料，無實際檔案'
export const CANNOT_PRINT = '此格式無法列印，請下載後列印'

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg']

/** 預覽方式：DOCS 文字、圖片、PDF、無法預覽的格式、示範資料示意頁 */
export type ContentKind = 'doc' | 'image' | 'pdf' | 'other' | 'demo'

export function contentKind(item: FileItem): ContentKind {
  if (item.kind === 'doc' && item.doc) return 'doc'
  if (!item.blobKey) return 'demo'
  const ext = item.ext.toLowerCase()
  if (IMAGE_EXTS.includes(ext) || item.mimeType?.startsWith('image/')) return 'image'
  if (ext === '.pdf' || item.mimeType === 'application/pdf') return 'pdf'
  return 'other'
}

/**
 * 與權限無關的停用原因（DOCS 下載與預覽、Browser print）：
 * 示範資料沒有內容不能下載與列印；只有 DOCS、圖片、PDF 可以列印。
 */
export function availability(item: FileItem, action: MenuAction): string | null {
  const kind = contentKind(item)
  switch (action) {
    case 'download':
      return kind === 'demo' ? DEMO_NO_CONTENT : null
    case 'print':
    case 'downloadPdf':
      if (kind === 'demo') return DEMO_NO_CONTENT
      return kind === 'other' ? CANNOT_PRINT : null
    default:
      return null
  }
}
