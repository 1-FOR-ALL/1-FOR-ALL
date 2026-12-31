import { departmentLabels, type Department, type User } from '../../../types'
import { areaLabel, folderExists, folderPath, sameArea } from './listing'
import { can } from './permissions'
import type { FileArea, FileItem, Project } from './types'

/** 存放位置選項（上傳、新增文件）：檔案區＋資料夾 */
export interface StorageLocation {
  key: string
  label: string
  area: FileArea
  parentId: string | null
}

export function locationKey(area: FileArea, parentId: string | null): string {
  const id = area.type === 'personal' ? area.ownerId : area.type === 'project' ? area.projectId : area.department
  return `${area.type}:${id}:${parentId ?? ''}`
}

/** 「專案檔案區／Q4 行銷活動」，在資料夾內再加「 / 資料夾」 */
export function locationLabel(items: readonly FileItem[], projects: readonly Project[], area: FileArea, parentId: string | null): string {
  const path = folderPath(items, area, parentId).map((folder) => folder.name)
  return [areaLabel(area, projects), ...path].join(' / ')
}

/**
 * 存放位置選項：個人檔案區、可上傳時的專案與部門檔案區（皆為根目錄），
 * 再加上使用者進來時所在的資料夾（若不是根目錄）。
 * keep 為這個頁籤先前開啟過的位置（頁籤重用時網址換成新位置，卡片已選的舊資料夾仍要能選）；
 * 資料夾都要還在且可上傳。
 */
export function storageLocations(
  user: User,
  items: readonly FileItem[],
  projects: readonly Project[],
  origin: { area: FileArea; parentId: string | null } | null,
  keep: readonly { area: FileArea; parentId: string | null }[] = [],
): StorageLocation[] {
  const make = (area: FileArea, parentId: string | null): StorageLocation => ({
    key: locationKey(area, parentId),
    label: locationLabel(items, projects, area, parentId),
    area,
    parentId,
  })
  const roots: FileArea[] = [{ type: 'personal', ownerId: user.id }]
  // 專案根目錄也要能上傳（後端模式含 can_upload；權限還沒讀到或讀取失敗時不列出）
  for (const project of projects) {
    const area: FileArea = { type: 'project', projectId: project.id }
    if (can(user, 'upload', area).allowed) roots.push(area)
  }
  // 一般使用者只有自己部門；管理員列出全部部門
  const departments = user.department ? [user.department] : user.role === 'admin' ? (Object.keys(departmentLabels) as Department[]) : []
  for (const department of departments) {
    const area: FileArea = { type: 'department', department }
    if (can(user, 'upload', area).allowed) roots.push(area)
  }
  const options = roots.map((area) => make(area, null))
  for (const place of origin ? [origin, ...keep] : keep) {
    if (!place.parentId || !folderExists(items, place.area, place.parentId) || !can(user, 'upload', place.area).allowed) continue
    const folderOption = make(place.area, place.parentId)
    if (options.some((option) => option.key === folderOption.key)) continue
    const index = options.findIndex((option) => sameArea(option.area, place.area) && option.parentId === null)
    if (index < 0) continue
    options.splice(index + 1, 0, folderOption)
  }
  return options
}

/** 進來時所在位置對應的選項 key；沒有權限或找不到時用個人檔案區 */
export function defaultLocationKey(
  options: readonly StorageLocation[],
  origin: { area: FileArea; parentId: string | null } | null,
): string {
  if (origin) {
    const key = locationKey(origin.area, origin.parentId)
    if (options.some((option) => option.key === key)) return key
  }
  return options[0].key
}
