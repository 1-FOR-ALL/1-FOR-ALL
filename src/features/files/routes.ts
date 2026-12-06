import type { Department } from '../../types'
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
}

/** 首頁目前的位置：檔案區、專案、資料夾，存在網址查詢參數 */
export interface FilesLocation {
  area: AreaType
  projectId: string | null
  folderId: string | null
}

export function parseLocation(search: string): FilesLocation {
  const params = new URLSearchParams(search)
  const area = params.get('area')
  return {
    area: area === 'project' || area === 'department' ? area : 'personal',
    projectId: params.get('project'),
    folderId: params.get('folder'),
  }
}

/** 位置 → 查詢字串（含 ?；個人檔案區根目錄為空字串） */
export function locationSearch(location: Partial<FilesLocation>): string {
  const params = new URLSearchParams()
  if (location.area && location.area !== 'personal') params.set('area', location.area)
  if (location.area === 'project' && location.projectId) params.set('project', location.projectId)
  if (location.folderId) params.set('folder', location.folderId)
  const text = params.toString()
  return text ? `?${text}` : ''
}

/** 首頁某位置的完整路徑 */
export function homeHref(location: Partial<FilesLocation>): string {
  return FILES_PATH + locationSearch(location)
}

/** 目前位置對應的檔案區；在專案清單（尚未選專案）時為 null；沒有部門的使用者看部門區時退回個人區 */
export function resolveArea(location: FilesLocation, userId: number, department: Department | null): FileArea | null {
  if (location.area === 'project') return location.projectId ? { type: 'project', projectId: location.projectId } : null
  if (location.area === 'department' && department) return { type: 'department', department }
  return { type: 'personal', ownerId: userId }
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
export function locationHref(location: { area: FileArea; parentId: string | null }): string {
  const area = location.area
  return homeHref({ area: area.type, projectId: area.type === 'project' ? area.projectId : null, folderId: location.parentId })
}
