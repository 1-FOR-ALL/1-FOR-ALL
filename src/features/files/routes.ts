import { matchPath } from 'react-router'
import { departmentLabels, type Department, type User } from '../../types'
import type { AreaType, FileArea } from './domain/types'
import { ALL_CATEGORIES } from './domain/listing'

/** 檔案管理的路由路徑；頁面與頂部列頁籤都讀這份資料 */
export const FILES_PATH = '/files'

export const filePaths = {
  home: FILES_PATH,
  upload: `${FILES_PATH}/upload`,
  newDocument: `${FILES_PATH}/new-document`,
  editDocument: (id: string) => `${FILES_PATH}/documents/${encodeURIComponent(id)}/edit`,
  dispatch: `${FILES_PATH}/dispatch`,
  /** 舊的專案連結：會轉到專案管理的專案頁「檔案」分頁（/projects/:id/files） */
  project: (id: string) => `${FILES_PATH}/projects/${encodeURIComponent(id)}`,
}

/** /files 底下的子頁路徑（相對於 /files），childRoutes.tsx 依這份清單掛頁面 */
export const FILES_SUBPAGE_PATTERNS = ['upload', 'new-document', 'documents/:id/edit', 'dispatch', 'projects/:projectId'] as const

/** 是否為存在的子頁；不存在的網址（打錯或過期的連結）不開頁籤，改回首頁 */
export function isFilesSubpage(pathname: string): boolean {
  return FILES_SUBPAGE_PATTERNS.some((pattern) => matchPath(`${FILES_PATH}/${pattern}`, pathname) !== null)
}

/** 首頁目前的位置：檔案區、專案、資料夾，存在網址查詢參數 */
export interface FilesLocation {
  area: AreaType
  projectId: string | null
  /** 管理員在部門檔案區選的部門（一般使用者固定看自己部門，不帶此參數） */
  departmentId: Department | null
  folderId: string | null
}

const isDepartment = (value: string | null): value is Department => value !== null && Object.hasOwn(departmentLabels, value)

export function parseLocation(search: string): FilesLocation {
  const params = new URLSearchParams(search)
  const area = params.get('area')
  return {
    area: area === 'project' || area === 'department' ? area : 'personal',
    projectId: params.get('project'),
    departmentId: isDepartment(params.get('dept')) ? (params.get('dept') as Department) : null,
    folderId: params.get('folder'),
  }
}

/** 位置 → 查詢字串（含 ?；個人檔案區根目錄為空字串） */
export function locationSearch(location: Partial<FilesLocation>): string {
  const params = new URLSearchParams()
  if (location.area && location.area !== 'personal') params.set('area', location.area)
  if (location.area === 'project' && location.projectId) params.set('project', location.projectId)
  if (location.area === 'department' && location.departmentId) params.set('dept', location.departmentId)
  if (location.folderId) params.set('folder', location.folderId)
  const text = params.toString()
  return text ? `?${text}` : ''
}

/** 首頁某位置的完整路徑 */
export function homeHref(location: Partial<FilesLocation>): string {
  return FILES_PATH + locationSearch(location)
}

/** 能使用部門檔案區：有部門的使用者看自己部門；管理員可看全部部門 */
export function hasDepartmentTab(user: User): boolean {
  return user.department !== null || user.role === 'admin'
}

/**
 * 目前位置對應的檔案區。在清單頁（尚未選專案，或管理員尚未選部門）時為 null；
 * 不能使用部門區的使用者看部門區時退回個人區。
 */
export function resolveArea(location: FilesLocation, user: User): FileArea | null {
  if (location.area === 'project') return location.projectId ? { type: 'project', projectId: location.projectId } : null
  if (location.area === 'department') {
    if (user.department) return { type: 'department', department: user.department }
    if (user.role === 'admin') return location.departmentId ? { type: 'department', department: location.departmentId } : null
  }
  return { type: 'personal', ownerId: user.id }
}

/** 位置正規化：不能使用部門區時改回個人區 */
export function visibleLocation(location: FilesLocation, user: User): FilesLocation {
  return location.area === 'department' && !hasDepartmentTab(user) ? { ...location, area: 'personal' } : location
}

/** 已套用的搜尋條件（按「搜尋」或 Enter 後寫入網址 q、category） */
export interface AppliedSearch {
  keyword: string
  category: string
}

export function parseSearch(search: string): AppliedSearch | null {
  const params = new URLSearchParams(search)
  const keyword = params.get('q')
  const category = params.get('category')
  if (keyword === null && category === null) return null
  return { keyword: keyword ?? '', category: category ?? ALL_CATEGORIES }
}

/** 首頁某位置加上搜尋條件的完整路徑 */
export function searchHref(location: Partial<FilesLocation>, applied: AppliedSearch): string {
  const params = new URLSearchParams(locationSearch(location))
  params.set('q', applied.keyword)
  if (applied.category !== ALL_CATEGORIES) params.set('category', applied.category)
  return `${FILES_PATH}?${params.toString()}`
}

/** 存放位置（檔案區＋資料夾）→ 首頁該位置的路徑 */
export function locationHref(location: { area: FileArea; parentId: string | null }, user: User): string {
  const area = location.area
  return homeHref({
    area: area.type,
    projectId: area.type === 'project' ? area.projectId : null,
    // 管理員沒有自己的部門，要在網址記住是哪個部門
    departmentId: area.type === 'department' && !user.department ? area.department : null,
    folderId: location.parentId,
  })
}
