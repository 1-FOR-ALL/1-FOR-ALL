import { useContext, useMemo, type ComponentType, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { navItems } from '../config/navItems'
import { mockPendingCounts } from '../mocks/pendingCounts'
import { PendingCountsContext } from './pendingCountsContext'

/** 由功能模組提供、顯示在目前使用者通知鈴鐺的項目。 */
export interface FeatureNotification {
  id: string
  title: string
  time: string
  detail?: string
  message?: string
}

/**
 * 功能模組在 src/features/<模組>/module.tsx 以具名匯出 `featureModule` 註冊自己，
 * router、main、AppLayout 會自動載入，新增模組不必修改這些共用檔案。
 */
export interface FeatureModule {
  /** key = navItems 的 path（例如 '/broadcasts'）；value = 該路徑的元素與子路由，角色守衛沿用該選單項目 */
  routes: Record<string, Pick<RouteObject, 'element' | 'children'>>
  /** 選用：包在整個路由外層的 Provider，每一頁都讀得到它的狀態；不得依賴其他模組的 Provider */
  Provider?: ComponentType<{ children: ReactNode }>
  /** 選用：顯示在整個版面最上方的橫幅（例如廣播列）；根元素需加 data-app-banner，不顯示時回傳 null */
  Banner?: ComponentType
  /**
   * 選用：回報側欄紅點的待處理數量，是一個 React hook，由本模組專屬的回報元件在元件頂層呼叫。
   * 回傳「路徑 → 數量」，key 只能是本模組 routes 的 key（例如 { '/approvals': 3 }），其他路徑會被略過。
   * 在所有模組 Provider 內執行，可讀 useCurrentUser() 與本模組的 context；必須純讀取、不可拋錯。
   * 沒回報的路徑沿用 mockPendingCounts；同一路徑兩邊都有值時以這裡為準，要隱藏 mock 的紅點須回報 0。
   */
  usePendingCount?: () => Record<string, number>
  /** 選用：回傳目前使用者的通知。模組須依身分篩選，並讓同一通知的 id 保持一致。 */
  useNotifications?: () => readonly FeatureNotification[]
}

export interface LoadedFeatureModule extends FeatureModule {
  /** 模組資料夾名稱，例如 'broadcasts' */
  name: string
}

const files = import.meta.glob<{ featureModule?: FeatureModule }>('../features/*/module.tsx', { eager: true })
const navPaths = new Set(navItems.map((item) => item.path))

/** 依資料夾名稱字母序排列的已註冊模組；不合規的註冊在開發模式下警告並略過 */
export const featureModules: LoadedFeatureModule[] = Object.entries(files)
  .map(([file, exports]) => ({ name: file.split('/')[2], exports }))
  .sort((a, b) => a.name.localeCompare(b.name))
  .flatMap(({ name, exports }) => {
    const mod = exports.featureModule
    if (!mod) {
      if (import.meta.env.DEV) console.warn(`[featureModules] ${name}/module.tsx 沒有匯出 featureModule，已略過`)
      return []
    }
    const routes = Object.fromEntries(
      Object.entries(mod.routes).filter(([path]) => {
        if (navPaths.has(path)) return true
        if (import.meta.env.DEV) console.warn(`[featureModules] ${name} 註冊了不存在於 navItems 的路徑 ${path}，已略過`)
        return false
      }),
    )
    return [{ ...mod, routes, name }]
  })

/** navItems 路徑 → 模組註冊的路由 */
export const moduleRoutes: Record<string, Pick<RouteObject, 'element' | 'children'>> = Object.assign(
  {},
  ...featureModules.map((mod) => mod.routes),
)

/**
 * 側欄紅點用的待處理數量：以 mockPendingCounts 為底，再以各模組回報的本模組路徑覆蓋。
 * 模組的 usePendingCount 由 PendingCountsProvider 內各模組專屬的回報元件在頂層呼叫，這裡只讀結果。
 */
export function usePendingCounts(): Record<string, number> {
  const { moduleCounts } = useContext(PendingCountsContext)
  return useMemo(
    () => Object.assign({ ...mockPendingCounts }, ...featureModules.map((mod) => moduleCounts[mod.name] ?? {})),
    [moduleCounts],
  )
}
