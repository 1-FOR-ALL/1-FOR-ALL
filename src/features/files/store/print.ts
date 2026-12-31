import { availability, contentKind } from '../domain/availability'
import { formatDate } from '../domain/format'
import type { DocContent, FileItem } from '../domain/types'
import { downloadUrl } from './apiCalls'
import { loadBlob } from './blobStore'
import { loadDocContent } from './docContent'
import { DOWNLOAD_FAILED } from './download'

/*
 * 列印（Browser print）：把要印的內容放進只在列印時顯示的容器，再呼叫瀏覽器內建的 window.print()，
 * 印表機、份數、頁面範圍、彩色與方向都在瀏覽器的列印視窗選擇。列印樣式由這個模組自己加上，
 * 不修改共用的 src/index.css；afterprint 之後移除容器與樣式。
 */

export const PRINT_ROOT_ID = 'files-print-root'
const STYLE_ID = 'files-print-style'

const PRINT_CSS = `
@media screen { #${PRINT_ROOT_ID} { display: none; } }
@media print {
  body > *:not(#${PRINT_ROOT_ID}) { display: none !important; }
  #${PRINT_ROOT_ID} { display: block; color: #000; font-family: inherit; }
  #${PRINT_ROOT_ID} h1 { font-size: 20pt; font-weight: 700; margin: 0 0 4pt; }
  #${PRINT_ROOT_ID} .print-date { font-size: 11pt; color: #444; margin: 0 0 16pt; }
  #${PRINT_ROOT_ID} .print-body { font-size: 12pt; line-height: 1.6; white-space: pre-wrap; }
  #${PRINT_ROOT_ID} img { max-width: 100%; max-height: 100vh; }
}`

export type PrintResult = { ok: true } | { ok: false; error: string }

function mountContainer(): { root: HTMLElement; cleanup: () => void } {
  document.getElementById(PRINT_ROOT_ID)?.remove()
  let style = document.getElementById(STYLE_ID)
  if (!style) {
    style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = PRINT_CSS
    document.head.appendChild(style)
  }
  const root = document.createElement('div')
  root.id = PRINT_ROOT_ID
  document.body.appendChild(root)
  return {
    root,
    cleanup: () => {
      root.remove()
      document.getElementById(STYLE_ID)?.remove()
    },
  }
}

/** 印出容器內容；afterprint 後清除 */
function printContainer(cleanup: () => void, extraCleanup?: () => void) {
  const done = () => {
    window.removeEventListener('afterprint', done)
    cleanup()
    extraCleanup?.()
  }
  window.addEventListener('afterprint', done)
  window.print()
}

/** DOCS：標題、日期與完整內文（所有頁） */
export function printDocument(doc: DocContent) {
  const { root, cleanup } = mountContainer()
  const title = document.createElement('h1')
  title.textContent = doc.title
  const date = document.createElement('p')
  date.className = 'print-date'
  date.textContent = formatDate(doc.date)
  const body = document.createElement('div')
  body.className = 'print-body'
  body.textContent = doc.body
  root.append(title, date, body)
  printContainer(cleanup)
}

function printImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    const { root, cleanup } = mountContainer()
    const image = document.createElement('img')
    image.alt = ''
    const start = () => {
      printContainer(cleanup, () => url.startsWith('blob:') && URL.revokeObjectURL(url))
      resolve()
    }
    image.onload = start
    image.onerror = start
    image.src = url
    root.appendChild(image)
  })
}

/** PDF：載入隱藏的 iframe，呼叫 iframe 自己的列印 */
function printPdf(url: string): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;'
    const remove = () => {
      frame.remove()
      URL.revokeObjectURL(url)
    }
    frame.onload = () => {
      const view = frame.contentWindow
      if (view) {
        view.addEventListener('afterprint', remove, { once: true })
        view.focus()
        view.print()
      }
      // 部分瀏覽器的 PDF 檢視器不送 afterprint：一分鐘後一律清除
      setTimeout(remove, 60_000)
      resolve()
    }
    frame.src = url
    document.body.appendChild(frame)
  })
}

/** 列印項目：不可列印的格式與示範資料回傳原因；讀不到內容回傳錯誤 */
export async function printItem(item: FileItem): Promise<PrintResult> {
  const blocked = availability(item, 'print')
  if (blocked) return { ok: false, error: blocked }
  const kind = contentKind(item)
  if (kind === 'doc') {
    try {
      printDocument(item.doc ?? (await loadDocContent(item)))
    } catch {
      return { ok: false, error: DOWNLOAD_FAILED }
    }
    return { ok: true }
  }
  if (item.remote) {
    // 只剩圖片（PDF 已由 availability 擋下）：<img> 顯示網址不受跨網域限制
    try {
      await printImage(await downloadUrl(item.id, true))
    } catch {
      return { ok: false, error: DOWNLOAD_FAILED }
    }
    return { ok: true }
  }
  const loaded = await loadBlob(item.blobKey!)
  if (!loaded.ok) return { ok: false, error: '無法讀取檔案內容，請稍後再試。' }
  const url = URL.createObjectURL(loaded.value)
  if (kind === 'image') await printImage(url)
  else await printPdf(url)
  return { ok: true }
}
