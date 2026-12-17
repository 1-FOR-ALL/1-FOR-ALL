// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { demoTaskSnapshot } from '../task-dispatch/demo'
import type { StoredTasks } from '../task-dispatch/storage'
import { projectTaskStats } from './taskStats'
import { useTaskStats } from './useTaskStats'

/*
 * 把任務派發的存檔換成記憶體裡的一份，跨分頁通知換成測試自己觸發：
 * 「另一個分頁」＝直接改存檔，再呼叫訂閱時收到的函式。
 */
const tabs = vi.hoisted(() => ({
  entry: null as unknown,
  notify: undefined as (() => void) | undefined,
  unsubscribed: 0,
}))

vi.mock('../task-dispatch/indexedTaskStorage', () => ({
  indexedTaskStorage: { read: async () => tabs.entry, write: async () => false },
  subscribeToTaskChanges(onChange: () => void) {
    tabs.notify = onChange
    return () => {
      tabs.unsubscribed += 1
      tabs.notify = undefined
    }
  },
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

// 回歸測試（PR #33 審查意見）：另一個分頁完成任務後，開著的專案工作台不用重新整理就更新統計
it('收到其他分頁的任務變更通知後重新讀取統計，卸載時取消訂閱', async () => {
  const before = demoTaskSnapshot()
  // 挑一筆直接改成「已完成」仍符合存檔格式的進行中任務（待審核、退回修改另有欄位要一起改）
  const settled: readonly string[] = ['completed', 'cancelled', 'pendingReview', 'returned']
  const target = before.tasks.find((task) => task.projectId && !settled.includes(task.status))!
  const projectId = target.projectId!
  tabs.entry = { revision: 'r1', snapshot: before } satisfies StoredTasks

  let stats = projectTaskStats([], projectId)
  function Probe() {
    stats = projectTaskStats(useTaskStats(), projectId)
    return null
  }
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(<Probe />))
  await settle()
  const first = stats
  expect(first.active).toBeGreaterThan(0)

  // 另一個分頁把這筆任務改成已完成；還沒收到通知時畫面不變
  const after = { ...before, tasks: before.tasks.map((task) => (task.id === target.id ? { ...task, status: 'completed' as const } : task)) }
  tabs.entry = { revision: 'r2', snapshot: after } satisfies StoredTasks
  await settle()
  expect(stats).toEqual(first)

  expect(tabs.notify).toBeTypeOf('function')
  await act(async () => tabs.notify!())
  await settle()
  expect(stats.active).toBe(first.active - 1)
  expect(stats.completed).toBe(first.completed + 1)
  expect(stats.progress).toBeGreaterThan(first.progress)

  act(() => root.unmount())
  expect(tabs.unsubscribed).toBe(1)
})
