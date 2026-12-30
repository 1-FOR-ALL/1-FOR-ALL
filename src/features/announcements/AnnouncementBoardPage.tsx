import { SearchX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { ContentTabs } from '../../components/ui/ContentTabs'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { departmentLabels, type Department } from '../../types'
import { AnnouncementCard } from './AnnouncementCard'
import { useAnnouncements } from './announcementsContext'
import { BoardDetailDialog } from './BoardDetailDialog'
import { LoadFailed, Loading } from './LoadFailed'
import { boardTabs, canSeeOnBoard, filterBoard, paginate } from './logic'
import { SearchBox } from './SearchBox'
import { PAGE_SIZE } from './types'

type BoardTab = 'company' | Department

/**
 * 公告區（員工畫板 1、2、3）：只看已發布公告、卡片不顯示狀態標籤。
 * 內容頁籤：員工為「全公司公告」＋自己部門，管理員為「全公司公告」＋5 個部門；搜尋按 Enter 套用、切頁籤時保留。
 * 頁籤與詳情依目前使用者推導，切換角色時立即套用新的可見範圍。
 */
export function AnnouncementBoardPage() {
  const { currentUser } = useCurrentUser()
  const { board, now, watch, reload } = useAnnouncements()
  // 這一頁開著的期間才讀取（後端模式）
  useEffect(() => watch('board'), [watch])
  const announcements = board.items
  /** 清單還沒讀到（或讀取失敗）：這時不能判斷網址指定的公告看不看得到 */
  const notLoaded = board.state !== 'ready'
  const tabs = boardTabs(currentUser)
  const [selectedTab, setTab] = useState<BoardTab>('company')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [params, setParams] = useSearchParams()
  const openedId = params.get('announcement')
  function setOpenedId(id: string | null) {
    const next = new URLSearchParams(params)
    if (id === null) next.delete('announcement')
    else next.set('announcement', id)
    setParams(next, { replace: true })
  }

  // 切換角色後：原本的部門頁籤不可見就回到全公司
  // 詳情只記公告 ID，每次從最新清單取資料並重算可見性：
  // 公告被下架、刪除（含其他分頁的操作）或超出目前使用者的可見範圍時，詳情直接關閉
  const latest = openedId === null ? undefined : announcements.find((item) => item.id === openedId)
  const opened = latest && canSeeOnBoard(currentUser, latest, now) ? latest : null
  const openedTab = opened?.scope === 'department' ? opened.department_id : opened ? 'company' : undefined
  const tab = openedTab ?? (tabs.includes(selectedTab) ? selectedTab : 'company')

  useEffect(() => {
    if (openedId === null || opened || notLoaded) return
    const next = new URLSearchParams(params)
    next.delete('announcement')
    setParams(next, { replace: true })
  }, [openedId, opened, notLoaded, params, setParams])

  // 頁籤列放不下時可以左右捲：選中的頁籤被捲出去（切換分類、視窗變窄、從公告詳情帶入部門）就捲回可視範圍
  const tabsScrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const container = tabsScrollRef.current
    if (!container) return
    const reveal = () => {
      const selected = container.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      if (!selected) return
      const containerRect = container.getBoundingClientRect()
      const tabRect = selected.getBoundingClientRect()
      if (tabRect.left < containerRect.left) container.scrollLeft -= containerRect.left - tabRect.left
      else if (tabRect.right > containerRect.right) container.scrollLeft += tabRect.right - containerRect.right
    }
    reveal()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(reveal)
    observer.observe(container)
    return () => observer.disconnect()
  }, [tab])

  function closeAnnouncement() {
    if (tab !== selectedTab) {
      setTab(tab)
      setPage(1)
    }
    setOpenedId(null)
  }

  const filtered = filterBoard(announcements, now, tab, search)
  const paged = paginate(filtered, page, PAGE_SIZE)

  return (
    <section className="flex flex-col gap-3 px-8 py-8">
      <h1 className="sr-only">公告區</h1>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div ref={tabsScrollRef} className="max-w-150 min-w-0 flex-auto overflow-x-auto">
          <ContentTabs<BoardTab>
            label="公告分類"
            value={tab}
            onChange={(value) => {
              setTab(value)
              setPage(1)
            }}
            tabs={tabs.map((value) => ({ value, label: value === 'company' ? '全公司公告' : departmentLabels[value] }))}
          />
        </div>
        <SearchBox
          key={search}
          applied={search}
          className="ml-auto max-w-70 min-w-0 grow basis-52"
          onApply={(value) => {
            setSearch(value)
            setPage(1)
          }}
        />
      </div>

      {board.state === 'loading' ? (
        <Loading />
      ) : board.state === 'error' ? (
        <LoadFailed denied={board.denied} onReload={() => reload('board')} />
      ) : (
        <>
          <p className="text-[13px] leading-5 text-ink-2">
            共 {filtered.length} 筆{search && `｜搜尋「${search}」`}
          </p>
          {filtered.length === 0 ? (
            search ? (
              <EmptyState
                icon={SearchX}
                title={`查無符合「${search}」的公告`}
                description="試試其他關鍵字，或切換到另一個頁籤"
                action={
                  <Button variant="secondary" onClick={() => setSearch('')}>
                    清除搜尋
                  </Button>
                }
              />
            ) : (
              <EmptyState title="目前沒有公告" />
            )
          ) : (
            <>
              <div className="mt-1 grid grid-cols-2 gap-6">
                {paged.rows.map((announcement) => (
                  <AnnouncementCard
                    key={announcement.id}
                    announcement={announcement}
                    now={now}
                    showStatus={false}
                    onOpen={() => setOpenedId(announcement.id)}
                  />
                ))}
              </div>
              <div className="mt-4 flex justify-center">
                <Pagination page={paged.page} pageCount={paged.pageCount} onChange={setPage} />
              </div>
            </>
          )}
        </>
      )}
      {opened && <BoardDetailDialog announcement={opened} onClose={closeAnnouncement} />}
    </section>
  )
}
