import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../auth/currentUserContext'
import { useTopBarTabs, type TopBarTab } from '../../components/topBar/topBarTabsContext'
import { canOpenProject } from './access'
import { projectPath } from './api'
import { useAllProjects } from './hooks'
import { PROJECTS_PATH } from './paths'
import { closeTab, currentProjectId, keepTabs, loadTabs, openTab, saveTabs, tabLabel } from './tabs'

/** 版面傳給專案頁的操作 */
export interface ProjectsLayoutContext {
  /** 取消「按 ✕ 關閉目前頁籤」（離開被擋下、使用者選擇留下來時呼叫） */
  keepTab: () => void
  /** 離開這個專案時把它的頁籤關掉（管理員封存後仍看得到專案，頁籤不會自己消失） */
  closeTabOnLeave: (projectId: string) => void
}

/** 專案管理的版面：提供頂部列頁籤（專案工作台＋打開的專案），頁面由子路由顯示 */
export function ProjectsLayout() {
  const { currentUser } = useCurrentUser()
  const projects = useAllProjects()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [ids, setIds] = useState(loadTabs)
  // 按了 ✕ 的目前頁籤：等網址真的離開那個專案才關掉。
  // 設定頁有未儲存的修改時會先問「確定放棄？」，使用者選「返回編輯」就由 keepTab 取消這次關閉。
  const [closedId, setClosedId] = useState<string | null>(null)
  const keepTab = useCallback(() => setClosedId(null), [])

  const visible = useMemo(() => projects.filter((project) => canOpenProject(currentUser, project)), [projects, currentUser])
  const currentId = currentProjectId(pathname)
  const leftClosed = closedId !== null && closedId !== currentId
  if (leftClosed) setClosedId(null)

  // 在渲染期間依網址和看得到的專案更新頁籤（不在 effect 裡 setState）
  const visibleIds = new Set(visible.map((project) => project.id))
  let next = keepTabs(ids, visibleIds)
  if (leftClosed) next = closeTab(next, closedId)
  if (currentId !== null && visibleIds.has(currentId)) next = openTab(next, currentId)
  if (next !== ids) setIds(next)

  useEffect(() => saveTabs(ids), [ids])

  const tabs = useMemo<TopBarTab[]>(() => {
    const open = ids.flatMap((id) => visible.find((project) => project.id === id) ?? [])
    const selectedId = open.some((project) => project.id === currentId) ? currentId : null
    return [
      { id: 'workspace', label: '專案工作台', selected: selectedId === null, onSelect: () => navigate(PROJECTS_PATH) },
      ...open.map((project) => ({
        id: project.id,
        label: tabLabel(project.name),
        selected: project.id === selectedId,
        onSelect: () => navigate(projectPath(project.id)),
        onClose: () => {
          if (project.id !== selectedId) return setIds((current) => closeTab(current, project.id))
          setClosedId(project.id)
          navigate(PROJECTS_PATH)
        },
      })),
    ]
  }, [ids, visible, currentId, navigate])
  useTopBarTabs(tabs)

  return <Outlet context={{ keepTab, closeTabOnLeave: setClosedId } satisfies ProjectsLayoutContext} />
}
