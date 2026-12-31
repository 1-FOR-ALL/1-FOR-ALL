import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { Pagination } from '../../components/ui/Pagination'
import { findTaskUser, projectName, taskLocked } from './directory'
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

export function TaskStatusTag({ status }: { status: TaskStatus }) {
  return (
    <span
      className={`inline-flex min-h-6 items-center rounded-sm border px-2 text-xs font-semibold whitespace-nowrap ${statusColor[status]}`}
    >
      {TASK_STATUS_LABELS[status]}
    </span>
  )
}

export function TaskList({
  tasks,
  onOpen,
  onDelete,
  deletable,
  actions,
  projectLabel,
  hideStatusFilters = false,
}: {
  tasks: Task[]
  onOpen: (task: Task) => void
  onDelete?: (task: Task) => void
  /** 這一筆能不能刪除（例如指派給主管的任務只有專案擁有者能刪）；不傳時每一筆都可以 */
  deletable?: (task: Task) => boolean
  /** 查不到專案名稱（已封存）時改顯示這個；只有專案頁會傳 */
  projectLabel?: string
  hideStatusFilters?: boolean
  /** 放在篩選鈕同一排右邊的按鈕（專案頁的任務分頁把「新增任務」放這裡） */
  actions?: ReactNode
}) {
  const [filter, setFilter] = useState<TaskFilter>('all')
  const [direction, setDirection] = useState<SortDirection>('asc')
  const [requestedPage, setPage] = useState(1)
  const list = taskList(tasks, filter, direction, requestedPage)
  if (requestedPage !== list.page) setPage(list.page)
  const SortIcon = direction === 'asc' ? ArrowUp : ArrowDown

  return (
    <>
      {(!hideStatusFilters || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!hideStatusFilters && (
            <div role="group" aria-label="依任務狀態篩選" className="flex flex-wrap gap-2">
              {filters.map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={filter === status}
                  onClick={() => {
                    setFilter(status)
                    setPage(1)
                  }}
                  className={`inline-flex h-8 items-center gap-2 rounded-sm border px-3 text-sm ${
                    filter === status ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:bg-paper-soft'
                  }`}
                >
                  {filterNames[status]} <span className="tabular-nums">{list.counts[status]}</span>
                </button>
              ))}
            </div>
          )}
          {actions}
        </div>
      )}
      <div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="任務清單">
        <table className="w-full min-w-[840px] table-fixed border-collapse text-left text-sm">
          <colgroup>
            <col className="w-[13%]" />
            <col className={onDelete ? 'w-[22%]' : 'w-[30%]'} />
            <col className="w-[9%]" />
            <col className="w-[15%]" />
            <col className="w-[18%]" />
            <col className="w-[15%]" />
            {onDelete && <col className="w-[8%]" />}
          </colgroup>
          <thead className="h-10 bg-paper-soft text-xs font-semibold text-ink-2">
            <tr>
              <th scope="col" className="px-4">
                狀態
              </th>
              <th scope="col" className="px-2">
                任務名稱
              </th>
              <th scope="col" className="px-2">
                類型
              </th>
              <th scope="col" className="px-2">
                所屬專案
              </th>
              <th scope="col" className="px-2">
                負責人
              </th>
              <th scope="col" className="px-2" aria-sort={direction === 'asc' ? 'ascending' : 'descending'}>
                <button
                  type="button"
                  className="inline-flex min-h-8 items-center gap-1"
                  onClick={() => setDirection(direction === 'asc' ? 'desc' : 'asc')}
                >
                  截止日 <SortIcon size={13} aria-hidden="true" />
                </button>
              </th>
              {onDelete && (
                <th scope="col" className="px-2">
                  刪除
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {list.rows.map((task) => (
              <tr key={task.id} className="h-12 border-b border-line">
                <td className="px-4">
                  <button type="button" aria-label={`${task.title}的狀態：${TASK_STATUS_LABELS[task.status]}`} onClick={() => onOpen(task)}>
                    <TaskStatusTag status={task.status} />
                  </button>
                </td>
                <td className="px-2 font-semibold wrap-anywhere">
                  <button type="button" className="py-2 text-left hover:underline" onClick={() => onOpen(task)}>
                    {task.title}
                  </button>
                </td>
                <td className="px-2">{TASK_KIND_LABELS[task.kind]}</td>
                <td className="px-2">
                  {(task.remote ? task.remote.projectName : projectName(task.projectId)) ?? (task.projectId && projectLabel) ?? '—'}
                </td>
                <td className="px-2">{task.remote?.assigneeName ?? findTaskUser(task.assigneeId)?.name}</td>
                <td className="px-2 font-mono text-[13px] tabular-nums">{taskDeadline(task.deadline)}</td>
                {onDelete && (
                  <td className="px-2">
                    {/* 專案已封存的任務只能檢視，不能刪除 */}
                    {!taskLocked(task) && (deletable?.(task) ?? true) && (
                      <button
                        type="button"
                        className="grid size-7 place-items-center rounded-sm text-ink-2 hover:bg-paper-soft hover:text-warning"
                        aria-label={`刪除「${task.title}」`}
                        onClick={() => onDelete(task)}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {list.rows.length === 0 && (
              <tr>
                <td colSpan={onDelete ? 7 : 6} className="h-24 border-b border-line px-4 text-center text-ink-2">
                  目前沒有符合條件的任務。
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm [&_nav]:flex-wrap">
        <span aria-live="polite" className="text-ink-2">
          共 {list.total} 筆
        </span>
        <Pagination page={list.page} pageCount={list.pageCount} onChange={setPage} />
      </div>
    </>
  )
}
