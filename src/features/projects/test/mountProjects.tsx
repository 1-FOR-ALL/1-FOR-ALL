import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { featureModules } from '../../../app/featureModules'
import { PendingCountsProvider } from '../../../app/PendingCountsProvider'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { AppLayout } from '../../../layouts/AppLayout'
import { isRemoteMode } from '../mode'
import { mockUsers } from '../../../mocks/users'
import type { User } from '../../../types'
import { featureModule as filesModule } from '../../files/module'
import { createMemoryBackend, setBlobBackend } from '../../files/store/blobStore'
import { createFileStore, createMemoryItemsBackend, setFileStore, type FileStore } from '../../files/store/fileStore'
import { createFilesTabsStore, setFilesTabsStore } from '../../files/tabs/useFilesTabs'
import { featureModule as projectsModule } from '../module'
import { clearPeople } from '../people'
import { createProjectStore, createRemoteProjectStore, setProjectStore, type ProjectStore } from '../projectStore'
import { forgetDepartments } from '../remote'
import { setProjectsOwner } from '../sync'
import { forgetTabs } from '../tabs'

/*
 * 瀏覽器環境（happy-dom）的測試工具：專案管理和檔案管理的路由一起掛在 AppLayout 底下，
 * 每次呼叫都換一份全新的示範專案和示範檔案。查詢、點擊、輸入用 files/test/mountApp 匯出的工具。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export interface MountedProjects {
  router: ReturnType<typeof createMemoryRouter>
  files: FileStore
  projects: ProjectStore
  blobs: ReturnType<typeof createMemoryBackend>
  unmount: () => void
  /** 不重新掛載，只把登入者換成另一位（模擬同一個瀏覽器分頁換人登入） */
  switchUser: (userId: number) => Promise<void>
}

let current: { root: Root; container: HTMLElement } | null = null

function withAppProviders(children: ReactNode): ReactNode {
  return featureModules.reduceRight<ReactNode>(
    (inner, { Provider, name }) => (Provider ? <Provider key={name}>{inner}</Provider> : inner),
    <PendingCountsProvider>{children}</PendingCountsProvider>,
  )
}

export function unmountProjects() {
  current?.root.unmount()
  current?.container.remove()
  current = null
  setProjectStore(undefined)
  // 後端模式留在模組裡的狀態：通訊錄、部門對照、記憶體裡的頁籤
  clearPeople()
  forgetDepartments()
  forgetTabs()
  setProjectsOwner(null)
}

/** keep: true 時沿用上一次的專案和檔案資料（換使用者或換頁時用） */
export async function mountProjects(path: string, userId: number, options: { keep?: MountedProjects } = {}): Promise<MountedProjects> {
  current?.root.unmount()
  current?.container.remove()
  document.body.innerHTML = ''

  let files = options.keep?.files
  let projects = options.keep?.projects
  let blobs = options.keep?.blobs
  if (!files || !projects || !blobs) {
    localStorage.clear()
    sessionStorage.clear()
    files = createFileStore(localStorage, createMemoryItemsBackend())
    await files.ready
    let saved: string | null = null
    // 設定了後端網址（測試用 vi.stubEnv）時用後端模式的 store：一開始是空的，由 ProjectsSync 讀進來
    projects = isRemoteMode()
      ? createRemoteProjectStore()
      : createProjectStore({ available: () => true, read: () => saved, write: (value) => ((saved = value), true) })
    blobs = createMemoryBackend()
  }
  setFileStore(files)
  setBlobBackend(blobs)
  setProjectStore(projects)
  setFilesTabsStore(createFilesTabsStore(null))

  const routes: RouteObject[] = [
    {
      path: '/',
      element: <AppLayout />,
      children: [
        { path: 'files', ...filesModule.routes['/files'] },
        { path: 'projects', ...projectsModule.routes['/projects'] },
      ],
    },
  ]
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  current = { root, container }

  const render = (currentUser: User) =>
    act(async () =>
      root.render(
        <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
          {withAppProviders(<RouterProvider router={router} />)}
        </CurrentUserContext.Provider>,
      ),
    )
  const userOf = (id: number) => mockUsers.find((user) => user.id === id)!
  await render(userOf(userId))
  return { router, files, projects, blobs, unmount: unmountProjects, switchUser: (id) => render(userOf(id)) }
}
