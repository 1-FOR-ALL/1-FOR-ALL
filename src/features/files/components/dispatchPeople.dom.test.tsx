// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { ApiError } from '../../../lib/api/client'
import type { User } from '../../../types'

/** 後端模式的派發對象與姓名（Dispatch recipients from the directory） */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const calls: string[] = []
let routes: Record<string, unknown> = {}

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string) => {
      calls.push(path)
      if (!(path in routes)) throw new ApiError(404, 'not found')
      const value = routes[path]
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { DispatchPeopleDialog } = await import('./DispatchPeopleDialog')
const { resetDirectory, reloadDirectory } = await import('../store/directory')
const { userName, userWithDepartment } = await import('../domain/users')
const { createApiFileStore } = await import('../store/apiFileStore')
const { setFileStore } = await import('../store/fileStore')
const { useFilesNotifications } = await import('../store/notifications')

const me: User = { id: 3, name: '王小明', role: 'employee', department: 'sales' }
const employee = (id: string, name: string, department: string, job_grade = 'staff') => ({
  id,
  employee_no: `E${id}`,
  name,
  email: null,
  avatar_url: null,
  job_grade,
  department_id: '3',
  department,
})
const DIRECTORY = [employee('3', '王小明', 'sales'), employee('7', '陳志豪', 'sales', 'manager'), employee('8', '林美玲', 'hr')]

let root: Root | null = null
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

async function render(node: React.ReactNode) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(() =>
    root!.render(<CurrentUserContext.Provider value={{ currentUser: me, setCurrentUserId: () => {} }}>{node}</CurrentUserContext.Provider>),
  )
  await settle()
}

const people = () => [...document.querySelectorAll('ul[aria-label="人員"] li')].map((li) => li.textContent)

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  calls.length = 0
  routes = { '/api/directory': DIRECTORY }
  resetDirectory()
  setFileStore(null)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllEnvs()
  setFileStore(null)
})

describe('派發對象', () => {
  it('後端模式列出通訊錄裡同部門的人，不含自己', async () => {
    await render(<DispatchPeopleDialog files={[]} currentUser={me} onClose={() => {}} onConfirm={() => {}} />)
    expect(calls).toEqual(['/api/directory'])
    expect(people()).toEqual(['陳志豪主管'])
  })

  // spectra-scenario: file-backend / Directory unavailable
  it('讀不到通訊錄時顯示訊息，按重新載入再讀一次', async () => {
    routes['/api/directory'] = new ApiError(0, '無法連線到伺服器')
    await render(<DispatchPeopleDialog files={[]} currentUser={me} onClose={() => {}} onConfirm={() => {}} />)
    expect(document.body.textContent).toContain('無法載入人員名單')
    expect(calls).toEqual(['/api/directory'])

    routes['/api/directory'] = DIRECTORY
    const retry = [...document.querySelectorAll('button')].find((button) => button.textContent === '重新載入')!
    await act(async () => retry.click())
    await settle()
    expect(calls).toEqual(['/api/directory', '/api/directory'])
    expect(people()).toEqual(['陳志豪主管'])
  })
})

describe('上傳者姓名', () => {
  it('依序查清單回傳的姓名、通訊錄、未知使用者', async () => {
    routes['/api/departments'] = [{ id: '3', name: 'sales' }]
    routes['/api/files?area=department&department_id=3'] = { can_upload: true, can_create_folder: true, items: [] }
    routes['/api/files?area=personal'] = {
      can_upload: true,
      can_create_folder: true,
      items: [
        {
          id: '1',
          kind: 'file',
          parent_id: null,
          name: 'a',
          ext: '.pdf',
          uploader_id: '42',
          uploader_name: '離職的同事',
          created_at: '2026-12-01T00:00:00Z',
          date: '2026-12-01',
        },
      ],
    }
    const store = createApiFileStore()
    setFileStore(store)
    store.setViewer(me, [])
    await reloadDirectory()
    await settle()
    expect(userName(42)).toBe('離職的同事')
    expect(userName(7)).toBe('陳志豪')
    expect(userWithDepartment(7)).toBe('業務部 陳志豪')
    expect(userName(999)).toBe('未知使用者')
  })
})

describe('通知鈴鐺', () => {
  it('後端模式沒有檔案派發通知，也不讀取檔案區', async () => {
    let seen: unknown = null
    function Probe() {
      seen = useFilesNotifications()
      return null
    }
    await render(<Probe />)
    expect(seen).toEqual([])
    expect(calls.filter((path) => path.startsWith('/api/files'))).toEqual([])
  })
})
