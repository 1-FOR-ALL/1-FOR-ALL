import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import { isRemoteMode } from './mode'
import { canSeeHistory, isArchived } from './access'
import { clearPeople, loadPeople } from './people'
import { getProjectStore } from './projectStore'
import { fetchArchivedProjects, fetchProjects } from './remote'
import { hasPendingProjectWrite, setProjectsOwner, setProjectsReloader, skipProjectLoad } from './sync'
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

  const load = useCallback(async () => {
    const store = getProjectStore()
    const mine = ++ticket.current
    inFlight.current += 1
    // 兩份清單分開看結果：已封存的清單讀不到時，未封存的專案照樣更新
    const [active, archived] = await Promise.allSettled([fetchProjects(), admin ? fetchArchivedProjects() : Promise.resolve([])])
    inFlight.current -= 1
    if (mine !== ticket.current) return
    // 有寫入還沒回來：這份清單可能是寫到一半的狀態，不套用；寫入結束後會再讀一次
    if (hasPendingProjectWrite()) return skipProjectLoad()
    const denied = (reason: unknown) => reason instanceof ApiError && reason.status === 403
    const everLoaded = store.getStatus() === 'ready'
    if (active.status === 'rejected') {
      // 後端說沒有權限：不能繼續顯示先前讀到的專案
      if (denied(active.reason)) return store.replaceAll([], 'denied')
      // 先前讀到過（ready）就保留畫面上的專案；從未讀到才顯示載入失敗
      if (!everLoaded) store.setStatus('error')
      return
    }
    let history = archived.status === 'fulfilled' ? archived.value : []
    if (archived.status === 'rejected' && !denied(archived.reason)) {
      // 已封存的清單這次讀不到（不是沒有權限）：從未讀到時當成載入失敗，否則歷史專案會說「沒有已封存的專案」；
      // 先前讀到過就沿用那一份，這次已經回到未封存清單的專案不重複放
      if (!everLoaded) return store.setStatus('error')
      history = store.getAll().filter((project) => isArchived(project) && !active.value.some((item) => item.id === project.id))
    }
    store.replaceAll([...active.value, ...history], 'ready')
  }, [admin])

  // 換人：畫面更新之前就清掉前一位的專案、人員與記憶體裡的頁籤，回到讀取中；前一位發出、還沒回來的讀取作廢
  useLayoutEffect(() => {
    if (loadedFor.current !== null && loadedFor.current !== userId) {
      ticket.current += 1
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
