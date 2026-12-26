import { FileText, Folder } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatDate, formatSize, fullName } from '../domain/format'
import type { FileItem } from '../domain/types'
import { userName } from '../domain/users'

interface Column {
  header: string
  /** 設計稿欄寬（px）；省略＝檔名欄，占用剩下的寬度 */
  width?: number
  /** 內容區變窄時最多縮到的寬度（px） */
  min: number
  render: (item: FileItem) => ReactNode
}

const mono = 'font-mono text-[13px] leading-5 font-medium'

/**
 * 檔案表格（設計稿 1、1-b、6）：表頭 paper-soft 高 40、列高 48、1px line；
 * 資料夾的分類顯示「資料夾」，版本與大小顯示「—」。
 */
export function FileTable({
  rows,
  showUploader = false,
  dispatchMode = false,
  selected,
  onToggle,
  onToggleAll,
  onOpenFolder,
  menu,
}: {
  rows: readonly FileItem[]
  /** 部門檔案區多一欄「上傳者」 */
  showUploader?: boolean
  /** 派發模式：前面有勾選欄、沒有大小欄、日期標題為「上傳日期」 */
  dispatchMode?: boolean
  selected?: ReadonlySet<string>
  onToggle?: (item: FileItem) => void
  onToggleAll?: () => void
  /** 點資料夾名稱（進入資料夾）；檔名是一般文字，檔案操作都在「⋯」選單 */
  onOpenFolder: (folder: FileItem) => void
  /** 操作欄（⋯ 選單） */
  menu?: (item: FileItem) => ReactNode
}) {
  const columns: Column[] = [
    {
      header: '檔名',
      min: 144,
      render: (item) => {
        if (item.kind !== 'folder') {
          return (
            <span className="flex min-w-0 items-center gap-2 text-[15px] leading-6 font-bold text-ink">
              <FileText className="size-4 shrink-0 text-ink-2" strokeWidth={1.5} aria-hidden="true" />
              <span className="truncate">{fullName(item)}</span>
            </span>
          )
        }
        return (
          <button
            type="button"
            onClick={() => onOpenFolder(item)}
            className="flex min-w-0 items-center gap-2 text-left text-[15px] leading-6 font-bold text-ink hover:underline"
          >
            <Folder className="size-4 shrink-0 text-ink-2" strokeWidth={1.5} aria-hidden="true" />
            <span className="truncate">{fullName(item)}</span>
          </button>
        )
      },
    },
    { header: '分類', width: 144, min: 96, render: (item) => (item.kind === 'folder' ? '資料夾' : item.category) },
    { header: '版本', width: 104, min: 56, render: (item) => <span className={mono}>{item.version || '—'}</span> },
  ]
  if (showUploader) columns.push({ header: '上傳者', width: 112, min: 72, render: (item) => userName(item.uploaderId) })
  columns.push({
    header: dispatchMode ? '上傳日期' : '日期',
    width: 144,
    min: 104,
    render: (item) => <span className={mono}>{formatDate(item.date)}</span>,
  })
  if (!dispatchMode) {
    columns.push({
      header: '大小',
      width: 104,
      min: 72,
      render: (item) => <span className={mono}>{item.kind === 'folder' ? '—' : formatSize(item.size)}</span>,
    })
  }
  columns.push({ header: dispatchMode ? '' : '操作', width: 56, min: 56, render: (item) => menu?.(item) })

  const selectable = dispatchMode && selected && onToggle
  const selectableRows = rows.filter((item) => item.kind !== 'folder')
  const allSelected = selectableRows.length > 0 && selectableRows.every((item) => selected?.has(item.id))
  // 寬度足夠時各欄維持設計稿欄寬、檔名欄占剩下的寬度；內容區變窄時各欄縮到 min，
  // 比所有欄的 min 合計還窄時，只在表格容器內水平捲動，不讓整頁變寬
  const tracks = columns.map((column) =>
    column.width === undefined ? `minmax(${column.min}px,1fr)` : `minmax(${column.min}px,${column.width}px)`,
  )
  const template = `${selectable ? '48px ' : ''}${tracks.join(' ')}`
  const trackCount = columns.length + (selectable ? 1 : 0)
  const minWidth = columns.reduce((sum, column) => sum + column.min, selectable ? 48 : 0) + (trackCount - 1) * 16 + 32

  return (
    <div className="overflow-x-auto">
      <div role="table" className="flex flex-col" style={{ minWidth }}>
        <div role="row" className="grid h-10 items-center gap-4 bg-paper-soft px-4" style={{ gridTemplateColumns: template }}>
          {selectable && (
            <span role="columnheader">
              <input type="checkbox" aria-label="全選" checked={allSelected} onChange={onToggleAll} className="size-4 accent-ink" />
            </span>
          )}
          {columns.map((column) => (
            <span key={column.header || 'menu'} role="columnheader" className="text-[12px] leading-4 font-bold text-ink-2 last:text-center">
              {column.header}
            </span>
          ))}
        </div>
        {rows.map((item) => {
          const isSelected = selected?.has(item.id) ?? false
          return (
            <div
              key={item.id}
              role="row"
              className={`grid min-h-12 items-center gap-4 border-b border-line px-4 text-[15px] leading-6 text-ink ${isSelected ? 'bg-paper-soft' : ''}`}
              style={{ gridTemplateColumns: template }}
            >
              {selectable && (
                <span role="cell">
                  {item.kind !== 'folder' && (
                    <input
                      type="checkbox"
                      aria-label={`選取 ${fullName(item)}`}
                      checked={isSelected}
                      onChange={() => onToggle(item)}
                      className="size-4 accent-ink"
                    />
                  )}
                </span>
              )}
              {columns.map((column) => (
                <span key={column.header || 'menu'} role="cell" className="min-w-0 truncate last:flex last:justify-center">
                  {column.render(item)}
                </span>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
