import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { findTaskUser, projectName } from './directory'
import { taskDeadline, taskList, type SortDirection, type TaskFilter } from './list'
import { TASK_KIND_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, type Task, type TaskStatus } from './model'

const filterNames = { all: '全部', ...TASK_STATUS_LABELS }
const filters: TaskFilter[] = ['all', ...TASK_STATUSES]

const statusColor: Record<TaskStatus, string> = {
  todo: 'border-yellow-200 bg-yellow-200',
  inProgress: 'border-yellow-200 bg-yellow-200',
  pendingReview: 'border-teal-200 bg-teal-200',
  returned: 'border-warning/40 bg-white text-warning',
  completed: 'border-teal-200 bg-teal-200',
  paused: 'border-line bg-paper-soft text-ink-2',
  cancelled: 'border-line bg-paper-soft text-ink-2',
}

export function TaskStatusTag({ status, chevron = false }: { status: TaskStatus; chevron?: boolean }) {
  return (
    <span className={`inline-flex min-h-6 items-center gap-1 rounded-sm border px-2 text-xs font-semibold whitespace-nowrap ${statusColor[status]}`}>
      {TASK_STATUS_LABELS[status]}{chevron && <ChevronDown size={12} aria-hidden="true" />}
    </span>
  )
}

export function TaskList({ tasks, onOpen, onDelete }: {
  tasks: Task[]
  onOpen: (task: Task) => void
  onDelete?: (task: Task) => void
}) {
  const [filter, setFilter] = useState<TaskFilter>('all')
  const [direction, setDirection] = useState<SortDirection>('asc')
  const [requestedPage, setPage] = useState(1)
  const list = taskList(tasks, filter, direction, requestedPage)
  if (requestedPage !== list.page) setPage(list.page)
  const SortIcon = direction === 'asc' ? ArrowUp : ArrowDown

  return (
    <>
      <div role="group" aria-label="依任務狀態篩選" className="flex flex-wrap gap-2">
        {filters.map(status => (
          <button key={status} type="button" aria-pressed={filter === status}
            onClick={() => { setFilter(status); setPage(1) }}
            className={`inline-flex h-8 items-center gap-2 rounded-sm border px-3 text-sm ${filter === status
              ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:bg-paper-soft'}`}>
            {filterNames[status]} <span className="tabular-nums">{list.counts[status]}</span>
          </button>
        ))}
      </div>
      <div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="任務清單">
        <table className="w-full min-w-[840px] table-fixed border-collapse text-left text-sm">
          <colgroup>
            <col className="w-[13%]" /><col className={onDelete ? 'w-[22%]' : 'w-[30%]'} /><col className="w-[9%]" />
            <col className="w-[15%]" /><col className="w-[18%]" /><col className="w-[15%]" />
            {onDelete && <col className="w-[8%]" />}
          </colgroup>
          <thead className="h-10 bg-paper-soft text-xs font-semibold text-ink-2">
            <tr>
              <th scope="col" className="px-4">狀態</th>
              <th scope="col" className="px-2">任務名稱</th>
              <th scope="col" className="px-2">類型</th>
              <th scope="col" className="px-2">所屬專案</th>
              <th scope="col" className="px-2">負責人</th>
              <th scope="col" className="px-2" aria-sort={direction === 'asc' ? 'ascending' : 'descending'}>
                <button type="button" className="inline-flex min-h-8 items-center gap-1" onClick={() => setDirection(direction === 'asc' ? 'desc' : 'asc')}>
                  截止日 <SortIcon size={13} aria-hidden="true" />
                </button>
              </th>
              {onDelete && <th scope="col" className="px-2">操作</th>}
            </tr>
          </thead>
          <tbody>
            {list.rows.map(task => (
              <tr key={task.id} className="h-12 border-b border-line">
                <td className="px-4">
                  <button type="button" aria-label={`${task.title}的狀態：${TASK_STATUS_LABELS[task.status]}`} onClick={() => onOpen(task)}>
                    <TaskStatusTag status={task.status} chevron />
                  </button>
                </td>
                <td className="px-2 font-semibold wrap-anywhere">
                  <button type="button" className="py-2 text-left hover:underline" onClick={() => onOpen(task)}>{task.title}</button>
                </td>
                <td className="px-2">{TASK_KIND_LABELS[task.kind]}</td>
                <td className="px-2">{projectName(task.projectId) ?? '—'}</td>
                <td className="px-2">{findTaskUser(task.assigneeId)?.name}</td>
                <td className="px-2 font-mono text-[13px] tabular-nums">{taskDeadline(task.deadline)}</td>
                {onDelete && (
                  <td className="px-2">
                    <button type="button" className="grid size-7 place-items-center rounded-sm text-ink-2 hover:bg-paper-soft hover:text-warning"
                      aria-label={`刪除「${task.title}」`} onClick={() => onDelete(task)}>
                      <X size={15} aria-hidden="true" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {list.rows.length === 0 && (
              <tr><td colSpan={onDelete ? 7 : 6} className="h-24 border-b border-line px-4 text-center text-ink-2">目前沒有符合條件的任務。</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span aria-live="polite" className="text-ink-2">共 {list.total} 筆</span>
        <nav aria-label="任務分頁" className="flex flex-wrap items-center gap-1.5">
          <PageButton label="上一頁" disabled={list.page === 1} action={() => setPage(list.page - 1)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </PageButton>
          {Array.from({ length: list.pageCount }, (_, index) => index + 1).map(page => (
            <PageButton key={page} label={`第 ${page} 頁`} current={page === list.page} action={() => setPage(page)}>
              {page}
            </PageButton>
          ))}
          <PageButton label="下一頁" disabled={list.page === list.pageCount} action={() => setPage(list.page + 1)}>
            <ChevronRight size={16} aria-hidden="true" />
          </PageButton>
        </nav>
      </div>
    </>
  )
}

function PageButton({ label, current, disabled, action, children }: {
  label: string
  current?: boolean
  disabled?: boolean
  action: () => void
  children: React.ReactNode
}) {
  return (
    <button type="button" aria-label={label} aria-current={current ? 'page' : undefined}
      disabled={disabled} onClick={action}
      className={`grid size-8 place-items-center rounded-sm border tabular-nums disabled:text-ink-2/40 ${current
        ? 'border-ink bg-ink text-white' : 'border-line bg-white enabled:hover:bg-paper-soft'}`}>
      {children}
    </button>
  )
}
