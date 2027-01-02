import { createContext, useContext } from 'react'
import type { Task } from './model'

interface TaskReviews {
  tasks: readonly Task[]
  // 保留舊清單的待審項目，避免更新期間誤列到首頁進度追蹤。
  pendingReviews: readonly Task[]
  pendingReviewCount: number
  taskNotice?: string
  remote: boolean
}

export const TaskReviewsContext = createContext<TaskReviews>({ tasks: [], pendingReviews: [], pendingReviewCount: 0, remote: false })

export function useTaskReviews() {
  return useContext(TaskReviewsContext)
}
