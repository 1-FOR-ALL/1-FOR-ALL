import { SearchX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { Select } from '../../components/ui/Select'
import { StatusTag } from '../../components/ui/StatusTag'
import { useAnnouncements } from './announcementsContext'
import { announcementCreatorName, formatDateTime, scopeLabel } from './format'
import { ListOutdated, LoadFailed, Loading } from './LoadFailed'
import { regionLabel, regionOptions } from './logic'
import { RepublishDialog } from './RepublishDialog'
import { SearchBox } from './SearchBox'
import type { Announcement } from './types'

/**
 * 欄寬依畫板 5：標題 360、範圍 100、原發布 150、下架 150、建立者 82、最後更新其餘；欄間距 24、左右內距 16。
 * 內容區變窄時標題欄先縮到 200；再放不下就由表格外層橫向捲動，不撐寬整頁。
 */
const columns = 'grid grid-cols-[minmax(200px,360px)_100px_150px_150px_82px_minmax(130px,1fr)] items-center gap-6 px-4'

/** 歷史公告（畫板 5）：管理員看全部已下架、主管只看自己建立的；點任一列開重新發布（畫板 5-1） */
export function AnnouncementHistoryPage() {
  const { currentUser } = useCurrentUser()
  const { watch, reload, history, historyQuery, setHistoryQuery } = useAnnouncements()
  // 這一頁開著的期間才讀取（後端模式）；離開時查詢條件還原
  useEffect(() => watch('history'), [watch])
  const { region, search } = historyQuery
  /**
   * 重新發布視窗的來源：開啟當下那一列的內容，連同是誰開的。
   * 列表之後換頁或重讀都不影響已經打開的視窗；換了登入者就關閉，切回原身分也不會自己再打開。
   */
  const [republishing, setRepublishing] = useState<{ source: Announcement; userId: number } | null>(null)
  if (republishing && republishing.userId !== currentUser.id) setRepublishing(null)

  if (history.state === 'ready' && !history.hasAny) {
    return (
      <section className="flex flex-col px-8 py-8">
        <h1 className="sr-only">歷史公告</h1>
        <EmptyState title="還沒有歷史公告" />
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-3 px-8 py-8">
      <h1 className="sr-only">歷史公告</h1>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <Select
          aria-label="區域"
          className="w-50 max-w-full"
          value={region}
          onChange={(value) => setHistoryQuery({ region: value })}
          options={regionOptions(currentUser).map((value) => ({ value, label: regionLabel(value) }))}
        />
        <SearchBox
          key={search}
          applied={search}
          className="ml-auto max-w-70 min-w-0 grow basis-52"
          onApply={(value) => setHistoryQuery({ search: value })}
        />
      </div>
      {history.state === 'ready' && (
        <p className="text-[13px] leading-5 wrap-anywhere text-ink-2">
          共 {history.total} 筆{search && `｜搜尋「${search}」`}
        </p>
      )}
      {history.state === 'ready' && history.outdated && <ListOutdated onReload={() => reload('history')} />}

      {history.state === 'loading' ? (
        <Loading />
      ) : history.state === 'error' ? (
        <LoadFailed denied={history.denied} onReload={() => reload('history')} />
      ) : history.total === 0 ? (
        <div className="wrap-anywhere">
          <EmptyState
            icon={SearchX}
            title={search ? `查無符合「${search}」的公告` : '查無符合的公告'}
            description="試試其他關鍵字，或切換區域篩選"
            action={
              search && (
                <Button variant="secondary" onClick={() => setHistoryQuery({ search: '' })}>
                  清除搜尋
                </Button>
              )
            }
          />
        </div>
      ) : (
        <>
          {/* 表格放不下時只捲動這一層；tabIndex 讓鍵盤也能用方向鍵橫向捲動 */}
          <div className="mt-1 overflow-x-auto" tabIndex={0} role="region" aria-label="歷史公告">
            <div role="table" aria-label="歷史公告" className="flex min-w-min flex-col">
              <div role="row" className={`${columns} h-10 bg-paper-soft text-[12px] leading-4 font-bold text-ink-2`}>
                {['標題', '範圍', '原發布時間', '下架時間', '建立者', '最後更新'].map((label) => (
                  <span key={label} role="columnheader">
                    {label}
                  </span>
                ))}
              </div>
              {history.rows.map((announcement) => (
                <button
                  key={announcement.id}
                  type="button"
                  role="row"
                  onClick={() => setRepublishing({ source: announcement, userId: currentUser.id })}
                  className={`${columns} h-12 border-b border-line bg-white text-left text-[15px] leading-6 text-ink hover:bg-teal-50`}
                >
                  <span role="cell" className="truncate font-bold text-teal-600">
                    {announcement.title}
                  </span>
                  <span role="cell">
                    <StatusTag type="範圍">{scopeLabel(announcement)}</StatusTag>
                  </span>
                  <span role="cell" className="font-mono text-[13px] font-medium whitespace-nowrap">
                    {formatDateTime(announcement.publish_at)}
                  </span>
                  <span role="cell" className="font-mono text-[13px] font-medium whitespace-nowrap">
                    {formatDateTime(announcement.expire_at)}
                  </span>
                  <span role="cell" className="truncate">
                    {announcementCreatorName(announcement)}
                  </span>
                  <span role="cell" className="font-mono text-[13px] font-medium whitespace-nowrap">
                    {formatDateTime(announcement.updated_at)}
                  </span>
                </button>
              ))}
            </div>
          </div>
          {/* 頁數多時按鈕換列，不撐寬整頁 */}
          {!history.pagingPending && (
            <div className="mt-4 flex min-w-0 justify-center [&>nav]:min-w-0 [&>nav]:flex-wrap [&>nav]:justify-center">
              <Pagination page={history.page} pageCount={history.pageCount} onChange={(page) => setHistoryQuery({ page })} />
            </div>
          )}
        </>
      )}
      {republishing && (
        <RepublishDialog key={republishing.source.id} original={republishing.source} onClose={() => setRepublishing(null)} />
      )}
    </section>
  )
}
