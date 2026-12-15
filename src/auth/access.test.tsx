// @vitest-environment happy-dom
import { renderToString } from 'react-dom/server'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { buildAppRoutes } from '../app/appRoutes'
import { SidebarNav } from '../components/sidebar/SidebarNav'
import { navItems, standalonePages } from '../config/navItems'
import { getVisibleNavGroups } from '../lib/navigation'
import { mockUsers } from '../mocks/users'
import type { NavItem, PageAccess, User } from '../types'
import { canAccessPage } from './access'
import { CurrentUserContext } from './currentUserContext'

const user = (id: number): User => mockUsers.find((item) => item.id === id)!
const ADMIN = user(1)
const HR_MANAGER = user(2) // 李美玲，人資部主管
const HR_EMPLOYEE = user(3)
const FINANCE_MANAGER = user(5)

const hrManagerOnly: PageAccess = { roles: ['admin'], departmentRoles: [{ role: 'manager', department: 'hr' }] }

describe('canAccessPage', () => {
  it('角色在 roles 裡就能進入，不看部門', () => {
    expect(canAccessPage({ roles: ['admin'] }, ADMIN)).toBe(true)
    expect(canAccessPage({ roles: ['manager'] }, FINANCE_MANAGER)).toBe(true)
  })

  it('沒有 departmentRoles 時只看 roles', () => {
    expect(canAccessPage({ roles: ['admin'] }, HR_MANAGER)).toBe(false)
  })

  it('departmentRoles 要角色與部門都相同', () => {
    expect(canAccessPage(hrManagerOnly, ADMIN)).toBe(true)
    expect(canAccessPage(hrManagerOnly, HR_MANAGER)).toBe(true)
    expect(canAccessPage(hrManagerOnly, FINANCE_MANAGER)).toBe(false)
    expect(canAccessPage(hrManagerOnly, HR_EMPLOYEE)).toBe(false)
  })

  it('依使用者目前的角色與部門判斷：人資主管改任其他部門或改成員工就失去權限', () => {
    expect(canAccessPage(hrManagerOnly, { role: 'manager', department: 'finance' })).toBe(false)
    expect(canAccessPage(hrManagerOnly, { role: 'employee', department: 'hr' })).toBe(false)
  })
})

describe('getVisibleNavGroups 依 departmentRoles 過濾', () => {
  const items: NavItem[] = [
    { group: '工作台', label: '首頁', path: '/', roles: ['admin', 'manager', 'employee'], dot: 'teal-200' },
    { group: '系統管理', label: '人員帳號', path: '/admin', ...hrManagerOnly, dot: 'teal-300' },
  ]
  const paths = (target: User) => getVisibleNavGroups(items, target).flatMap((group) => group.items.map((item) => item.path))

  it('人資部主管看得到，其他部門主管看不到（群組標題也不顯示）', () => {
    expect(paths(HR_MANAGER)).toEqual(['/', '/admin'])
    expect(paths(FINANCE_MANAGER)).toEqual(['/'])
    expect(getVisibleNavGroups(items, FINANCE_MANAGER).map((group) => group.group)).toEqual(['工作台'])
  })
})

/** 以指定身分渲染真實的 navItems 路由與側欄 */
function render(path: string, currentUser: User, element: 'routes' | 'sidebar'): string {
  const routes =
    element === 'routes'
      ? [{ path: '/', element: <Outlet />, children: buildAppRoutes({ navItems, standalonePages, moduleRoutes: {} }) }]
      : [{ path: '*', element: <SidebarNav /> }]
  return renderToString(
    <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </CurrentUserContext.Provider>,
  )
}

describe('人員帳號（/admin）開放給管理員與人資部主管', () => {
  it.each([
    ['管理員', ADMIN],
    ['人資部主管', HR_MANAGER],
  ])('%s：側欄有「人員帳號」，路由可進入', (_, target) => {
    expect(render('/', target, 'sidebar')).toContain('href="/admin"')
    expect(render('/admin', target, 'routes')).not.toContain('沒有權限')
  })

  it.each([
    ['財務部主管', FINANCE_MANAGER],
    ['人資部員工', HR_EMPLOYEE],
  ])('%s：側欄沒有「人員帳號」，路由顯示沒有權限', (_, target) => {
    const sidebar = render('/', target, 'sidebar')
    expect(sidebar).not.toContain('href="/admin"')
    expect(sidebar).not.toContain('系統管理')
    const page = render('/admin', target, 'routes')
    expect(page).toContain('沒有權限')
    // 被擋的原因可能是部門而不是角色，提示文字不提角色
    expect(page).not.toContain('角色')
  })
})
