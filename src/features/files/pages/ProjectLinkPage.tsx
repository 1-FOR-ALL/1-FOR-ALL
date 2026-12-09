import { useEffect } from 'react'
import { useParams } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { projectPath } from '../../projects/api'
import { useFileProjects } from '../domain/projects'
import { homeHref } from '../routes'
import { useFilesTabs } from '../tabs/useFilesTabs'

/**
 * 舊的專案連結（/files/projects/:id）：轉到專案管理的專案頁「檔案」分頁，並關掉這個頁籤。
 * 專案看不到、已封存或不存在時顯示「找不到此專案」，不區分原因。
 */
export function ProjectLinkPage() {
  const { projectId = '' } = useParams()
  const { currentUser } = useCurrentUser()
  const { leave } = useFilesTabs()
  const found = useFileProjects(currentUser).some((candidate) => candidate.id === projectId)

  useEffect(() => {
    if (found) leave(`${projectPath(projectId)}/files`, { replace: true })
  }, [found, projectId, leave])

  if (found) return null
  return (
    <section className="flex flex-col gap-6 p-8">
      <EmptyState
        title="找不到此專案"
        action={
          <Button variant="secondary" onClick={() => leave(homeHref({ area: 'project' }))}>
            回到專案清單
          </Button>
        }
      />
    </section>
  )
}
