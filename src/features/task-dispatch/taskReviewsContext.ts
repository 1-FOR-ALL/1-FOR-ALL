import { createContext, useContext } from 'react'
import type { Task } from './model'

interface TaskReviews {
  tasks: readonly Task[]
  pendingReviews: readonly Task[]
  taskNotice?: string
  remote: boolean
}

export const TaskReviewsContext = createContext<TaskReviews>({ tasks: [], pendingReviews: [], remote: false })

export function useTaskReviews() {
  return useContext(TaskReviewsContext)
}
