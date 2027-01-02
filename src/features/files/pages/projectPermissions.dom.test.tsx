// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'

/** 後端模式的專案檔案區權限（Project area permissions from the backend） */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const calls: string[] = []
let routes: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string, options?: { method?: string }) => {
      calls.push(`${options?.method ?? 'GET'} ${path}`)
      if (!(path in routes)) throw new ApiError(404, 'not found')
      const value = routes[path]
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { featureModule } = await import('../module')
const { AppLayout } = await import('../../../layouts/AppLayout')
const { withModuleProviders } = await import('../test/moduleProviders')
const { getApiFileStore, setFileStore } = await import('../store/fileStore')
const { createFilesTabsStore, setFilesTabsStore } = await import('../tabs/useFilesTabs')
const { createRemoteProjectStore, setProjectStore } = await import('../../projects/projectStore')
const { createSeedProjects } = await import('../../projects/seed')
const { type: typeInto, visible } = await import('../test/mountApp')

const NOT_MEMBER = '只有專案成員可以使用這個專案的檔案'
const admin: User = { id: 1, name: '張雅婷', role: 'admin', department: null }
const owner: User = { id: 8, name: '陳志豪', role: 'manager', department: 'sales' }

type Flags = { can_open?: boolean; can_edit?: boolean; can_dispatch?: boolean }

function dto(id: string, name: string, kind: 'file' | 'folder', flags: Flags, parentId: string | null = null) {
  return {
    id,
    kind,
    parent_id: parentId,
    name,
    ext: kind === 'file' ? '.pdf' : '',
    category: kind === 'file' ? '報告' : null,
    version: kind === 'file' ? 'v1.0' : null,
    date: kind === 'file' ? '2026-12-01' : null,
    size: kind === 'file' ? 10 : null,
    mime_type: kind === 'file' ? 'application/pdf' : null,
    confidential: false,
    uploader_id: '8',
    uploader_name: '陳志豪',
    created_at: '2026-12-01T00:00:00Z',
    ...flags,
  }
}

/** 專案 4 的檔案區：後端依登入者回傳權限 */
function projectListing(member: boolean) {
  const file: Flags = { can_open: member, can_edit: member, can_dispatch: member }
  return {
    can_upload: member,
    can_create_folder: member,
    items: [
      dto('17', '報告', 'file', file),
      dto('20', '會議紀錄', 'folder', { can_open: true, can_edit: member, can_dispatch: false }),
      dto('21', '週會', 'file', file, '20'),
    ],
  }
}

let root: Root | null = null
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))
const text = () => document.body.textContent ?? ''
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('main button')].find((candidate) => candidate.textContent?.trim() === label)!
/** 停用按鈕外層 DisabledHint 的提示；沒有提示時為 null */
const hintOf = (element: Element) => element.closest('[title]')?.getAttribute('title') ?? null
const click = (element: Element) => act(async () => (element as HTMLElement).click())

async function open(user: User, path: string) {
  const router = createMemoryRouter(
    [{ path: '/', element: <AppLayout />, children: [{ path: 'files', ...featureModule.routes['/files'] }] }],
    {
      initialEntries: [path],
    },
  )
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root!.render(
      <CurrentUserContext.Provider value={{ currentUser: user, setCurrentUserId: () => {} }}>
        {withModuleProviders(<RouterProvider router={router} />)}
      </CurrentUserContext.Provider>,
    ),
  )
  await settle()
}

async function menuOf(fileName: string) {
  await click(document.querySelector(`[aria-label="${fileName} 的操作"]`)!)
  const menu = document.querySelector('[role="menu"]')!
  return Object.fromEntries(
    [...menu.querySelectorAll<HTMLButtonElement>(':scope > li > [role="menuitem"]')].map((item) => [
      item.textContent!.replace(/›$/, '').trim(),
      item.disabled ? item.title : null,
    ]),
  )
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  calls.length = 0
  const departments = ['hr', 'finance', 'sales', 'marketing', 'it'].map((name, index) => ({ id: String(index + 1), name }))
  routes = {
    '/api/departments': departments,
    '/api/directory': [],
    '/api/files?area=personal': { can_upload: true, can_create_folder: true, items: [] },
  }
  for (const { id } of departments)
    routes[`/api/files?area=department&department_id=${id}`] = { can_upload: true, can_create_folder: true, items: [] }
  // 後端讀回來的專案 4：只有陳志豪（擁有者）是成員
  const projects = createRemoteProjectStore()
  projects.replaceAll([{ ...createSeedProjects()[0], id: '4', department: 'sales', members: [{ userId: 8, role: 'owner' }] }], 'ready')
  setProjectStore(projects)
  setFileStore(null)
  setFilesTabsStore(createFilesTabsStore(null))
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllEnvs()
  setFileStore(null)
  setProjectStore(undefined)
})

describe('Project area permissions from the backend', () => {
  // spectra-scenario: file-backend / Administrator who is not a project member
  it('不是成員的管理員：選單與建立按鈕停用並說明原因，按了也不送請求', async () => {
    routes['/api/files?area=project&project_id=4'] = projectListing(false)
    await open(admin, '/files?area=project&project=4')
    expect(text()).toContain('報告.pdf')

    for (const label of ['新增資料夾', '新增文件', '上傳檔案']) {
      expect(button(label).disabled).toBe(true)
      expect(hintOf(button(label))).toBe(NOT_MEMBER)
    }

    const menu = await menuOf('報告.pdf')
    for (const action of ['預覽', '下載', '重新命名', '複製', '列印', '刪除檔案']) expect(menu[action]).toBe(NOT_MEMBER)

    calls.length = 0
    for (const item of document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')) await click(item)
    await click(button('上傳檔案'))
    await settle()
    expect(calls.filter((call) => /download|copy|upload|POST|PATCH|DELETE/.test(call))).toEqual([])
  })

  // spectra-scenario: file-backend / Administrator enters a folder of a project
  it('不是成員的管理員可以進入資料夾看內容', async () => {
    routes['/api/files?area=project&project_id=4'] = projectListing(false)
    await open(admin, '/files?area=project&project=4')
    const folder = [...document.querySelectorAll('main button, main a')].find((element) => element.textContent?.trim() === '會議紀錄')!
    await click(folder)
    await settle()
    expect(text()).toContain('週會.pdf')
  })

  it('專案成員在同一個檔案區照常可以操作', async () => {
    routes['/api/files?area=project&project_id=4'] = projectListing(true)
    await open(owner, '/files?area=project&project=4')
    for (const label of ['新增資料夾', '新增文件', '上傳檔案']) expect(button(label).disabled).toBe(false)
    const menu = await menuOf('報告.pdf')
    for (const action of ['預覽', '下載', '重新命名', '複製', '刪除檔案']) expect(menu[action]).toBeNull()
  })

  describe('存放位置（上傳檔案、新增文件）', () => {
    const PROJECT_LABEL = () => `專案檔案區／${createSeedProjects()[0].name}`
    const writes = () => calls.filter((call) => /^POST \/api\/files\/(upload|documents)/.test(call))
    const byText = (label: string) =>
      visible<HTMLElement>('main button, [role="option"], [role="dialog"] button').find(
        (element) => element.textContent?.replace(/^✓\s*/, '').trim() === label,
      )!
    const locationButton = () => {
      const label = visible<HTMLElement>('main span').find((element) => element.textContent?.startsWith('存放位置'))!
      return document.querySelector<HTMLButtonElement>(`[aria-labelledby="${label.id}"]`)!
    }
    /** 展開「存放位置」下拉選單，回傳選項文字後收起 */
    async function locationOptions() {
      await click(locationButton())
      const options = visible<HTMLElement>('[role="option"]').map((option) => option.textContent!.replace(/^✓\s*/, '').trim())
      await click(locationButton())
      return options
    }
    async function chooseFile(name: string) {
      const input = document.querySelector<HTMLInputElement>('main input[type="file"]')!
      Object.defineProperty(input, 'files', { value: [new File(['x'], name)], configurable: true })
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await click(byText('下一步'))
      await click(byText('請選擇'))
      await click(byText('報告'))
    }
    /** 表單開著時背景重讀專案 4 的檔案區，權限依 member */
    async function reloadProject(member: boolean) {
      routes['/api/files?area=project&project_id=4'] = projectListing(member)
      await act(() => getApiFileStore()!.reloadArea({ type: 'project', projectId: '4' }))
      await settle()
    }
    const titleInput = () => visible<HTMLInputElement>('main input:not([type="date"]):not([type="file"])')[0]

    it('不是成員的管理員從個人區開上傳檔案：沒有專案 4 可選，也不送出', async () => {
      routes['/api/files?area=project&project_id=4'] = projectListing(false)
      await open(admin, '/files/upload')
      await chooseFile('甲.pdf')
      const options = await locationOptions()
      expect(options).toContain('個人檔案區')
      expect(options).not.toContain(PROJECT_LABEL())
      expect(writes()).toEqual([])
    })

    it('不是成員的管理員從個人區開新增文件：沒有專案 4 可選', async () => {
      routes['/api/files?area=project&project_id=4'] = projectListing(false)
      await open(admin, '/files/new-document')
      expect(await locationOptions()).not.toContain(PROJECT_LABEL())
      expect(writes()).toEqual([])
    })

    it('專案 4 的權限還沒讀到時不能選', async () => {
      routes['/api/files?area=project&project_id=4'] = new Promise(() => {})
      await open(owner, '/files/new-document')
      expect(await locationOptions()).not.toContain(PROJECT_LABEL())
    })

    it('專案 4 的權限讀取失敗時不能選', async () => {
      routes['/api/files?area=project&project_id=4'] = new ApiError(500, 'boom')
      await open(owner, '/files/new-document')
      expect(await locationOptions()).not.toContain(PROJECT_LABEL())
    })

    it('成員從個人區開新增文件：可以選專案 4 並存進去', async () => {
      routes['/api/files?area=project&project_id=4'] = projectListing(true)
      routes['/api/files/documents'] = dto('40', '週報', 'file', {})
      await open(owner, '/files/new-document')
      await click(locationButton())
      await click(byText(PROJECT_LABEL()))
      await click(byText('下一步'))
      await typeInto(titleInput(), '週報')
      await click(byText('儲存'))
      await settle()
      expect(writes()).toEqual(['POST /api/files/documents'])
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(PROJECT_LABEL())
    })

    it('成員從個人區開上傳檔案：可以選專案 4 並存進去', async () => {
      routes['/api/files?area=project&project_id=4'] = projectListing(true)
      routes['/api/files/upload?area=project&project_id=4'] = dto('41', '甲', 'file', {})
      await open(owner, '/files/upload')
      await chooseFile('甲.pdf')
      await click(locationButton())
      await click(byText(PROJECT_LABEL()))
      await click(byText('上傳'))
      await settle()
      expect(writes()).toEqual(['POST /api/files/upload?area=project&project_id=4'])
    })

    it('上傳表單開著時專案 4 的權限改成拒絕：按上傳不送出，檔案留著並提示重選位置', async () => {
      routes['/api/files?area=project&project_id=4'] = projectListing(true)
      await open(owner, '/files/upload?area=project&project=4')
      await chooseFile('甲.pdf')
      expect(locationButton().textContent).toContain(PROJECT_LABEL())
      await reloadProject(false)
      await click(byText('上傳'))
      await settle()
      expect(writes()).toEqual([])
      expect(text()).toContain('請選擇存放位置')
      expect(text()).toContain('甲.pdf')
    })

    it('新增文件表單開著時專案 4 的權限改成拒絕：按儲存不送出，內容留著並提示重選位置', async () => {
      routes['/api/files?area=project&project_id=4'] = projectListing(true)
      await open(owner, '/files/new-document?area=project&project=4')
      await click(byText('下一步'))
      expect(text()).toContain(`存放位置：${PROJECT_LABEL()}`)
      await typeInto(titleInput(), '週報')
      await reloadProject(false)
      await click(byText('儲存'))
      await settle()
      expect(writes()).toEqual([])
      expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('無法存到這個位置')
      await click(byText('重新選擇存放位置'))
      expect(text()).toContain('步驟 1／2')
      await click(byText('下一步'))
      expect(titleInput().value).toBe('週報')
      expect(text()).toContain('存放位置：個人檔案區')
    })
  })
})
