import { useEffect, useSyncExternalStore } from 'react'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { useFileProjects } from '../domain/projects'
import type { FileArea, FileItem } from '../domain/types'
import type { AreaStatus } from './apiFileStore'
import { getApiFileStore, getFileStore } from './fileStore'

const EMPTY: readonly FileItem[] = []

/**
 * 全部項目；任何頁面 commit 後都會重新渲染。
 * 後端模式下以目前登入者與看得到的專案讀取後端（setViewer），清單屬於另一位使用者時回傳空清單，
 * 換人後到重新讀取之前的那一次渲染也不會顯示前一位的檔案。
 */
export function useFileItems(): readonly FileItem[] {
  const store = getFileStore()
  const { currentUser } = useCurrentUser()
  const projects = useFileProjects(currentUser)
  const projectKey = projects.map((project) => project.id).join('\n')
  const api = getApiFileStore()
  // 登出、換人時 store 會自己清空（syncSession）；頁面還開著時依目前的登入者重新設定
  const readViewer = () => api?.viewerId() ?? null
  const viewerId = useSyncExternalStore(api ? api.subscribe : noopSubscribe, readViewer, readViewer)

  useEffect(() => {
    api?.setViewer(currentUser, projectKey ? projectKey.split('\n') : [])
  }, [api, currentUser, projectKey, viewerId])

  const items = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  if (api && api.viewerId() !== currentUser.id) return EMPTY
  return items
}

/**
 * 檔案區的載入狀態（後端模式）；示範模式一律是 ready。
 * 狀態是字串，失敗時清單沒變也會重新渲染。
 */
export function useAreaStatus(area: FileArea | null): AreaStatus {
  const api = getApiFileStore()
  const subscribe = api ? api.subscribe : noopSubscribe
  const snapshot = (): AreaStatus => (api && area ? api.areaStatus(area) : 'ready')
  const status = useSyncExternalStore(subscribe, snapshot, snapshot)
  const readViewer = () => api?.viewerId() ?? null
  const viewerId = useSyncExternalStore(subscribe, readViewer, readViewer)
  const projectId = area?.type === 'project' ? area.projectId : null
  const readTracked = () => (api && projectId !== null ? api.hasArea({ type: 'project', projectId }) : true)
  const tracked = useSyncExternalStore(subscribe, readTracked, readTracked)
  // 不在專案清單裡的專案檔案區（管理員打開封存專案的「檔案」分頁）：請 store 加入追蹤並讀取，否則會一直是「載入中」。
  // 依賴 tracked：頁面開著時專案被封存，專案清單更新會移除它的檔案區；第一次讀取還沒回來時狀態一樣是 loading、
  // status 不會變，所以看「是否還在追蹤中」，被移除時再請 store 加回來
  useEffect(() => {
    if (api && projectId !== null && viewerId !== null && !tracked) api.watchArea({ type: 'project', projectId })
  }, [api, projectId, viewerId, tracked])
  return status
}

const noopSubscribe = () => () => {}
