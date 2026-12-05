import type { ComponentType, ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { navItems } from '../config/navItems'
import { mockPendingCounts } from '../mocks/pendingCounts'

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
   * 選用：回報側欄紅點的待處理數量，是一個 React hook，側欄每次渲染都會呼叫。
   * 回傳「路徑 → 數量」，key 只能是本模組 routes 的 key（例如 { '/approvals': 3 }），其他路徑會被略過。
   * 在所有模組 Provider 內執行，可讀 useCurrentUser() 與本模組的 context；必須純讀取、不可拋錯。
   * 同一路徑若 mockPendingCounts 也有值，以這裡回報的為準。
   */
  usePendingCount?: () => Record<string, number>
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

const pendingCountModules = featureModules.filter(
  (mod): mod is LoadedFeatureModule & Required<Pick<FeatureModule, 'usePendingCount'>> => mod.usePendingCount !== undefined,
)
const warnedForeignPaths = new Set<string>()

/**
 * 側欄紅點用的待處理數量：以 mockPendingCounts 為底，再以各模組 usePendingCount 回報的本模組路徑覆蓋。
 * pendingCountModules 在建置時就固定，每次渲染呼叫的 hook 數量與順序都相同，符合 hooks 規則。
 */
export function usePendingCounts(): Record<string, number> {
  const counts: Record<string, number> = { ...mockPendingCounts }
  for (const mod of pendingCountModules) {
    const reported = mod.usePendingCount()
    for (const [path, count] of Object.entries(reported)) {
      if (Object.hasOwn(mod.routes, path)) {
        counts[path] = count
      } else if (import.meta.env.DEV && !warnedForeignPaths.has(`${mod.name} ${path}`)) {
        warnedForeignPaths.add(`${mod.name} ${path}`)
        console.warn(`[featureModules] ${mod.name} 回報了不屬於自己的路徑 ${path}，已略過`)
      }
    }
  }
  return counts
}
