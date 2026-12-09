import { FolderKanban, Link2 } from 'lucide-react'
import { Navigate, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { ContentTabs } from '../../../components/ui/ContentTabs'
import { EmptyState } from '../../../components/ui/EmptyState'
import { StatusTag } from '../../../components/ui/StatusTag'
import { departmentLabels } from '../../../types'
import { canManageProject, canSeeProject } from '../access'
import { useAllProjects } from '../hooks'
import { formatPeriod } from '../listing'
import { PROJECTS_PATH, projectSectionPath, type ProjectSection } from '../paths'
import type { ProjectsLayoutContext } from '../ProjectsLayout'
import type { ProjectPageContext } from './projectPageContext'

const sectionLabels: Record<ProjectSection, string> = { tasks: '任務', files: '檔案', settings: '設定', members: '成員' }

/**
 * 專案頁（設計稿「3. 特定專案頁面」的外框）：標題、部門標籤、描述、期間和內容頁籤。
 * 專案不存在、已封存或使用者看不到時顯示「找不到這個專案」。
 */
export function ProjectPage() {
  const { id = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const projects = useAllProjects()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { keepTab } = useOutletContext<ProjectsLayoutContext>()
  const project = projects.find((candidate) => candidate.id === id)

  if (!project || !canSeeProject(currentUser, project)) {
    return (
      <EmptyState
        icon={FolderKanban}
        title="找不到這個專案"
        description="專案可能已被封存、刪除，或您不是這個專案的成員"
        action={
          <Button variant="secondary" onClick={() => navigate(PROJECTS_PATH)}>
            返回專案工作台
          </Button>
        }
      />
    )
  }

  const canManage = canManageProject(currentUser, project)
  const sections: ProjectSection[] = canManage ? ['tasks', 'files', 'settings', 'members'] : ['tasks', 'files', 'members']
  const section = (pathname.split('/')[3] ?? 'tasks') as ProjectSection

  return (
    <section className="flex max-w-[1208px] flex-col gap-6 p-8" aria-label={project.name}>
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-[28px] leading-9 font-black text-ink">{project.name}</h1>
          <StatusTag type="範圍">{departmentLabels[project.department]}</StatusTag>
        </div>
        {project.description && <p className="mt-1 text-[15px] leading-6 text-ink-2">{project.description}</p>}
        <p className="font-mono text-[13px] leading-5 font-medium text-ink-2">{formatPeriod(project)}</p>
      </header>
      <ContentTabs
        label="專案內容"
        tabs={sections.map((value) => ({ value, label: sectionLabels[value] }))}
        value={section}
        onChange={(value) => navigate(projectSectionPath(project.id, value))}
      />
      <Outlet context={{ project, canManage, keepTab } satisfies ProjectPageContext} />
    </section>
  )
}

/** /projects/:id → /projects/:id/tasks */
export function ProjectIndexRedirect() {
  return <Navigate to="tasks" replace />
}

/** 任務、檔案分頁：這次先顯示待連接的說明，之後由任務派發、檔案管理串接 */
export function PendingSection({ kind }: { kind: 'tasks' | 'files' }) {
  const source = kind === 'tasks' ? '任務派發' : '檔案管理'
  return (
    <EmptyState
      icon={Link2}
      title={`${sectionLabels[kind]}分頁待連接`}
      description={`之後更新會串接任務派發和檔案管理；${source}完成後，這裡會顯示這個專案的${sectionLabels[kind]}。`}
    />
  )
}
