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
import { attendanceForEmployee, canReview } from '../attendance/queries'
import { canViewEvent, EVENT_SCOPE_LABELS } from '../calendar/calendar'
import { useCalendarEvents } from '../calendar/calendarEventsContext'
import { getDateKey } from '../calendar/utils/calendarDates'
import { getCalendarOccurrences } from '../calendar/utils/calendarOccurrences'
import { useProjects } from '../projects/api'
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
  task: 'bg-yellow-100 text-yellow-800',
} as const

const cardClass = 'min-w-0 rounded-lg border border-line'

function Section({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-start justify-between gap-x-3 border-b-2 border-line-strong pb-1">
        <h2 id={id} className="text-xl leading-7 font-bold">
          {title}
        </h2>
        {action}
      </div>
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

function PendingRow({
  label,
  to,
  status,
  tone,
  empty,
}: {
  label: string
  to?: string
  status?: string
  tone?: StatusTagType
  empty: string
}) {
  const content = (
    <>
      <span className="font-semibold">{label}</span>
      <span className="min-w-0 flex-1">
        {status && tone ? <StatusTag type={tone}>{status}</StatusTag> : <span className="text-sm text-ink-2">{empty}</span>}
      </span>
      {to && <ArrowRight size={16} className="shrink-0" aria-hidden="true" />}
    </>
  )
  const layout = 'flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 @5xl:px-6'
  return (
    <li className="relative not-last:after:pointer-events-none not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:border-b not-last:after:border-line @5xl:not-last:after:inset-x-6">
      {to ? (
        <Link className={`${layout} hover:bg-paper-soft focus-visible:bg-paper-soft focus-visible:-outline-offset-2`} to={to}>
          {content}
        </Link>
      ) : (
        <div className={layout}>{content}</div>
      )}
    </li>
  )
}

export function HomePage() {
  const { currentUser } = useCurrentUser()
  const { announcements, now, loadFailed } = useAnnouncements()
  const visibleAnnouncements = sortForList(announcements.filter((item) => canSeeOnBoard(currentUser, item, now)))
  // 置頂公告內優先顯示首頁主打的尾牙，其餘維持公告區排序。
  const featured = visibleAnnouncements.find((item) => item.id === YEAR_END_PARTY_ANNOUNCEMENT_ID && item.is_pinned)
  const carouselItems = featured ? [featured, ...visibleAnnouncements.filter((item) => item !== featured)] : visibleAnnouncements
  const { snapshot, loading: attendanceLoading, error: attendanceError } = useAttendance()
  const day = getDateKey(new Date())
  const attendance = attendanceForEmployee(snapshot, currentUser.id)
  const index = attendance.records.indexOf(day)
  const today = index >= 0 ? attendance.records.slice(index, 1)[0] : undefined
  const manager = currentUser.role === 'manager'
  const admin = currentUser.role === 'admin'
  const pendingAttendance = manager
    ? snapshot.requests.filter((request) => !request.decision && canReview(currentUser, request)).length
    : attendance.pending.length
  const pendingApprovals = usePendingApprovalCount(currentUser.id)
  const { events } = useCalendarEvents()
  const dailyEvents =
    getCalendarOccurrences(
      events.filter((event) => canViewEvent(event, currentUser)),
      day,
      day,
    )[day] ?? []
  const taskSnapshot = useTaskStats()
  useProjects()
  const workspace = taskWorkspace({ version: 1, tasks: [...taskSnapshot] }, currentUser.id)
  const pendingReviews = pendingTaskReviews(workspace, currentUser.id).length
  const managedIds = new Set(workspace.tasks.map((task) => task.id))
  const latest = latestTaskResult([...workspace.tasks, ...workspace.mine.filter((task) => !managedIds.has(task.id))])
  const schedule = dailySchedule(day, dailyEvents, workspace.mine)
  const calendarDay = `/calendar?day=${day}`
  const attendanceStatus = attendanceLoading ? '讀取中' : attendanceError ? '暫時無法讀取' : undefined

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

          <Section id="home-schedule" title="今日行程與任務">
            <div className="relative flex min-h-56 flex-1 flex-col gap-3 rounded-lg bg-paper-soft p-6">
              <Link
                to={calendarDay}
                aria-label="開啟今日行事曆"
                className="peer absolute inset-0 rounded-lg hover:bg-teal-50 focus-visible:bg-teal-50"
              />
              {schedule.length > 0 ? (
                <ol className="pointer-events-none relative flex flex-col gap-4 border-s border-line-strong ps-4">
                  {schedule.slice(0, 3).map((item) => {
                    const { id, title, time, scope } = item
                    const layout = 'grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-2'
                    const entry = (
                      <>
                        <span className="absolute -start-5 size-2 rounded-full bg-ink" aria-hidden="true" />
                        <span className="font-mono text-xs">{time || (scope === 'task' ? '到期' : '全天')}</span>
                        <span className={`rounded px-2 py-1 text-xs font-semibold ${scheduleColors[scope]}`}>
                          {scope === 'task' ? '任務' : EVENT_SCOPE_LABELS[scope]}
                        </span>
                        <span className="wrap-break-word">{title}</span>
                      </>
                    )
                    return (
                      <li key={id} className="relative">
                        {item.scope === 'task' ? (
                          <Link
                            to={taskPaths.details(item.taskId, true)}
                            aria-label={`查看任務：${title}`}
                            className={`${layout} pointer-events-auto rounded hover:bg-yellow-50 hover:underline`}
                          >
                            {entry}
                          </Link>
                        ) : (
                          <span className={layout}>{entry}</span>
                        )}
                      </li>
                    )
                  })}
                </ol>
              ) : (
                <p className="pointer-events-none relative text-sm text-ink-2">今日沒有行程或到期任務</p>
              )}
              <span
                aria-hidden="true"
                className="pointer-events-none relative mt-auto inline-flex items-center gap-2 self-end font-semibold peer-hover:underline"
              >
                開啟今日行事曆 <ArrowRight size={16} aria-hidden="true" />
              </span>
            </div>
          </Section>

          <Section id="home-pending" title="待我處理">
            <ul className={`${cardClass} flex-1 overflow-hidden py-2`}>
              <PendingRow
                label="請假申請"
                to={admin ? undefined : '/attendance?show=pending'}
                status={!admin && !attendanceStatus && pendingAttendance ? `待審核 ${pendingAttendance} 筆` : undefined}
                tone={manager ? '需我處理' : '等待他人'}
                empty={attendanceStatus ?? '目前無待審核申請'}
              />
              <PendingRow
                label="文件簽核"
                to={approvalPaths.pending}
                status={pendingApprovals ? `待你簽核 ${pendingApprovals} 筆` : undefined}
                tone="需我處理"
                empty="目前無待簽核文件"
              />
              {pendingReviews > 0 ? (
                <PendingRow
                  label="任務成果"
                  to={taskPaths.pendingReview}
                  status={`待你審核 ${pendingReviews} 筆`}
                  tone="需我處理"
                  empty="暫無成果更新"
                />
              ) : (
                <PendingRow
                  label="任務成果"
                  to={latest && taskPaths.details(latest.id)}
                  status={latest && TASK_STATUS_LABELS[latest.status]}
                  tone={latest?.status === 'returned' ? '退回錯誤' : latest?.status === 'completed' ? '已完成' : '等待他人'}
                  empty="暫無成果更新"
                />
              )}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  )
}
