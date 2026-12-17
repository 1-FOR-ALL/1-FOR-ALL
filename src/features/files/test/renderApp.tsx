import { renderToString } from 'react-dom/server'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { AppLayout } from '../../../layouts/AppLayout'
import { mockUsers } from '../../../mocks/users'
import { featureModule } from '../module'
import { createFilesTabsStore, setFilesTabsStore } from '../tabs/useFilesTabs'
import { createFileStore, createMemoryItemsBackend, setFileStore, type FileStore } from '../store/fileStore'
import { withModuleProviders } from './moduleProviders'

/** 測試環境沒有 localStorage：用記憶體版本代替（側欄收合狀態等共用元件也會讀寫它） */
const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
})

/** 每個測試前呼叫：換一份全新的示範資料 store */
export function freshStore(): FileStore {
  memory.clear()
  const store = createFileStore(
    { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) },
    createMemoryItemsBackend(),
  )
  setFileStore(store)
  return store
}

/** 和 src/router.tsx 一樣，把模組註冊的 /files 路由掛在共用版面 AppLayout 底下 */
const routes: RouteObject[] = [{ path: '/', element: <AppLayout />, children: [{ path: 'files', ...featureModule.routes['/files'] }] }]

/**
 * 以指定身分在指定路徑渲染整個 App，回傳 HTML。
 * 伺服器端渲染不執行 effect：頂部列頁籤（useTopBarTabs）不會出現，由 tabs/topBarTabs.test.ts 檢查。
 */
export function renderApp(path: string, userId: number): string {
  setFilesTabsStore(createFilesTabsStore(null))
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const currentUser = mockUsers.find((user) => user.id === userId)!
  return renderToString(
    <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
      {withModuleProviders(<RouterProvider router={router} />)}
    </CurrentUserContext.Provider>,
  )
}

/** HTML → 純文字（去標籤、合併空白） */
export function text(html: string): string {
  return html
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
}

/** 只取 <main> 內容（排除側欄） */
export function mainText(html: string): string {
  const main = html.match(/<main[\s\S]*<\/main>/)?.[0] ?? html
  return text(main)
}
