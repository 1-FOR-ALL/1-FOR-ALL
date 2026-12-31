import { ListTodo } from 'lucide-react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { EmptyState } from '../../../components/ui/EmptyState'
import { TaskDispatchPage } from '../../task-dispatch/TaskDispatchPage'
import { canSeeProjectTasks } from '../access'
import { useProjectPage } from './projectPageContext'

/**
 * 專案頁的任務分頁：放任務派發的畫面，只列出這個專案的任務。
 * 成員和管理員都看得到這個專案的全部任務；能做什麼照任務派發的規則（管理的人編輯、負責人執行、其他人只能查看）。
 * 後端模式下任務派發會用這個專案的 id 讀 `GET /api/tasks?project_id=`，資料在後端。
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
