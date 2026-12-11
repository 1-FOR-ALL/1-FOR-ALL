import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import { featureModules } from '../../../app/featureModules'
import { PendingCountsProvider } from '../../../app/PendingCountsProvider'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { AppLayout } from '../../../layouts/AppLayout'
import { mockUsers } from '../../../mocks/users'
import { featureModule as filesModule } from '../../files/module'
import { createMemoryBackend, setBlobBackend } from '../../files/store/blobStore'
import { createFileStore, createMemoryItemsBackend, setFileStore, type FileStore } from '../../files/store/fileStore'
import { createFilesTabsStore, setFilesTabsStore } from '../../files/tabs/useFilesTabs'
import { featureModule as projectsModule } from '../module'
import { createProjectStore, setProjectStore, type ProjectStore } from '../projectStore'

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
    projects = createProjectStore({ available: () => true, read: () => saved, write: (value) => ((saved = value), true) })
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

  await act(async () =>
    root.render(
      <CurrentUserContext.Provider value={{ currentUser: mockUsers.find((user) => user.id === userId)!, setCurrentUserId: () => {} }}>
        {withAppProviders(<RouterProvider router={router} />)}
      </CurrentUserContext.Provider>,
    ),
  )
  return { router, files, projects, blobs, unmount: unmountProjects }
}
