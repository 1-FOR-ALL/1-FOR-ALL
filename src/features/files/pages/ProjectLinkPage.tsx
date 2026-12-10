import { FolderKanban } from 'lucide-react'
import { useParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { demoProjects } from '../domain/demoData'
import { homeHref } from '../routes'
import { useFilesTabs } from '../tabs/useFilesTabs'

/** 專案管理等待頁：專案卡片之後會連到專案管理；專案管理完成前先顯示說明 */
export function ProjectLinkPage() {
  const { projectId = '' } = useParams()
  const { leave } = useFilesTabs()
  const project = demoProjects.find((candidate) => candidate.id === projectId)
  const back = (
    <Button variant="secondary" onClick={() => leave(homeHref({ area: 'project' }))}>
      回到專案清單
    </Button>
  )
  return (
    <section className="flex flex-col gap-6 p-8">
      {project ? (
        <>
          <h1 className="text-[28px] leading-9 font-black text-ink">{project.name}</h1>
          <EmptyState icon={FolderKanban} title="此專案將連接專案管理，待專案管理完成後進行連接。" action={back} />
        </>
      ) : (
        <EmptyState title="找不到此專案" action={back} />
      )}
    </section>
  )
}
