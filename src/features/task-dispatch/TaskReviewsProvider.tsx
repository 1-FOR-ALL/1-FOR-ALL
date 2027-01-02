import type { ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useProjects } from '../projects/api'
import { isRemoteMode } from '../projects/mode'
import { MY_TASKS, useRemoteTaskLists } from '../projects/useRemoteTaskLists'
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
  return <TaskReviewsContext.Provider value={{ tasks, pendingReviews, remote: false }}>{children}</TaskReviewsContext.Provider>
}

function RemoteReviews({ children }: Props) {
  const { currentUser } = useCurrentUser()
  const lists = useRemoteTaskLists([MY_TASKS], currentUser.id, { keepPrevious: false })
  const remoteList = lists(MY_TASKS)
  const tasks = Array.isArray(remoteList) ? remoteList : []
  const taskNotice = !Array.isArray(remoteList) ? `任務成果${remoteList === 'error' ? '暫時無法讀取' : '讀取中'}` : undefined
  const pendingReviews = pendingTaskReviews(tasks, currentUser.id)
  return <TaskReviewsContext.Provider value={{ tasks, pendingReviews, taskNotice, remote: true }}>{children}</TaskReviewsContext.Provider>
}
