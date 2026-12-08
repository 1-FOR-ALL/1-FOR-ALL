import { SearchX } from 'lucide-react'
import { useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { ContentTabs } from '../../components/ui/ContentTabs'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { departmentLabels, type Department } from '../../types'
import { AnnouncementCard } from './AnnouncementCard'
import { useAnnouncements } from './announcementsContext'
import { BoardDetailDialog } from './BoardDetailDialog'
import { LoadFailed } from './LoadFailed'
import { boardTabs, canSeeOnBoard, filterBoard, paginate } from './logic'
import { SearchBox } from './SearchBox'
import { PAGE_SIZE, type Announcement } from './types'

type BoardTab = 'company' | Department

/**
 * 公告區（員工畫板 1、2、3）：只看已發布公告、卡片不顯示狀態標籤。
 * 內容頁籤：員工為「全公司公告」＋自己部門，管理員為「全公司公告」＋5 個部門；搜尋按 Enter 套用、切頁籤時保留。
 * 頁籤與詳情依目前使用者推導，切換角色時立即套用新的可見範圍。
 */
export function AnnouncementBoardPage() {
  const { currentUser } = useCurrentUser()
  const { announcements, now, loadFailed, reload } = useAnnouncements()
  const tabs = boardTabs(currentUser)
  const [selectedTab, setTab] = useState<BoardTab>('company')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selectedAnnouncement, setOpened] = useState<Announcement | null>(null)

  // 切換角色後：原本的部門頁籤不可見就回到全公司；已開啟但超出可見範圍的詳情直接關閉
  const tab = tabs.includes(selectedTab) ? selectedTab : 'company'
  const opened = selectedAnnouncement && canSeeOnBoard(currentUser, selectedAnnouncement, now) ? selectedAnnouncement : null

  const filtered = filterBoard(announcements, now, tab, search)
  const paged = paginate(filtered, page, PAGE_SIZE)

  return (
    <section className="flex flex-col gap-3 px-8 py-8">
      <h1 className="sr-only">公告區</h1>
      <div className="flex items-start justify-between gap-6">
        <div className="w-150">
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
          onApply={(value) => {
            setSearch(value)
            setPage(1)
          }}
        />
      </div>

      {loadFailed ? (
        <LoadFailed onReload={reload} />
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
                    onOpen={() => setOpened(announcement)}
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
      {opened && <BoardDetailDialog announcement={opened} onClose={() => setOpened(null)} />}
    </section>
  )
}
