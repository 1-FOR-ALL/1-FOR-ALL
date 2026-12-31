import { Button } from '../../components/ui/Button'
import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { StatusTag, type StatusTagType } from '../../components/ui/StatusTag'
import { useAnnouncements } from '../announcements/announcementsContext'
import { canSeeOnBoard, sortForList } from '../announcements/logic'
import { YEAR_END_PARTY_ANNOUNCEMENT_ID } from '../announcements/seed'
import { approvalPaths } from '../approvals/routes'
import { usePendingApprovalCount } from '../approvals/store/hooks'
import { useAttendance } from '../attendance/attendanceContext'
import {
  applicationCounts,
  attendanceForEmployee,
  isAttendanceReviewer,
  leaveReviewerRole,
  pendingLeaveRequests,
} from '../attendance/queries'
import { pendingLeavePath, pendingPersonalLeavePath } from '../attendance/routes'
import { canViewEvent, EVENT_SCOPE_LABELS } from '../calendar/calendar'
import { useCalendarEvents } from '../calendar/calendarEventsContext'
import { currentDay } from '../attendance/attendanceApi'
import { getCalendarOccurrences } from '../calendar/utils/calendarOccurrences'
import { useProjects } from '../projects/api'
import { isRemoteMode } from '../projects/mode'
import { MY_TASKS, useRemoteTaskLists } from '../projects/useRemoteTaskLists'
import { useTaskStats } from '../projects/useTaskStats'
import { taskWorkspace } from '../task-dispatch/access'
import { TASK_STATUS_LABELS } from '../task-dispatch/model'
import { pendingTaskReviews } from '../task-dispatch/projectScope'
import { taskPaths } from '../task-dispatch/routes'
import { AnnouncementCarousel } from './AnnouncementCarousel'
import { AttendanceCard } from './AttendanceCard'
import { dailySchedule, latestTaskResult } from './dashboardData'
import { Shortcuts } from './Shortcuts'

const scheduleColors = {
  personal: 'bg-yellow-200 text-ink',
  department: 'bg-teal-200 text-ink',
  company: 'bg-teal-300 text-ink',
} as const

const cardClass = 'min-w-0 rounded-lg border border-line'

function SectionHeading({ id, title, action }: { id: string; title: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-9 flex-wrap items-start justify-between gap-x-3 border-b-2 border-line-strong pb-1">
      <h2 id={id} className="text-xl leading-7 font-bold">
        {title}
      </h2>
      {action}
    </div>
  )
}

function Section({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <SectionHeading id={id} title={title} action={action} />
      {children}
    </section>
  )
}

function DetailLink({ to, children, shared = false }: { to: string; children: ReactNode; shared?: boolean }) {
  return (
    <Link to={to} className={`inline-flex items-center gap-2 font-semibold hover:underline ${shared ? 'text-teal-600' : 'text-ink'}`}>
      {children}
      <ArrowRight size={16} aria-hidden="true" />
    </Link>
  )
}

/** 同一區有多個資料來源讀不到時，把說明串在一起 */
function notices(...items: (string | undefined)[]) {
  return items.filter(Boolean).join('；') || undefined
}

type DashboardItem = {
  label: string
  to: string
  status: string
  tone: StatusTagType
}

function DashboardItems({ items, empty, notice }: { items: DashboardItem[]; empty: string; notice?: string }) {
  return (
    <>
      {items.length > 0 && (
        <ul className="divide-y divide-line">
          {items.map(({ label, to, status, tone }) => (
            <li key={label}>
              <Link
                className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 hover:bg-paper-soft focus-visible:bg-paper-soft focus-visible:-outline-offset-2 @5xl:px-6"
                to={to}
              >
                <span className="font-semibold">{label}</span>
                <StatusTag type={tone}>{status}</StatusTag>
                <ArrowRight size={16} className="ms-auto shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {notice && <p className="px-4 py-2 text-sm text-ink-2 @5xl:px-6">{notice}</p>}
      {!notice && items.length === 0 && <p className="px-4 py-2 text-sm text-ink-2 @5xl:px-6">{empty}</p>}
    </>
  )
}

export function HomePage() {
  const { currentUser } = useCurrentUser()
  const { announcements, now, loadFailed } = useAnnouncements()
  const visibleAnnouncements = sortForList(announcements.filter((item) => canSeeOnBoard(currentUser, item, now)))
  // 置頂公告內優先顯示首頁主打的尾牙，其餘維持公告區排序。
  const featured = visibleAnnouncements.find((item) => item.id === YEAR_END_PARTY_ANNOUNCEMENT_ID && item.is_pinned)
  const carouselItems = featured ? [featured, ...visibleAnnouncements.filter((item) => item !== featured)] : visibleAnnouncements
  const { events, remote } = useCalendarEvents()
  const home = remote?.home
  const { snapshot, loading: attendanceLoading, error: attendanceError, issues, limited } = useAttendance()
  const day = remote?.today ?? currentDay()
  const attendance = attendanceForEmployee(snapshot, currentUser.id)
  const index = attendance.records.indexOf(day)
  const today = index >= 0 ? attendance.records.slice(index, 1)[0] : undefined
  const attendanceReviewer = isAttendanceReviewer(currentUser)
  const leaveReviewCount = attendanceReviewer ? pendingLeaveRequests(snapshot, currentUser).length : 0
  const personalLeaves = attendance.pending.filter(({ application }) => application.type === 'leave')
  const { pendingCount, syncing } = applicationCounts(personalLeaves)
  const pendingApprovals = usePendingApprovalCount(currentUser.id)
  const dailyEvents =
    getCalendarOccurrences(
      (home?.events ?? events).filter((event) => canViewEvent(event, currentUser)),
      day,
      day,
    )[day] ?? []
  const localTasks = useTaskStats()
  // 後端模式改讀交辦任務頁同一份清單（GET /api/tasks），示範模式沿用本機存檔。
  const remoteTasks = useRemoteTaskLists([MY_TASKS], currentUser.id)
  const tasksRemote = isRemoteMode()
  const remoteList = remoteTasks(MY_TASKS)
  const taskSnapshot = tasksRemote ? (Array.isArray(remoteList) ? remoteList : []) : localTasks
  // 任務清單還沒讀到時不能顯示「沒有待處理項目」，改說明任務成果的讀取狀態。
  const taskNotice = tasksRemote && !Array.isArray(remoteList) ? `任務成果${remoteList === 'error' ? '暫時無法讀取' : '讀取中'}` : undefined
  // 訂閱專案封存與復原，讓可審核的任務成果筆數同步更新。
  useProjects()
  const actor = tasksRemote ? { id: currentUser.id, role: currentUser.role, department: currentUser.department } : undefined
  const workspace = taskWorkspace({ version: 1, tasks: [...taskSnapshot], actor }, currentUser.id)
  const pendingReviews = pendingTaskReviews(taskSnapshot, currentUser.id)
  const pendingReviewIds = new Set(pendingReviews.map(({ id }) => id))
  const managedIds = new Set(workspace.tasks.map((task) => task.id))
  const visibleTasks = [...workspace.tasks, ...workspace.mine.filter(({ id }) => !managedIds.has(id))]
  const latest = latestTaskResult(visibleTasks.filter(({ id }) => !pendingReviewIds.has(id)))
  const schedule = dailySchedule(day, dailyEvents)
  const calendarDay = `/calendar?day=${day}`
  function sourceStatus(issue?: string) {
    if (attendanceLoading || issue === 'loading') return '讀取中'
    if (attendanceError || issue) return '暫時無法讀取'
  }
  const attendanceStatus = sourceStatus(issues?.records)
  const personalLeaveStatus = sourceStatus(issues?.personalLeaves)
  const reviewStatus = sourceStatus(issues?.pendingLeaves)
  const pending: DashboardItem[] = []
  const progress: DashboardItem[] = []

  if (!reviewStatus && leaveReviewCount > 0) {
    pending.push({ label: '請假申請', to: pendingLeavePath, status: `待你審核 ${leaveReviewCount} 筆`, tone: '需我處理' })
  }
  if (!personalLeaveStatus && personalLeaves.length > 0) {
    const reviewer = leaveReviewerRole(currentUser) === 'admin' ? '管理員' : '人資'
    progress.push({
      label: '我的請假',
      to: attendanceReviewer ? pendingPersonalLeavePath : pendingLeavePath,
      status: [pendingCount && `等候${reviewer}審核 ${pendingCount} 筆`, syncing && `${syncing} 筆狀態同步中`].filter(Boolean).join('，'),
      tone: '等待他人',
    })
  }
  if (pendingApprovals > 0) {
    pending.push({ label: '文件簽核', to: approvalPaths.pending, status: `待你簽核 ${pendingApprovals} 筆`, tone: '需我處理' })
  }
  if (pendingReviews.length > 0) {
    pending.push({ label: '任務成果', to: taskPaths.pendingReview, status: `待你審核 ${pendingReviews.length} 筆`, tone: '需我處理' })
  }
  if (latest) {
    progress.push({
      label: '任務成果',
      to: taskPaths.details(latest.id),
      status: TASK_STATUS_LABELS[latest.status],
      tone: latest.status === 'returned' ? '退回錯誤' : latest.status === 'completed' ? '已完成' : '等待他人',
    })
  }

  return (
    <div className="@container px-4 py-8 text-ink sm:px-8">
      <h1 className="sr-only">首頁</h1>
      <div className="flex flex-col gap-6">
        <Section
          id="home-announcement"
          title="重要公告"
          action={
            <DetailLink to="/announcements" shared>
              全部公告
            </DetailLink>
          }
        >
          <AnnouncementCarousel key={currentUser.id} items={carouselItems} loadFailed={loadFailed} />
        </Section>

        <Shortcuts key={currentUser.id} user={currentUser} />

        <div className="grid items-stretch gap-6 @4xl:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,4fr)]">
          <Section id="home-attendance" title="今日出缺勤打卡狀況">
            <AttendanceCard today={today} status={attendanceStatus} />
          </Section>

          <Section id="home-schedule" title="今日行程">
            {home?.loading ? (
              <p role="status" className="p-3 text-sm text-ink-2">
                載入行程中…
              </p>
            ) : home?.error ? (
              <p role="alert" className="flex flex-wrap items-center gap-3 rounded border border-line p-3 text-sm">
                {home.error}{' '}
                <Button variant="secondary" onClick={home.retry}>
                  重新載入
                </Button>
              </p>
            ) : (
              <Link
                to={calendarDay}
                aria-label="開啟今日行事曆"
                className="group flex min-h-56 flex-1 flex-col gap-3 rounded-lg bg-paper-soft p-6 hover:bg-teal-50 focus-visible:bg-teal-50"
              >
                {schedule.length > 0 ? (
                  <ol className="flex flex-col gap-4 border-s border-line-strong ps-4">
                    {schedule.slice(0, 3).map(({ id, title, time, scope }) => (
                      <li key={id} className="relative grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-2">
                        <span className="absolute -start-5 size-2 rounded-full bg-ink" aria-hidden="true" />
                        <span className="font-mono text-xs">{time || '全天'}</span>
                        <span className={`rounded px-2 py-1 text-xs font-semibold ${scheduleColors[scope]}`}>
                          {EVENT_SCOPE_LABELS[scope]}
                        </span>
                        <span className="wrap-break-word">{title}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-ink-2">今日沒有行程</p>
                )}
                <span aria-hidden="true" className="mt-auto inline-flex items-center gap-2 self-end font-semibold group-hover:underline">
                  開啟今日行事曆 <ArrowRight size={16} aria-hidden="true" />
                </span>
              </Link>
            )}
          </Section>

          <div className="flex min-w-0 flex-col gap-3">
            <SectionHeading id="home-pending" title="待我處理" />
            <div className={`${cardClass} flex-1 overflow-hidden`}>
              <section aria-labelledby="home-pending" className="py-2">
                <DashboardItems
                  items={pending}
                  empty="目前沒有待處理項目"
                  notice={notices(
                    attendanceReviewer && reviewStatus
                      ? `請假申請${reviewStatus}`
                      : attendanceReviewer && limited?.pendingLeaves
                        ? '待審請假已達查詢上限'
                        : undefined,
                    taskNotice,
                  )}
                />
              </section>
              <section aria-labelledby="home-progress" className="border-t border-line py-2">
                <h3 id="home-progress" className="px-4 py-2 text-base leading-6 font-bold @5xl:px-6">
                  進度追蹤
                </h3>
                <DashboardItems
                  items={progress}
                  empty="暫無進度更新"
                  notice={notices(
                    personalLeaveStatus ? `我的請假${personalLeaveStatus}` : limited?.personalLeaves ? '我的請假已達查詢上限' : undefined,
                    taskNotice,
                  )}
                />
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
