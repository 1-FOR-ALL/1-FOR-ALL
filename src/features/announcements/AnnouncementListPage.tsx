import { SearchX } from 'lucide-react'
import { useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { FilterButton } from '../../components/ui/FilterButton'
import { Pagination } from '../../components/ui/Pagination'
import { Select } from '../../components/ui/Select'
import { AnnouncementCard } from './AnnouncementCard'
import { useAnnouncementTabs } from './announcementTabsContext'
import { useAnnouncements } from './announcementsContext'
import { LoadFailed } from './LoadFailed'
import { canSee, filterManageList, paginate, regionLabel, regionOptions } from './logic'
import { SearchBox } from './SearchBox'
import { PAGE_SIZE, type RegionFilter, type StatusFilter } from './types'

const statusFilters: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'scheduled', label: '排程中' },
  { value: 'published', label: '已發布' },
]

/** 公告列表（畫板 1、1 空狀態、1 載入失敗、2-1、2-3a、2-3b） */
export function AnnouncementListPage() {
  const { currentUser } = useCurrentUser()
  const { announcements, now, loadFailed, reload } = useAnnouncements()
  const { openTab } = useAnnouncementTabs()
  const [region, setRegion] = useState<RegionFilter>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const filtered = filterManageList(announcements, currentUser, now, {
    region,
    status,
    search,
  })
  const nothingVisible = !announcements.some((item) => canSee(currentUser, item, now))
  const paged = paginate(filtered, page, PAGE_SIZE)
  // 篩選改變時回到第 1 頁
  const apply =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value)
      setPage(1)
    }

  return (
    <section className="flex flex-col gap-3 px-8 py-8">
      <h1 className="sr-only">公告管理</h1>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Select
            aria-label="區域"
            value={region}
            onChange={apply(setRegion)}
            options={regionOptions(currentUser).map((value) => ({
              value,
              label: regionLabel(value),
            }))}
          />
          <div className="flex gap-2" role="group" aria-label="狀態篩選">
            {statusFilters.map((filter) => (
              <FilterButton key={filter.value} selected={status === filter.value} onClick={() => apply(setStatus)(filter.value)}>
                {filter.label}
              </FilterButton>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-auto flex-wrap items-center justify-end gap-x-4 gap-y-3">
          <SearchBox key={search} applied={search} onApply={apply(setSearch)} className="max-w-70 min-w-0 grow basis-52" />
          <div className="flex gap-4">
            <Button variant="secondary" onClick={() => openTab('history')}>
              歷史公告 →
            </Button>
            <Button onClick={() => openTab('new')}>＋ 新增公告</Button>
          </div>
        </div>
      </div>

      {loadFailed ? (
        <LoadFailed onReload={reload} />
      ) : (
        <>
          <p className="text-[13px] leading-5 wrap-anywhere text-ink-2">
            共 {filtered.length} 筆{search && `｜搜尋「${search}」`}
          </p>
          {nothingVisible ? (
            <EmptyState
              title="目前沒有公告"
              description="點下方按鈕，發布第一則公告"
              action={<Button onClick={() => openTab('new')}>＋ 新增公告</Button>}
            />
          ) : filtered.length === 0 ? (
            <div className="wrap-anywhere">
              <EmptyState
                icon={SearchX}
                title={search ? `查無符合「${search}」的公告` : '查無符合的公告'}
                description="試試其他關鍵字，或切換區域、狀態篩選"
                action={
                  <Button variant="secondary" onClick={() => apply(setSearch)('')}>
                    清除搜尋
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              {/* 內容區放不下兩欄卡片時改成一欄 */}
              <div className="@container mt-1">
                <div className="grid gap-6 @xl:grid-cols-2">
                  {paged.rows.map((announcement) => (
                    <AnnouncementCard
                      key={announcement.id}
                      announcement={announcement}
                      now={now}
                      onOpen={() => openTab(`detail:${announcement.id}`)}
                    />
                  ))}
                </div>
              </div>
              {/* 分頁按鈕一列放不下時換列 */}
              <div className="mt-4 flex min-w-0 justify-center [&>nav]:min-w-0 [&>nav]:flex-wrap [&>nav]:justify-center">
                <Pagination page={paged.page} pageCount={paged.pageCount} onChange={setPage} />
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
