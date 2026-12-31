import { SearchX } from 'lucide-react'
import { useEffect } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { FilterButton } from '../../components/ui/FilterButton'
import { Pagination } from '../../components/ui/Pagination'
import { Select } from '../../components/ui/Select'
import { AnnouncementCard } from './AnnouncementCard'
import { useAnnouncementTabs } from './announcementTabsContext'
import { useAnnouncements } from './announcementsContext'
import { ListOutdated, LoadFailed, Loading } from './LoadFailed'
import { regionLabel, regionOptions } from './logic'
import { SearchBox } from './SearchBox'
import type { StatusFilter } from './types'

const statusFilters: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'scheduled', label: '排程中' },
  { value: 'published', label: '已發布' },
]

/** 公告列表（畫板 1、1 空狀態、1 載入失敗、2-1、2-3a、2-3b） */
export function AnnouncementListPage() {
  const { currentUser } = useCurrentUser()
  const { now, watch, reload, manage, manageQuery, setManageQuery } = useAnnouncements()
  const { openTab } = useAnnouncementTabs()
  // 這一頁開著的期間才讀取（後端模式）；離開時查詢條件還原
  useEffect(() => watch('manage'), [watch])
  // 篩選、搜尋、分頁都交給資料層：改區域、狀態或搜尋字時回到第 1 頁
  const { region, status, search } = manageQuery

  return (
    <section className="flex flex-col gap-3 px-8 py-8">
      <h1 className="sr-only">公告管理</h1>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Select
            aria-label="區域"
            value={region}
            onChange={(value) => setManageQuery({ region: value })}
            options={regionOptions(currentUser).map((value) => ({
              value,
              label: regionLabel(value),
            }))}
          />
          <div className="flex gap-2" role="group" aria-label="狀態篩選">
            {statusFilters.map((filter) => (
              <FilterButton key={filter.value} selected={status === filter.value} onClick={() => setManageQuery({ status: filter.value })}>
                {filter.label}
              </FilterButton>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-auto flex-wrap items-center justify-end gap-x-4 gap-y-3">
          <SearchBox
            key={search}
            applied={search}
            onApply={(value) => setManageQuery({ search: value })}
            className="max-w-70 min-w-0 grow basis-52"
          />
          <div className="flex gap-4">
            <Button variant="secondary" onClick={() => openTab('history')}>
              歷史公告 →
            </Button>
            <Button onClick={() => openTab('new')}>＋ 新增公告</Button>
          </div>
        </div>
      </div>

      {manage.state === 'loading' ? (
        <Loading />
      ) : manage.state === 'error' ? (
        <LoadFailed denied={manage.denied} onReload={() => reload('manage')} />
      ) : (
        <>
          <p className="text-[13px] leading-5 wrap-anywhere text-ink-2">
            共 {manage.total} 筆{search && `｜搜尋「${search}」`}
          </p>
          {manage.outdated && <ListOutdated onReload={() => reload('manage')} />}
          {!manage.hasAny ? (
            <EmptyState
              title="目前沒有公告"
              description="點下方按鈕，發布第一則公告"
              action={<Button onClick={() => openTab('new')}>＋ 新增公告</Button>}
            />
          ) : manage.total === 0 ? (
            <div className="wrap-anywhere">
              <EmptyState
                icon={SearchX}
                title={search ? `查無符合「${search}」的公告` : '查無符合的公告'}
                description="試試其他關鍵字，或切換區域、狀態篩選"
                action={
                  <Button variant="secondary" onClick={() => setManageQuery({ search: '' })}>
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
                  {manage.rows.map((announcement) => (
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
              {!manage.pagingPending && (
                <div className="mt-4 flex min-w-0 justify-center [&>nav]:min-w-0 [&>nav]:flex-wrap [&>nav]:justify-center">
                  <Pagination page={manage.page} pageCount={manage.pageCount} onChange={(page) => setManageQuery({ page })} />
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
