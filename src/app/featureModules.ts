import { useContext, useMemo, type ComponentType, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { navItems, publicPages, standalonePages } from '../config/navItems'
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
 * 後端模式下鈴鐺從 GET /api/notifications 讀到的一則通知（已轉成前端的欄位名稱）。
 * type 是後端的通知種類，例如 'file_dispatched'；data 的內容依 type 而不同，不是物件時為 {}。
 */
export interface BackendNotification {
  /** 後端 id 轉成的字串 */
  id: string
  type: string
  /** 後端存的標題，通常是行程、檔案、留言或簽核單的名稱 */
  title: string
  targetId: string | null
  data: Record<string, unknown>
  /** 觸發通知的人；後端沒給或格式不對時為 null */
  actor: { id: string; name: string; department: string | null; jobGrade: string | null } | null
  isRead: boolean
  /** ISO 8601 時間 */
  createdAt: string
}

/** 模組決定的一則後端通知在鈴鐺上的文字 */
export type NotificationDisplay = Pick<FeatureNotification, 'title' | 'detail' | 'message'>

/** 依後端通知產生鈴鐺上的文字；回傳 null（或拋錯）時鈴鐺改用後端的 title */
export type NotificationFormatter = (notice: BackendNotification) => NotificationDisplay | null

/**
 * 功能模組在 src/features/<模組>/module.tsx 以具名匯出 `featureModule` 註冊自己，
 * router、main、AppLayout 會自動載入，新增模組不必修改這些共用檔案。
 */
export interface FeatureModule {
  /**
   * key = navItems 或 standalonePages 的 path（例如 '/broadcasts'、'/account'）；value = 該路徑的元素與子路由。
   * 角色守衛沿用該清單項目的 roles；兩份清單都沒有的路徑會被略過。
   */
  routes: Record<string, Pick<RouteObject, 'element' | 'children'>>
  /**
   * 選用：不需登入的頁面（例如登入、忘記密碼），格式同 routes。key 必須是 src/config/navItems.ts 的 publicPages 路徑，其他路徑會被略過。
   * 這些頁面顯示在共用版面之外，不包任何模組的 Provider，頁面裡不能呼叫 useCurrentUser()；要讀登入狀態請用 useAuth()。
   */
  publicRoutes?: Record<string, Pick<RouteObject, 'element' | 'children'>>
  /**
   * 選用：包住所有需登入頁面（navItems、standalonePages）的 Provider，這些頁面都讀得到它的狀態；不需登入的頁面（publicPages）不包它。
   * 切換使用者時不會重新建立；離開需登入頁面（登出，或打開 publicPages 的頁面例如 /login）時會卸載，記憶體中的資料隨之清空。不得依賴其他模組的 Provider。
   */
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
  /**
   * 選用：後端模式下，本模組負責的通知種類在鈴鐺上怎麼顯示。key 是後端通知的 type（例如 'file_dispatched'）。
   * 鈴鐺統一讀取 GET /api/notifications，模組不必自己讀；沒有模組註冊的 type 顯示後端的 title。
   * 函式必須純計算、不可呼叫 hook；示範模式不會用到，示範模式的通知仍由 useNotifications 提供。
   */
  notificationTypes?: Record<string, NotificationFormatter>
}

export interface LoadedFeatureModule extends FeatureModule {
  /** 模組資料夾名稱，例如 'broadcasts' */
  name: string
}

const files = import.meta.glob<{ featureModule?: FeatureModule }>('../features/*/module.tsx', { eager: true })
/** 模組可以註冊的路徑：側欄選單項目與不在側欄的頁面 */
const registrablePaths: ReadonlySet<string> = new Set([...navItems, ...standalonePages].map((item) => item.path))
/** 模組可以用 publicRoutes 註冊的不需登入頁面 */
const publicPaths: ReadonlySet<string> = new Set(publicPages.map((page) => page.path))

/**
 * 只保留 allowedPaths 裡的路由；其他路徑在開發模式下警告後略過，同模組的其他路由照常保留。
 * listName 是警告裡顯示的清單名稱：routes 用 navItems，publicRoutes 用 publicPages。
 */
export function pickAllowedRoutes(
  moduleName: string,
  routes: FeatureModule['routes'],
  allowedPaths: ReadonlySet<string>,
  listName: 'navItems' | 'publicPages' = 'navItems',
): FeatureModule['routes'] {
  return Object.fromEntries(
    Object.entries(routes).filter(([path]) => {
      if (allowedPaths.has(path)) return true
      if (import.meta.env.DEV) console.warn(`[featureModules] ${moduleName} 註冊了不存在於 ${listName} 的路徑 ${path}，已略過`)
      return false
    }),
  )
}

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
    return [
      {
        ...mod,
        routes: pickAllowedRoutes(name, mod.routes, registrablePaths),
        publicRoutes: mod.publicRoutes && pickAllowedRoutes(name, mod.publicRoutes, publicPaths, 'publicPages'),
        name,
      },
    ]
  })

/**
 * 依序合併各模組的路由。多個模組註冊同一路徑時，沿用排序較後的模組（與原本的覆蓋順序相同），
 * 並在開發模式下警告，列出路徑與兩個模組名稱。
 */
export function mergeModuleRoutes(entries: { name: string; routes: FeatureModule['routes'] }[]): FeatureModule['routes'] {
  const merged: FeatureModule['routes'] = {}
  const owners = new Map<string, string>()
  for (const { name, routes } of entries) {
    for (const [path, route] of Object.entries(routes)) {
      const previous = owners.get(path)
      if (previous !== undefined && import.meta.env.DEV) {
        console.warn(`[featureModules] ${previous} 與 ${name} 都註冊了路徑 ${path}，採用 ${name} 的版本`)
      }
      owners.set(path, name)
      merged[path] = route
    }
  }
  return merged
}

/**
 * 依序合併各模組的 notificationTypes。多個模組註冊同一個 type 時，沿用排序較後的模組（與路由的規則相同），
 * 並在開發模式下警告，列出 type 與兩個模組名稱。
 */
export function mergeNotificationTypes(
  entries: { name: string; notificationTypes?: FeatureModule['notificationTypes'] }[],
): Record<string, NotificationFormatter> {
  const merged: Record<string, NotificationFormatter> = {}
  const owners = new Map<string, string>()
  for (const { name, notificationTypes } of entries) {
    for (const [type, format] of Object.entries(notificationTypes ?? {})) {
      const previous = owners.get(type)
      if (previous !== undefined && import.meta.env.DEV) {
        console.warn(`[featureModules] ${previous} 與 ${name} 都註冊了通知類型 ${type}，採用 ${name} 的版本`)
      }
      owners.set(type, name)
      merged[type] = format
    }
  }
  return merged
}

/** 後端通知 type → 模組註冊的顯示方式 */
export const moduleNotificationTypes: Record<string, NotificationFormatter> = mergeNotificationTypes(featureModules)

/** navItems／standalonePages 路徑 → 模組註冊的路由 */
export const moduleRoutes: FeatureModule['routes'] = mergeModuleRoutes(
  featureModules.map((mod) => ({ name: mod.name, routes: mod.routes })),
)

/** publicPages 路徑 → 模組以 publicRoutes 註冊的路由 */
export const modulePublicRoutes: FeatureModule['routes'] = mergeModuleRoutes(
  featureModules.map((mod) => ({ name: mod.name, routes: mod.publicRoutes ?? {} })),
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
