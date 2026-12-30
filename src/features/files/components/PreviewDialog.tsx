import { ChevronLeft, ChevronRight, FileQuestion } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import { TabDialog as Dialog } from './TabDialog'
import { availability, contentKind } from '../domain/availability'
import { docPages } from '../domain/docs'
import { formatDate, formatSize, fullName } from '../domain/format'
import type { FileItem } from '../domain/types'
import { userName } from '../domain/users'
import { downloadUrl } from '../store/apiCalls'
import { useDocContent } from '../store/docContent'
import { loadFileContent } from '../store/download'

/**
 * 讀取上傳的圖片或 PDF，回傳物件網址；關閉時釋放。
 * 後端模式每次打開預覽都向後端取得 inline=true 的短效網址，直接顯示，不保存。
 */
function useObjectUrl(item: FileItem, enabled: boolean): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false })
  useEffect(() => {
    if (!enabled || !item.remote) return
    let cancelled = false
    downloadUrl(item.id, true).then(
      (url) => !cancelled && setState({ url, failed: false }),
      () => !cancelled && setState({ url: null, failed: true }),
    )
    return () => {
      cancelled = true
    }
  }, [enabled, item.remote, item.id])
  useEffect(() => {
    if (!enabled || !item.blobKey) return
    let url: string | null = null
    let cancelled = false
    void loadFileContent(item.blobKey).then((loaded) => {
      if (cancelled) return
      if (!loaded.ok) return setState({ url: null, failed: true })
      url = URL.createObjectURL(loaded.value)
      setState({ url, failed: false })
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [enabled, item.blobKey])
  return state
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-[13px] text-ink-2">{label}</span>
      <span className="font-mono text-[13px] font-medium text-ink">{children}</span>
    </span>
  )
}

/** 示意頁的灰色文字線（示範資料、無內容時） */
function PlaceholderLines() {
  return (
    <div className="mt-6 flex flex-col gap-2" aria-hidden="true">
      {['w-full', 'w-full', 'w-3/4', '', 'w-full', 'w-full', 'w-full', 'w-1/2', '', 'w-full', 'w-full', 'w-5/6'].map((width, index) =>
        width ? <span key={index} className={`h-1.5 rounded bg-line ${width}`} /> : <span key={index} className="h-3" />,
      )}
    </div>
  )
}

/** 列印與下載按鈕；不能使用時停用並以 title 說明原因 */
export function PreviewActions({ item, onPrint, onDownload }: { item: FileItem; onPrint: () => void; onDownload: () => void }) {
  const printBlocked = availability(item, 'print')
  const downloadBlocked = contentKind(item) === 'doc' ? null : availability(item, 'download')
  return (
    <>
      <span title={printBlocked ?? undefined}>
        <Button variant="secondary" disabled={printBlocked !== null} onClick={onPrint}>
          列印
        </Button>
      </span>
      <span title={downloadBlocked ?? undefined}>
        <Button disabled={downloadBlocked !== null} onClick={onDownload}>
          下載
        </Button>
      </span>
    </>
  )
}

/**
 * 預覽內容：檔案資訊、預覽區（DOCS 每頁 20 行）與分頁。對話框與另開分頁的預覽頁共用。
 * 圖片與 PDF 顯示儲存的內容；其他格式提示下載；示範資料顯示示意頁。
 */
export function PreviewContent({ item }: { item: FileItem }) {
  if (item.kind === 'doc' && !item.doc && item.remote) return <RemoteDocPreview item={item} />
  return <PreviewBody item={item} />
}

/** 後端的文件：先讀內文（GET /api/files/:id）再顯示 */
function RemoteDocPreview({ item }: { item: FileItem }) {
  const content = useDocContent(item)
  if (content.status === 'ready') return <PreviewBody item={{ ...item, doc: content.doc }} />
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-[15px] text-ink-2">
      {content.status === 'loading' ? (
        <p>載入中…</p>
      ) : (
        <>
          <p>無法載入預覽</p>
          <Button variant="secondary" onClick={content.reload}>
            重新載入
          </Button>
        </>
      )}
    </div>
  )
}

function PreviewBody({ item }: { item: FileItem }) {
  const kind = contentKind(item)
  const { url, failed } = useObjectUrl(item, kind === 'image' || kind === 'pdf')
  const pages = kind === 'doc' ? docPages(item.doc!) : [[]]
  const [page, setPage] = useState(1)

  let sheet: ReactNode
  if (kind === 'doc') {
    sheet = (
      // 高度至少一張紙（400px），內容較多時（第 1 頁含標題、日期與 20 行，或長行換行）往下延伸，不裁掉文字；
      // 外層是 flex 直欄，要 shrink-0 才不會被壓回 400px
      <article className="flex min-h-100 w-75 shrink-0 flex-col border border-line bg-white px-8 py-7 text-ink">
        {page === 1 && (
          <>
            <h3 className="text-[20px] leading-7 font-black">{item.doc!.title}</h3>
            <p className="mb-4 text-[13px] leading-5 text-ink-2">{formatDate(item.doc!.date)}</p>
          </>
        )}
        <div className="text-[11px] leading-[17px] break-words whitespace-pre-wrap">{pages[page - 1].join('\n')}</div>
      </article>
    )
  } else if (kind === 'image' || kind === 'pdf') {
    sheet = failed ? (
      <p className="text-[15px] text-ink-2">{item.remote ? '無法載入預覽' : '無法讀取檔案內容，請稍後再試。'}</p>
    ) : !url ? (
      <p className="text-[15px] text-ink-2">載入中…</p>
    ) : kind === 'image' ? (
      <img src={url} alt={fullName(item)} className="max-h-100 max-w-full border border-line bg-white object-contain" />
    ) : (
      <iframe src={url} title={fullName(item)} className="h-100 w-full border border-line bg-white" />
    )
  } else if (kind === 'other') {
    sheet = (
      <div className="flex flex-col items-center gap-2 text-ink-2">
        <FileQuestion className="size-8" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-[15px]">此格式無法預覽，請下載後開啟</p>
      </div>
    )
  } else {
    sheet = (
      <article className="flex h-100 w-75 flex-col border border-line bg-white px-8 py-7 text-ink">
        <h3 className="text-[18px] leading-7 font-black break-all">{item.name}</h3>
        <p className="text-[13px] leading-5 text-ink-2">{formatDate(item.date)}</p>
        <PlaceholderLines />
        <p className="mt-auto text-[12px] text-ink-3">示範資料，無實際檔案</p>
      </article>
    )
  }

  return (
    <>
      <div className="flex flex-wrap gap-6">
        <Info label="版本">{item.version || '—'}</Info>
        <Info label="上傳日期">{formatDate(item.date)}</Info>
        <Info label="上傳者">{userName(item.uploaderId)}</Info>
        <Info label="大小">{formatSize(item.size)}</Info>
      </div>
      <div className="flex min-h-130 flex-col items-center justify-center gap-6 rounded-lg bg-paper-soft p-8">
        {sheet}
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="上一頁"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="flex size-8 items-center justify-center rounded border border-line bg-white disabled:text-ink-3"
          >
            <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <span className="text-[13px] text-ink">
            第 <span className="font-mono font-medium">{page}</span> / <span className="font-mono font-medium">{pages.length}</span> 頁
          </span>
          <button
            type="button"
            aria-label="下一頁"
            disabled={page >= pages.length}
            onClick={() => setPage(page + 1)}
            className="flex size-8 items-center justify-center rounded border border-line bg-white disabled:text-ink-3"
          >
            <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  )
}

/** 預覽對話框（設計稿 5-2）：寬 960；選單的「預覽」使用 */
export function PreviewDialog({
  item,
  onClose,
  onPrint,
  onDownload,
}: {
  item: FileItem
  onClose: () => void
  onPrint: () => void
  onDownload: () => void
}) {
  return (
    <Dialog
      title={fullName(item)}
      width={960}
      onClose={onClose}
      showClose
      actions={<PreviewActions item={item} onPrint={onPrint} onDownload={onDownload} />}
    >
      <PreviewContent item={item} />
    </Dialog>
  )
}
