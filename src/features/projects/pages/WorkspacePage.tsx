import { FolderKanban, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { FilterButton } from '../../../components/ui/FilterButton'
import { Select } from '../../../components/ui/Select'
import { TextField } from '../../../components/ui/TextField'
import { canCreateProject, canSeeHistory, canSeeProject, localToday } from '../access'
import { NewProjectDialog } from '../components/NewProjectDialog'
import { SectionTitle } from '../components/parts'
import { ProjectCard } from '../components/ProjectCard'
import { ProjectsStatusScreen } from '../components/ProjectsStatus'
import { useAllProjects, useProjectsStatus, useUnconfirmedCreate } from '../hooks'
import { setUnconfirmedCreate } from '../sync'
import { phaseFilters, sortOptions, workspaceView, type PhaseFilter, type ProjectSort } from '../listing'
import { HISTORY_PATH } from '../paths'
import { projectTaskStats } from '../taskStats'
import { useRemoteTaskLists } from '../useRemoteTaskLists'
import { useTaskStats } from '../useTaskStats'
import { isRemoteMode } from '../mode'

/** 專案工作台（設計稿「2. 專案工作台」）：篩選、排序、搜尋，依「進行中」「已結束」分組顯示專案卡 */
export function WorkspacePage() {
  const { currentUser } = useCurrentUser()
  const projects = useAllProjects()
  const tasks = useTaskStats()
  // 後端模式改讀每個專案的任務清單（和專案頁任務分頁同一份），示範模式沿用本機存檔
  const remote = isRemoteMode()
  const remoteTasks = useRemoteTaskLists(
    projects.filter((project) => canSeeProject(currentUser, project)).map((project) => project.id),
    currentUser.id,
  )
  function statsFor(projectId: string) {
    if (!remote) return projectTaskStats(tasks, projectId)
    const list = remoteTasks(projectId)
    if (list === undefined || list === 'error') return list ?? 'loading'
    return projectTaskStats(list, projectId)
  }
  const [filter, setFilter] = useState<PhaseFilter>('all')
  const [sort, setSort] = useState<ProjectSort>('updated')
  const [keyword, setKeyword] = useState('')
  const [creating, setCreating] = useState(false)
  const view = workspaceView(projects, currentUser, { filter, sort, keyword }, localToday())
  const canCreate = canCreateProject(currentUser)
  const createButton = (label: string) => <Button onClick={() => setCreating(true)}>{label}</Button>
  const status = useProjectsStatus()
  const unconfirmed = useUnconfirmedCreate()

  if (status !== 'ready') {
    return (
      <section className="flex flex-col gap-6 p-8" aria-label="專案工作台">
        <ProjectsStatusScreen status={status} />
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-6 p-8" aria-label="專案工作台">
      {unconfirmed && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded bg-paper-soft px-3 py-2 text-[13px] leading-5 text-ink-2"
        >
          剛才取消的新增專案可能已經送出，無法確認有沒有建立。請先確認下方有沒有這個專案，再決定要不要重新新增。
          <button type="button" className="font-bold text-ink underline" onClick={() => setUnconfirmedCreate(false)}>
            知道了
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div role="group" aria-label="依階段篩選" className="flex gap-2">
          {phaseFilters.map((option) => (
            <FilterButton key={option.value} selected={filter === option.value} onClick={() => setFilter(option.value)}>
              {option.label}
            </FilterButton>
          ))}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Select aria-label="排序" value={sort} options={sortOptions} onChange={setSort} />
          <div className="relative w-70">
            <TextField
              aria-label="搜尋專案名稱"
              placeholder="搜尋專案名稱"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              inputClassName="pr-6"
            />
            <Search className="pointer-events-none absolute top-2.5 right-3 size-4 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
          </div>
          {canSeeHistory(currentUser) && (
            <Link
              to={HISTORY_PATH}
              className="inline-flex h-9 shrink-0 items-center rounded border border-ink bg-white px-3 text-[15px] font-bold text-ink hover:bg-paper-soft"
            >
              歷史專案
            </Link>
          )}
          {canCreate && createButton('＋ 新增專案')}
        </div>
      </div>

      {view.visibleCount === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="還沒有任何專案"
          description={canCreate ? '建立第一個專案，開始管理任務與成員' : '被加入專案後，專案會顯示在這裡'}
          action={canCreate ? createButton('＋ 建立第一個專案') : undefined}
        />
      ) : view.shownCount === 0 ? (
        <EmptyState icon={Search} title="沒有符合條件的專案" description="請調整搜尋文字或篩選條件" />
      ) : (
        view.groups.map(
          (group) =>
            group.projects.length > 0 && (
              <div key={group.phase} className="flex flex-col gap-4">
                <SectionTitle>{group.title}</SectionTitle>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-6">
                  {group.projects.map((project) => (
                    <li key={project.id}>
                      <ProjectCard project={project} stats={statsFor(project.id)} />
                    </li>
                  ))}
                </ul>
              </div>
            ),
        )
      )}

      {creating && <NewProjectDialog user={currentUser} onClose={() => setCreating(false)} />}
    </section>
  )
}
