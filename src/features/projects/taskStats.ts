import type { Task } from '../task-dispatch/model.ts'

/** 專案卡上的任務統計 */
export interface ProjectTaskStats {
  /** 進行中：狀態不是「已完成」也不是「已取消」（待執行、進行中、待審核、退回修改、暫停） */
  active: number
  /** 已完成 */
  completed: number
  /** 進度條百分比（0～100 的整數）：已完成 ÷（進行中＋已完成）；沒有任務時是 0。已取消的任務不計 */
  progress: number
}

type StatsTask = Pick<Task, 'projectId' | 'status'>

/** 某個專案的任務統計；以傳入的全部任務計算，不套用「誰看得到任務」的規則（卡片只顯示數量） */
export function projectTaskStats(tasks: readonly StatsTask[], projectId: string): ProjectTaskStats {
  let active = 0
  let completed = 0
  for (const task of tasks) {
    if (task.projectId !== projectId || task.status === 'cancelled') continue
    if (task.status === 'completed') completed += 1
    else active += 1
  }
  const total = active + completed
  return { active, completed, progress: total === 0 ? 0 : Math.round((completed / total) * 100) }
}

/** 任務資料還在讀取或讀不到（唯讀）時不拿來統計，卡片顯示 0 */
export function readableTasks(state: { readOnly: boolean; snapshot: { tasks: readonly Task[] } }): readonly Task[] {
  return state.readOnly ? [] : state.snapshot.tasks
}
