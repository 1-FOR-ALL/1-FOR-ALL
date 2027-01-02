import type { ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useProjects } from '../projects/api'
import { isRemoteMode } from '../projects/mode'
import { MY_TASKS, useRemoteTaskListStates } from '../projects/useRemoteTaskLists'
import { useTaskStats } from '../projects/useTaskStats'
import { pendingTaskReviews } from './projectScope'
import { TaskReviewsContext } from './taskReviewsContext'

type Props = { children: ReactNode }

export function TaskReviewsProvider({ children }: Props) {
  return isRemoteMode() ? <RemoteReviews>{children}</RemoteReviews> : <DemoReviews>{children}</DemoReviews>
}

function DemoReviews({ children }: Props) {
  const { currentUser } = useCurrentUser()
  const tasks = useTaskStats()
  // 封存或復原專案時，同步更新首頁與側欄可審核的成果。
  useProjects()
  const pendingReviews = pendingTaskReviews(tasks, currentUser.id)
  const pendingReviewCount = pendingReviews.length
  return (
    <TaskReviewsContext.Provider value={{ tasks, pendingReviews, pendingReviewCount, remote: false }}>{children}</TaskReviewsContext.Provider>
  )
}

function RemoteReviews({ children }: Props) {
  const { currentUser } = useCurrentUser()
  const lists = useRemoteTaskListStates([MY_TASKS], currentUser.id)
  const list = lists(MY_TASKS)
  const tasks = list?.tasks ?? []
  let taskNotice: string | undefined
  if (list?.status === 'error') {
    taskNotice = list.tasks ? '任務成果更新失敗，資料可能已過期' : '任務成果暫時無法讀取'
  } else if (!list?.tasks) {
    taskNotice = '任務成果讀取中'
  }
  const pendingReviews = pendingTaskReviews(tasks, currentUser.id)
  const pendingReviewCount = list?.status === 'ready' ? pendingReviews.length : 0
  return (
    <TaskReviewsContext.Provider value={{ tasks, pendingReviews, pendingReviewCount, taskNotice, remote: true }}>
      {children}
    </TaskReviewsContext.Provider>
  )
}
