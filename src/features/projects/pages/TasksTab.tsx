import { ListTodo } from 'lucide-react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { EmptyState } from '../../../components/ui/EmptyState'
import { TaskDispatchPage } from '../../task-dispatch/TaskDispatchPage'
import { canSeeProjectTasks } from '../access'
import { useProjectPage } from './projectPageContext'

/**
 * 專案頁的任務分頁：放任務派發的畫面，只列出這個專案的任務。
 * 主管、員工看得到哪些任務照任務派發的規則；管理員看得到全部（只能查看）；其他人顯示說明。
 */
export function TasksTab() {
  const { project } = useProjectPage()
  const { currentUser } = useCurrentUser()
  if (!canSeeProjectTasks(currentUser, project)) {
    return <EmptyState icon={ListTodo} title="任務只開放管理員、專案所屬部門的主管和被指派的員工查看" />
  }
  // key：切換專案時重新建立，避免上一個專案開著的對話框留下來
  return <TaskDispatchPage key={project.id} projectId={project.id} projectLabel={project.name} />
}
