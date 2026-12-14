import { ArrowRight, CalendarDays, Check, FileText, Folder, Mail } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { StatusTag, type StatusTagType } from '../../components/ui/StatusTag'
import { useAnnouncements } from '../announcements/announcementsContext'
import { formatDate, scopeLabel } from '../announcements/format'
import { canSeeOnBoard } from '../announcements/logic'
import { YEAR_END_PARTY_ANNOUNCEMENT_ID } from '../announcements/seed'
import { approvalPaths } from '../approvals/routes'
import { usePendingApprovalCount } from '../approvals/store/hooks'
import { useAttendance } from '../attendance/attendanceContext'
import { attendanceForEmployee, canReview } from '../attendance/queries'
import { canViewEvent } from '../calendar/calendar'
import { useCalendarEvents } from '../calendar/calendarEventsContext'
import { getDateKey } from '../calendar/utils/calendarDates'
import { getCalendarOccurrences } from '../calendar/utils/calendarOccurrences'
import { useTaskStats } from '../projects/useTaskStats'
import { taskWorkspace } from '../task-dispatch/access'
import { TASK_STATUS_LABELS } from '../task-dispatch/model'
import { dailySchedule, latestTaskResult } from './dashboardData'

const shortcuts = [
  { label: '我的申請', detail: '查看本人申請進度', to: approvalPaths.mine, Icon: FileText, personal: true },
  { label: '行事曆', detail: '行程與到期任務', to: '/calendar', Icon: CalendarDays, personal: false },
  { label: '簽核中心', detail: '處理待簽核項目', to: approvalPaths.home, Icon: Check, personal: true },
  { label: '通訊管理', detail: '站內信與留言板', to: '/messages', Icon: Mail, personal: false },
  { label: '檔案管理', detail: '個人專案檔案', to: '/files', Icon: Folder, personal: true },
]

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
  const layout = 'flex min-h-16 flex-wrap items-center gap-x-3 gap-y-1 py-2'
  return (
    <li>
      {to ? (
        <Link className={`${layout} hover:bg-yellow-50`} to={to}>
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
  const announcement = announcements.find((item) => item.id === YEAR_END_PARTY_ANNOUNCEMENT_ID && canSeeOnBoard(currentUser, item, now))
  const summary = announcement?.content
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .find((paragraph) => !paragraph.endsWith('：'))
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
  const workspace = taskWorkspace({ version: 1, tasks: [...taskSnapshot] }, currentUser.id)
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
          {announcement ? (
            <Link
              to={`/announcements?${new URLSearchParams({ announcement: announcement.id })}`}
              aria-label={`查看公告：${announcement.title}`}
              className={`${cardClass} group flex min-h-56 flex-col items-start gap-3 bg-paper p-6 hover:bg-teal-50 @xl:min-h-80 @xl:p-8`}
            >
              <StatusTag type="範圍">{scopeLabel(announcement)}</StatusTag>
              <h3 className="text-2xl font-bold @xl:text-3xl">{announcement.title}</h3>
              {summary && <p className="max-w-prose whitespace-pre-line text-ink-2">{summary}</p>}
              <p className="text-sm text-ink-2">發布時間 {formatDate(announcement.publish_at)}</p>
              <span className="mt-auto inline-flex items-center gap-2 self-end font-semibold text-teal-600 group-hover:underline">
                查看公告 <ArrowRight size={16} aria-hidden="true" />
              </span>
            </Link>
          ) : (
            <p className={`${cardClass} p-6 text-sm text-ink-2`}>{loadFailed ? '暫時無法讀取重要公告' : '目前沒有重要公告'}</p>
          )}
        </Section>

        <Section id="home-shortcuts" title="常用功能">
          <ul className="grid grid-cols-1 gap-3 @sm:grid-cols-2 @2xl:grid-cols-3 @5xl:grid-cols-5 @5xl:gap-6">
            {shortcuts.map(({ label, detail, to, Icon, personal }) => (
              <li key={label} className="min-w-0">
                <Link
                  to={to}
                  className={`${cardClass} flex h-full min-h-19 items-center gap-3 p-3 ${personal ? 'hover:bg-yellow-50' : 'hover:bg-teal-50'}`}
                >
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded ${personal ? 'bg-yellow-100 text-yellow-800' : 'bg-teal-100 text-teal-800'}`}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-sm text-ink-2">{detail}</span>
                  </span>
                  <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>

        <div className="grid items-stretch gap-6 @4xl:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,4fr)]">
          <Section id="home-attendance" title="今日出缺勤打卡狀況">
            <div className="flex min-h-56 flex-1 flex-col gap-3 rounded-lg bg-paper-soft p-6">
              {today && !attendanceStatus ? (
                <dl className="divide-y divide-line">
                  <div className="py-2 first:pt-0">
                    <dt className="font-semibold">上班打卡</dt>
                    <dd className="text-sm text-ink-2">{today.clockIn ?? '尚未打卡'}</dd>
                  </div>
                  <div className="py-2">
                    <dt className="font-semibold">下班打卡</dt>
                    <dd className="text-sm text-ink-2">{today.clockOut ?? '尚未打卡'}</dd>
                  </div>
                  <div className="pt-2">
                    <dt className="font-semibold">出勤狀況</dt>
                    <dd className="text-sm text-ink-2">
                      {today.leave.length ? '請假' : today.clockIn && today.clockOut ? '正常出勤' : '打卡未齊'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-sm text-ink-2">{attendanceStatus ?? '今日尚無打卡紀錄'}</p>
              )}
              <div className="mt-auto self-end">
                <DetailLink to="/attendance">查看出缺勤明細</DetailLink>
              </div>
            </div>
          </Section>

          <Section id="home-schedule" title="今日行程與任務">
            <Link
              to={calendarDay}
              aria-label="開啟今日行事曆"
              className="group flex min-h-56 flex-1 flex-col gap-3 rounded-lg bg-paper-soft p-6 hover:bg-teal-50"
            >
              {schedule.length > 0 ? (
                <ol className="flex flex-col gap-4 border-s border-line-strong ps-4">
                  {schedule.slice(0, 3).map(({ id, title, time, kind }) => (
                    <li key={id} className="relative grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-2">
                      <span className="absolute -start-5 size-2 rounded-full bg-ink" aria-hidden="true" />
                      <span className="font-mono text-xs">{time || (kind === '任務' ? '到期' : '全天')}</span>
                      <span
                        className={`rounded px-2 py-1 text-xs font-semibold ${kind === '任務' ? 'bg-yellow-100 text-yellow-800' : 'bg-teal-100 text-teal-800'}`}
                      >
                        {kind}
                      </span>
                      <span className="wrap-break-word">{title}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-ink-2">今日沒有行程或到期任務</p>
              )}
              <span className="mt-auto inline-flex items-center gap-2 self-end font-semibold group-hover:underline">
                開啟今日行事曆 <ArrowRight size={16} aria-hidden="true" />
              </span>
            </Link>
          </Section>

          <Section id="home-pending" title="待我處理">
            <ul className={`${cardClass} flex-1 divide-y divide-line px-4 py-2 @5xl:px-6`}>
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
              <PendingRow
                label="任務成果"
                to={latest && `/tasks?${new URLSearchParams({ task: latest.id })}`}
                status={latest && TASK_STATUS_LABELS[latest.status]}
                tone={latest?.status === 'returned' ? '退回錯誤' : latest?.status === 'completed' ? '已完成' : '等待他人'}
                empty="暫無成果更新"
              />
            </ul>
          </Section>
        </div>
      </div>
    </div>
  )
}
