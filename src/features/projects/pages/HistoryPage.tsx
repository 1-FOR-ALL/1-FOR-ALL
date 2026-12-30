import { Archive, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { TextField } from '../../../components/ui/TextField'
import { departmentLabels } from '../../../types'
import { canSeeHistory, isArchived } from '../access'
import { Dialog } from '../components/ModalDialog'
import { projectActions } from '../actions'
import { ErrorNotice } from '../components/parts'
import { ProjectsStatusScreen } from '../components/ProjectsStatus'
import { useAllProjects, useArchivedStatus, useCancellableWrite, useProjectsStatus } from '../hooks'
import { usePeople, userName } from '../people'
import { archivedProjects, formatLocalDate, formatPeriod } from '../listing'
import { PROJECTS_PATH, projectSectionPath } from '../paths'
import type { Project } from '../types'

type Overlay = { kind: 'restore' | 'delete'; project: Project } | { kind: 'done'; title: string } | null

const columns = 'grid min-w-[920px] grid-cols-[minmax(160px,3fr)_96px_minmax(200px,3fr)_96px_112px_104px] items-center gap-6 px-4'

/** 歷史專案（設計稿 4 系列）：只有管理員能進；列出已封存的專案，可以復原或永久刪除 */
export function HistoryPage() {
  const { currentUser } = useCurrentUser()
  const projects = useAllProjects()
  const [keyword, setKeyword] = useState('')
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const write = useCancellableWrite()
  const projectsStatus = useProjectsStatus()
  const archivedStatus = useArchivedStatus()
  // 這一頁看已封存清單自己的狀態：未封存的清單斷線或還沒回來，不影響已經讀到的歷史專案。
  // 只有後端說整個模組沒有權限時，才跟著顯示沒有權限
  const status = projectsStatus === 'denied' ? 'denied' : archivedStatus
  // 確認視窗開著的時候這一頁不能用了（沒有權限、要重新讀取）：關掉視窗，之後恢復也要重新點一次才能送出
  if (status !== 'ready' && overlay !== null && overlay.kind !== 'done' && !busy) setOverlay(null)
  // 通訊錄讀到之後重新顯示封存者的姓名
  usePeople()

  if (!canSeeHistory(currentUser)) return <Navigate to={PROJECTS_PATH} replace />
  if (status !== 'ready') {
    return (
      <section className="flex flex-col gap-6 p-8" aria-label="歷史專案">
        <ProjectsStatusScreen status={status} />
      </section>
    )
  }

  // 確認視窗開著的時候，這個專案被別人復原或刪除了：留著視窗說明原因，不能再送出
  const gone =
    overlay !== null && overlay.kind !== 'done' && !projects.some((project) => project.id === overlay.project.id && isArchived(project))
  const goneNotice = gone && !busy && <ErrorNotice>這個專案已經不在封存狀態，請關閉後重新確認</ErrorNotice>
  const total = archivedProjects(projects, '').length
  const rows = archivedProjects(projects, keyword)

  async function confirm(kind: 'restore' | 'delete', project: Project) {
    const actions = projectActions()
    const signal = write.start()
    setBusy(true)
    const result = await (kind === 'restore'
      ? actions.restore(currentUser, project.id, { signal })
      : actions.remove(currentUser, project.id, { signal }))
    if (!result.ok && result.cancelled) return
    setBusy(false)
    if (result.ok) {
      setFailure('')
      return setOverlay({ kind: 'done', title: kind === 'restore' ? '✓ 專案已復原' : '✓ 專案已刪除' })
    }
    setOverlay(null)
    setFailure(result.error)
  }

  // 等待後端回應時關掉對話框＝取消這次請求
  const close = () => {
    write.cancel()
    setBusy(false)
    setOverlay(null)
  }

  return (
    <section className="flex flex-col gap-6 p-8" aria-label="歷史專案">
      <header className="flex flex-col items-start gap-1">
        <Link to={PROJECTS_PATH} className="text-[13px] leading-5 text-teal-600 hover:underline">
          ‹ 專案工作台
        </Link>
        <h1 className="mt-1 text-[28px] leading-9 font-black text-ink">歷史專案</h1>
        <p className="mt-1 text-[13px] leading-5 text-ink-2">
          已封存的專案只有管理者看得到。復原後回到專案工作台；刪除後專案與其任務、檔案連結都無法復原。
        </p>
      </header>
      {failure && <ErrorNotice>{failure}</ErrorNotice>}
      {total === 0 ? (
        <EmptyState icon={Archive} title="沒有已封存的專案" description="封存的專案會顯示在這裡" />
      ) : (
        <>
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
          {/* 視窗較窄時表格可以左右捲動，期間不會被截斷 */}
          <div role="table" aria-label="已封存的專案" className="flex flex-col overflow-x-auto">
            <div role="row" className={`${columns} h-10 bg-paper-soft text-[12px] leading-4 font-bold text-ink-2`}>
              <span role="columnheader">專案名稱</span>
              <span role="columnheader">隸屬部門</span>
              <span role="columnheader">期間</span>
              <span role="columnheader">封存者</span>
              <span role="columnheader">封存日期</span>
              <span role="columnheader">操作</span>
            </div>
            {rows.map((project) => (
              <div key={project.id} role="row" className={`${columns} h-12 border-b border-line text-[15px] leading-6 text-ink`}>
                <span role="cell" className="truncate">
                  <Link to={projectSectionPath(project.id, 'tasks')} className="hover:underline" title="查看這個專案的任務">
                    {project.name}
                  </Link>
                </span>
                <span role="cell">{departmentLabels[project.department]}</span>
                <span role="cell" className="truncate font-mono text-[13px] leading-5 font-medium">
                  {formatPeriod(project)}
                </span>
                <span role="cell" className="truncate">
                  {userName(project.archivedBy)}
                </span>
                <span role="cell" className="font-mono text-[13px] leading-5 font-medium">
                  {formatLocalDate(project.archivedAt ?? '')}
                </span>
                <span role="cell" className="flex items-center gap-1">
                  <button
                    type="button"
                    className="text-teal-600 hover:underline"
                    aria-label={`復原「${project.name}」`}
                    onClick={() => setOverlay({ kind: 'restore', project })}
                  >
                    復原
                  </button>
                  <span className="text-line" aria-hidden="true">
                    ｜
                  </span>
                  <button
                    type="button"
                    className="text-warning hover:underline"
                    aria-label={`刪除「${project.name}」`}
                    onClick={() => setOverlay({ kind: 'delete', project })}
                  >
                    刪除
                  </button>
                </span>
              </div>
            ))}
            {rows.length === 0 && (
              <p className="border-b border-line py-8 text-center text-[15px] leading-6 text-ink-2">沒有符合條件的專案</p>
            )}
          </div>
          <p className="text-[13px] leading-5 text-ink-2">共 {total} 個已封存專案</p>
        </>
      )}

      {overlay?.kind === 'restore' && (
        <Dialog
          title="復原專案？"
          onClose={close}
          actions={
            <>
              <Button variant="secondary" onClick={close}>
                取消
              </Button>
              <Button disabled={busy || gone} onClick={() => confirm('restore', overlay.project)}>
                {busy ? '復原中…' : '復原'}
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">「{overlay.project.name}」復原後會回到專案工作台，原本的成員可以再次存取。</p>
          {goneNotice}
        </Dialog>
      )}
      {overlay?.kind === 'delete' && (
        <Dialog
          title="永久刪除專案？"
          onClose={close}
          actions={
            <>
              <Button variant="secondary" onClick={close}>
                取消
              </Button>
              <Button variant="danger" disabled={busy || gone} onClick={() => confirm('delete', overlay.project)}>
                {busy ? '刪除中…' : '永久刪除'}
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">「{overlay.project.name}」刪除後無法復原，專案與其任務、檔案的連結都會失效。</p>
          {goneNotice}
        </Dialog>
      )}
      {overlay?.kind === 'done' && <Dialog title={overlay.title} onClose={close} actions={<Button onClick={close}>確定</Button>} />}
    </section>
  )
}
