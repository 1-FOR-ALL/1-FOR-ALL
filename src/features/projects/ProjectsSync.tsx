import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import { isRemoteMode } from './mode'
import { canSeeHistory, isArchived } from './access'
import { clearPeople, loadPeople } from './people'
import { getProjectStore } from './projectStore'
import { fetchArchivedProjects, fetchProjects } from './remote'
import { hasPendingProjectWrite, mergeLists, setArchivedStatus, setProjectsOwner, setProjectsReloader, skipProjectLoad } from './sync'
import type { Project } from './types'
import { forgetTabs } from './tabs'

/** 定時重新讀取的間隔 */
export const RELOAD_MS = 30_000

/**
 * 專案模組的 Provider：後端模式下負責把後端的專案讀進 store，讓所有需登入的頁面
 * （包含只用 api.ts 讀專案的首頁、任務派發、檔案管理）都拿得到。示範模式什麼都不做。
 */
export function ProjectsSync({ children }: { children: ReactNode }) {
  // 資料來源在載入時決定，之後不變
  const [api] = useState(isRemoteMode)
  return api ? <RemoteProjects>{children}</RemoteProjects> : children
}

/**
 * 登入後讀取專案與通訊錄，每 30 秒重讀專案；分頁在背景時不讀，回到前景立即補讀。
 * 管理員另外讀已封存的專案。登入者換人時清掉前一位的專案、人員與頁籤。
 */
function RemoteProjects({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const userId = currentUser.id
  const admin = canSeeHistory(currentUser)
  /** 最新一次讀取的序號：回應回來時序號不是最新的就丟棄（較早的讀取、換人之前的讀取、寫入之前的讀取） */
  const ticket = useRef(0)
  const loadedFor = useRef<number | null>(null)
  /** 還沒回來的讀取數：定時器看到還有讀取在進行就跳過這一輪，否則後端很慢時每一次都被下一次作廢，永遠等不到結果 */
  const inFlight = useRef(0)
  /** 這位登入者有沒有讀到過已封存的清單 */
  const archivedLoaded = useRef(false)

  const load = useCallback(async () => {
    const store = getProjectStore()
    const mine = ++ticket.current
    inFlight.current += 1
    // 兩份清單分開看結果：已封存的清單讀不到時，未封存的專案照樣更新
    const [active, archived] = await Promise.allSettled([fetchProjects(), admin ? fetchArchivedProjects() : Promise.resolve([])])
    inFlight.current -= 1
    if (mine !== ticket.current) return
    const denied = (result: PromiseSettledResult<Project[]>) =>
      result.status === 'rejected' && result.reason instanceof ApiError && result.reason.status === 403

    // 後端說沒有權限：不能繼續顯示先前讀到的專案。不等進行中的寫入，也不管另一份清單讀不讀得到
    if (denied(active)) return store.replaceAll([], 'denied')
    if (denied(archived)) {
      archivedLoaded.current = false
      setArchivedStatus('denied')
      const rest = store.getAll().filter((project) => !isArchived(project))
      if (rest.length !== store.getAll().length) store.replaceAll(rest, store.getStatus())
    }
    // 有寫入還沒回來：這份清單可能是寫到一半的狀態，不套用；寫入結束後會再讀一次
    if (hasPendingProjectWrite()) return skipProjectLoad()
    if (active.status === 'rejected') {
      // 先前讀到過（ready）就保留畫面上的專案；從未讀到才顯示載入失敗
      if (store.getStatus() !== 'ready') store.setStatus('error')
      return
    }

    let history: Project[] = []
    /** history 是不是這次讀到的：是的話，同一個專案兩份清單都有時可以比誰比較新 */
    let fresh = false
    if (archived.status === 'fulfilled') {
      history = archived.value
      fresh = true
      archivedLoaded.current = true
      setArchivedStatus('ready')
    } else if (!denied(archived)) {
      // 已封存的清單這次讀不到：先前讀到過就沿用那一份；從未讀到時只有歷史專案頁顯示載入失敗
      if (archivedLoaded.current) history = store.getAll().filter(isArchived)
      else setArchivedStatus('error')
    }
    store.replaceAll(mergeLists(active.value, history, fresh), 'ready')
  }, [admin])

  // 換人：畫面更新之前就清掉前一位的專案、人員與記憶體裡的頁籤，回到讀取中；前一位發出、還沒回來的讀取作廢
  useLayoutEffect(() => {
    if (loadedFor.current !== null && loadedFor.current !== userId) {
      ticket.current += 1
      archivedLoaded.current = false
      getProjectStore().replaceAll([], 'loading')
      clearPeople()
      forgetTabs()
    }
    loadedFor.current = userId
    setProjectsOwner(userId)
  }, [userId])

  // 登出（或離開需登入的頁面）時 Provider 整個卸載，但專案放在模組層級的 store 不會跟著消失：
  // 這裡清掉專案、人員與記憶體裡的頁籤，下一位登入時從讀取中開始，看不到前一位的資料
  useEffect(
    () => () => {
      getProjectStore().replaceAll([], 'loading')
      clearPeople()
      forgetTabs()
      setProjectsOwner(null)
    },
    [],
  )

  useEffect(() => {
    setProjectsReloader({
      reload: () => {
        const store = getProjectStore()
        // 使用者按「重新載入」：回到讀取中，讓畫面看得出正在重試
        if (store.getStatus() === 'error' || store.getStatus() === 'denied') store.setStatus('loading')
        return load()
      },
      invalidate: () => {
        ticket.current += 1
        return inFlight.current > 0
      },
    })
    void load()
    void loadPeople()

    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden' && inFlight.current === 0) void load()
    }, RELOAD_MS)
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      // 這位登入者發出、還沒回來的讀取作廢
      ticket.current += 1
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      setProjectsReloader(null)
    }
  }, [userId, load])

  return children
}
