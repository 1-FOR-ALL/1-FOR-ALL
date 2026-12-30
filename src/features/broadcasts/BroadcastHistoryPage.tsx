import { Inbox, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Pagination } from '../../components/ui/Pagination'
import { StatusTag } from '../../components/ui/StatusTag'
import { useBroadcasts } from './broadcastsContext'
import { broadcastCreatorName, formatDateTime } from './format'
import { HISTORY_PAGE_SIZE, shortUrl } from './history'
import { LoadStatus } from './LoadStatus'
import { RepublishDialog } from './RepublishDialog'
import { endReasonLabels, type Broadcast } from './types'

/** 內容區變窄時廣播文字欄先從 340 縮到 170；再放不下就由表格外層橫向捲動，不撐寬整頁 */
const columns = 'grid grid-cols-[minmax(170px,340px)_80px_120px_136px_136px_72px_minmax(88px,1fr)] items-center gap-6 px-4'

/**
 * 歷史廣播（畫板 6）：管理員看全部、主管只看自己建立的；點任一列開啟重新發布（畫板 6-1）。
 * 可見範圍與搜尋由資料層處理（示範模式在瀏覽器篩選，後端模式交給後端），這裡只負責分頁。
 */
export function BroadcastHistoryPage() {
  const { historyBroadcasts, hasHistory, historyQuery, setHistoryQuery, historySearch, loadState, watch, reload } = useBroadcasts()
  const [page, setPage] = useState(1)
  const [republishing, setRepublishing] = useState<Broadcast | null>(null)

  // 被後端拒絕（403）時關掉重新發布視窗：之後權限恢復，原本那則廣播不一定還看得到，不能帶著它自己重開
  if (loadState.history === 'forbidden' && republishing) setRepublishing(null)

  // 在這一頁期間讀取歷史清單；離開時清空搜尋字，下次進來從全部開始
  useEffect(() => watch('history'), [watch])
  useEffect(() => () => setHistoryQuery(''), [setHistoryQuery])

  const filtered = historyBroadcasts
  const pageCount = Math.max(1, Math.ceil(filtered.length / HISTORY_PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const rows = filtered.slice((current - 1) * HISTORY_PAGE_SIZE, current * HISTORY_PAGE_SIZE)

  if (loadState.history !== 'ready') {
    return (
      <section className="flex flex-col px-8 py-8">
        <h1 className="sr-only">歷史廣播</h1>
        <LoadStatus state={loadState.history} onRetry={() => reload('history')} />
      </section>
    )
  }

  if (!hasHistory) {
    return (
      <section className="flex flex-col px-8 py-8">
        <h1 className="sr-only">歷史廣播</h1>
        <div className="mx-auto mt-16 flex w-full max-w-[560px] flex-col items-center gap-2 py-8 text-center">
          <span className="mb-1 flex size-14 items-center justify-center rounded-full bg-paper-soft">
            <Inbox className="size-6 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <p className="text-[16px] leading-6 font-bold text-ink">還沒有歷史廣播</p>
        </div>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-4 px-8 py-8">
      <h1 className="sr-only">歷史廣播</h1>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <p className="text-[13px] leading-5 text-ink-2">{historySearch === 'ready' && `共 ${filtered.length} 筆`}</p>
        <label className="ml-auto flex h-9 max-w-80 min-w-0 grow basis-52 items-center gap-2 rounded border border-line bg-white px-3 focus-within:border-ink">
          <Search className="size-4 shrink-0 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
          <input
            type="search"
            aria-label="搜尋廣播文字或建立者"
            placeholder="搜尋廣播文字或建立者"
            value={historyQuery}
            onChange={(event) => {
              setHistoryQuery(event.target.value)
              setPage(1)
            }}
            className="min-w-0 flex-1 bg-transparent text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3"
          />
        </label>
      </div>

      {historySearch !== 'ready' ? (
        // 清單還是上一個搜尋字的結果：不當成這個字的結果顯示，等結果回來或說明搜尋失敗
        <LoadStatus
          state={historySearch === 'error' ? 'error' : 'loading'}
          onRetry={() => reload('history')}
          loadingText="搜尋中…"
          errorText="搜尋失敗，請稍後再試"
        />
      ) : (
        <>
          {/* 表格放不下時只捲動這一層；tabIndex 讓鍵盤也能用方向鍵橫向捲動 */}
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="歷史廣播">
            <div role="table" aria-label="歷史廣播" className="flex min-w-min flex-col">
              <div role="row" className={`${columns} h-10 bg-paper-soft text-[12px] leading-4 font-bold text-ink-2`}>
                {['廣播文字', '按鈕文字', '跳轉連結', '開始時間', '結束時間', '建立者', '下線原因'].map((label) => (
                  <span key={label} role="columnheader">
                    {label}
                  </span>
                ))}
              </div>
              {rows.map((broadcast) => (
                <button
                  key={broadcast.id}
                  type="button"
                  role="row"
                  onClick={() => setRepublishing(broadcast)}
                  className={`${columns} h-12 border-b border-line bg-white text-left text-[15px] leading-6 text-ink hover:bg-teal-50`}
                >
                  <span role="cell" className="truncate font-bold text-teal-600">
                    {broadcast.message}
                  </span>
                  <span role="cell" className="truncate">
                    {broadcast.button_text ?? '—'}
                  </span>
                  <span role="cell" className="truncate" title={broadcast.link_url ?? undefined}>
                    {broadcast.link_url ? shortUrl(broadcast.link_url) : '—'}
                  </span>
                  <span role="cell" className="font-mono text-[13px] font-medium whitespace-nowrap">
                    {formatDateTime(broadcast.start_at)}
                  </span>
                  <span role="cell" className="font-mono text-[13px] font-medium whitespace-nowrap">
                    {formatDateTime(broadcast.ended_at ?? broadcast.end_at)}
                  </span>
                  <span role="cell" className="truncate">
                    {broadcastCreatorName(broadcast)}
                  </span>
                  <span role="cell">
                    <StatusTag type="暫停取消">{endReasonLabels[broadcast.end_reason ?? 'expired']}</StatusTag>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 放在捲動容器外，表格橫向捲動時提示仍在看得到的範圍內置中 */}
          {rows.length === 0 && <p className="py-8 text-center text-[13px] wrap-anywhere text-ink-2">找不到符合的廣播</p>}

          {/* 頁數多時按鈕換列並維持靠右，不會跑到側欄底下 */}
          <div className="flex min-w-0 justify-end [&>nav]:min-w-0 [&>nav]:flex-wrap [&>nav]:justify-end">
            <Pagination page={current} pageCount={pageCount} onChange={setPage} />
          </div>
        </>
      )}
      {republishing && <RepublishDialog original={republishing} onClose={() => setRepublishing(null)} />}
    </section>
  )
}
