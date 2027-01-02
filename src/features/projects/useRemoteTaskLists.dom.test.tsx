// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Task } from '../task-dispatch/model'
import { MY_TASKS, useRemoteTaskLists, type RemoteTaskList } from './useRemoteTaskLists'

/* 後端清單換成測試控制的假資料，跨分頁通知換成測試自己觸發 */
const backend = vi.hoisted(() => ({
  calls: [] as (string | undefined)[],
  respond: undefined as unknown as (projectId: string | undefined) => Promise<Task[]>,
  notify: undefined as (() => void) | undefined,
}))
vi.mock('../task-dispatch/taskApi', () => ({
  fetchTasks(projectId: string | undefined) {
    backend.calls.push(projectId)
    return backend.respond(projectId)
  },
}))
vi.mock('../task-dispatch/indexedTaskStorage', () => ({
  subscribeToTaskChanges(onChange: () => void) {
    backend.notify = onChange
    return () => (backend.notify = undefined)
  },
}))

const task = (id: string, projectId: string | null) => ({ id, projectId, status: 'todo' }) as Task
const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))

let root: Root
let read: (key: string) => RemoteTaskList
function Probe({ keys, userId, onRead }: { keys: string[]; userId: number; onRead: (next: typeof read) => void }) {
  onRead(useRemoteTaskLists(keys, userId))
  return null
}
async function render(keys: string[], userId = 1) {
  await act(async () => root.render(<Probe keys={keys} userId={userId} onRead={(next) => (read = next)} />))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_API_BASE_URL', 'https://example.test')
  backend.calls = []
  backend.respond = (projectId) => Promise.resolve([task('t-' + (projectId ?? 'mine'), projectId ?? null)])
  root = createRoot(document.createElement('div'))
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('每個專案各讀一次清單，MY_TASKS 讀不帶專案的清單；讀到之前是 undefined', async () => {
  const answer = backend.respond
  const waiting: (() => void)[] = []
  backend.respond = (projectId) => new Promise((resolve) => waiting.push(() => resolve(answer(projectId))))
  await render(['7', MY_TASKS, '7'])
  expect(read('7')).toBeUndefined()
  await act(async () => waiting.forEach((release) => release()))
  await settle()
  expect(backend.calls.sort()).toEqual(['7', undefined])
  expect(read('7')).toEqual([task('t-7', '7')])
  expect(read(MY_TASKS)).toEqual([task('t-mine', null)])

  // 父元件重新算出內容相同的陣列，不重新讀取
  await render([MY_TASKS, '7'])
  await settle()
  expect(backend.calls).toHaveLength(2)
})

it('從來沒讀到的清單標成 error；之後重新讀取失敗時保留舊資料', async () => {
  backend.respond = (projectId) => (projectId === '8' ? Promise.reject(new Error('offline')) : Promise.resolve([task('t-7', '7')]))
  await render(['7', '8'])
  await settle()
  expect(read('7')).toEqual([task('t-7', '7')])
  expect(read('8')).toBe('error')

  backend.respond = () => Promise.reject(new Error('offline'))
  await act(async () => window.dispatchEvent(new Event('focus')))
  await settle()
  expect(read('7')).toEqual([task('t-7', '7')])
})

it('切回分頁或其他分頁改了任務時重新讀取', async () => {
  await render(['7'])
  await settle()
  backend.respond = () => Promise.resolve([task('t-7', '7'), task('t-new', '7')])
  await act(async () => window.dispatchEvent(new Event('focus')))
  await settle()
  expect(read('7')).toHaveLength(2)

  backend.respond = () => Promise.resolve([])
  await act(async () => backend.notify?.())
  await settle()
  expect(read('7')).toEqual([])
  expect(backend.calls).toHaveLength(3)
})

it('換了登入者時不沿用上一位的清單', async () => {
  await render(['7'], 1)
  await settle()
  let release!: () => void
  backend.respond = () => new Promise((resolve) => (release = () => resolve([])))
  await render(['7'], 2)
  expect(read('7')).toBeUndefined()
  await act(async () => release())
  await settle()
  expect(read('7')).toEqual([])
})

it('示範模式不發請求', async () => {
  vi.stubEnv('VITE_API_BASE_URL', '')
  await render(['7', MY_TASKS])
  await settle()
  expect(backend.calls).toEqual([])
  expect(read('7')).toBeUndefined()
})
