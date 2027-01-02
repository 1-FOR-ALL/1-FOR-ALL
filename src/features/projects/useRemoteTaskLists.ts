import { useEffect, useState } from 'react'
import { subscribeToTaskChanges } from '../task-dispatch/indexedTaskStorage'
import type { Task } from '../task-dispatch/model'
import { fetchTasks } from '../task-dispatch/taskApi'
import { isRemoteMode } from './mode'

/** 不帶專案的「我的任務清單」（GET /api/tasks），和交辦任務頁讀的是同一份 */
export const MY_TASKS = ''

/** 某份清單的讀取結果：還沒讀到是 undefined，讀取失敗且無可用資料是 'error' */
export type RemoteTaskList = readonly Task[] | 'error' | undefined

interface Lists {
  userId: number
  lists: ReadonlyMap<string, readonly Task[] | 'error'>
}

/**
 * 後端模式下讀取任務清單，給首頁與專案卡統計用。keys 是專案 id，MY_TASKS 是不帶專案的清單。
 * 和交辦任務頁一樣，切回這個分頁、或其他分頁改了任務時重新讀取。預設重新讀取時保留舊資料，
 * 讀取失敗時也保留舊資料；從來沒讀到的清單才標成 'error'。
 * 待審筆數需即時反映讀取狀態，傳入 keepPrevious=false。示範模式不發請求，一律回傳 undefined。
 */
export function useRemoteTaskLists(keys: readonly string[], userId: number, { keepPrevious = true }: { keepPrevious?: boolean } = {}): (key: string) => RemoteTaskList {
  const remote = isRemoteMode()
  const [state, setState] = useState<Lists>({ userId, lists: new Map() })
  // 依內容比較，父元件每次重新算出的新陣列不會觸發重新讀取
  const keyList = JSON.stringify([...new Set(keys)].sort())

  useEffect(() => {
    if (!remote) return
    const wanted: string[] = JSON.parse(keyList)
    let controller: AbortController | undefined
    function reload() {
      controller?.abort()
      const current = new AbortController()
      controller = current
      if (!keepPrevious) setState({ userId, lists: new Map() })
      void Promise.allSettled(wanted.map((key) => fetchTasks(key || undefined, current.signal))).then((results) => {
        if (current.signal.aborted) return
        setState((previous) => {
          const lists = new Map(previous.userId === userId ? previous.lists : [])
          results.forEach((result, index) => {
            const key = wanted[index]
            if (result.status === 'fulfilled') lists.set(key, result.value)
            else if (!lists.has(key)) lists.set(key, 'error')
          })
          return { userId, lists }
        })
      })
    }
    reload()
    const unsubscribe = subscribeToTaskChanges(reload)
    window.addEventListener('focus', reload)
    return () => {
      unsubscribe?.()
      window.removeEventListener('focus', reload)
      controller?.abort()
    }
  }, [remote, keyList, userId, keepPrevious])

  return (key) => (remote && state.userId === userId ? state.lists.get(key) : undefined)
}
