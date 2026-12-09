import { departmentLabels } from '../../../types'
import { fullName, sameName } from './format'
import type { FileArea, FileItem, Project } from './types'

export const PAGE_SIZE = 10

export function sameArea(a: FileArea, b: FileArea): boolean {
  if (a.type !== b.type) return false
  switch (a.type) {
    case 'personal':
      return a.ownerId === (b as typeof a).ownerId
    case 'project':
      return a.projectId === (b as typeof a).projectId
    case 'department':
      return a.department === (b as typeof a).department
  }
}

/** 檔案區名稱：個人檔案區、業務部檔案區、專案檔案區／Q4 行銷活動 */
export function areaLabel(area: FileArea, projects: readonly Project[]): string {
  switch (area.type) {
    case 'personal':
      return '個人檔案區'
    case 'department':
      return `${departmentLabels[area.department]}檔案區`
    case 'project':
      return `專案檔案區／${projects.find((project) => project.id === area.projectId)?.name ?? '未知專案'}`
  }
}

/** 資料夾在前，同類依日期新到舊，日期相同依名稱 */
export function compareItems(a: FileItem, b: FileItem): number {
  const folderA = a.kind === 'folder' ? 0 : 1
  const folderB = b.kind === 'folder' ? 0 : 1
  if (folderA !== folderB) return folderA - folderB
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return fullName(a).localeCompare(fullName(b), 'zh-Hant')
}

/** 某檔案區某資料夾（null = 根目錄）裡的項目，已排序 */
export function itemsIn(items: readonly FileItem[], area: FileArea, parentId: string | null): FileItem[] {
  return items.filter((item) => sameArea(item.area, area) && item.parentId === parentId).sort(compareItems)
}

export function pageCountOf(total: number, size = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size))
}

/** 把頁碼限制在 1～總頁數 */
export function clampPage(page: number, total: number, size = PAGE_SIZE): number {
  return Math.min(Math.max(1, page), pageCountOf(total, size))
}

export function pageSlice<T>(list: readonly T[], page: number, size = PAGE_SIZE): T[] {
  const current = clampPage(page, list.length, size)
  return list.slice((current - 1) * size, current * size)
}

/** 從根目錄到該資料夾（含）的資料夾路徑 */
export function folderPath(items: readonly FileItem[], area: FileArea | null, folderId: string | null): FileItem[] {
  const path: FileItem[] = []
  if (!area) return path
  let id = folderId
  const seen = new Set<string>()
  while (id !== null && !seen.has(id)) {
    seen.add(id)
    // 只認目前檔案區的資料夾：其他檔案區的資料夾連結（例如換帳號後的舊連結）視為根目錄
    const folder = items.find((item) => item.id === id && item.kind === 'folder' && sameArea(item.area, area))
    if (!folder) break
    path.unshift(folder)
    id = folder.parentId
  }
  return path
}

/** 資料夾底下所有層的項目（不含資料夾本身） */
export function descendantsOf(items: readonly FileItem[], folderId: string): FileItem[] {
  const result: FileItem[] = []
  const queue = [folderId]
  while (queue.length > 0) {
    const parent = queue.shift()!
    for (const item of items) {
      if (item.parentId === parent) {
        result.push(item)
        if (item.kind === 'folder') queue.push(item.id)
      }
    }
  }
  return result
}

/** 專案卡片：檔案數（不含資料夾）與最後更新日 */
export function projectStats(items: readonly FileItem[], projectId: string): { count: number; latest: string | null } {
  return areaStats(items, { type: 'project', projectId })
}

/** 檔案區的檔案數（不含資料夾）與最新日期 */
export function areaStats(items: readonly FileItem[], area: FileArea): { count: number; latest: string | null } {
  const files = items.filter((item) => sameArea(item.area, area) && item.kind !== 'folder')
  const latest = files.reduce<string | null>((max, item) => (max === null || item.date > max ? item.date : max), null)
  return { count: files.length, latest }
}

/** 檔案區內用過的分類（不含資料夾），依中文排序 */
export function categoriesIn(items: readonly FileItem[], area: FileArea): string[] {
  const set = new Set(items.filter((item) => item.kind !== 'folder' && sameArea(item.area, area)).map((item) => item.category))
  return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hant'))
}

export const ALL_CATEGORIES = '__all__'

/**
 * 關鍵字搜尋與分類篩選：整個檔案區（含子資料夾），不含資料夾；
 * 關鍵字比對完整檔名、不分大小寫，空白關鍵字代表不限。
 */
export function searchItems(items: readonly FileItem[], area: FileArea, keyword: string, category: string): FileItem[] {
  const needle = keyword.trim().toLowerCase()
  return items
    .filter(
      (item) =>
        item.kind !== 'folder' &&
        sameArea(item.area, area) &&
        (needle === '' || fullName(item).toLowerCase().includes(needle)) &&
        (category === ALL_CATEGORIES || item.category === category),
    )
    .sort(compareItems)
}

/** 同一位置是否已有同名資料夾（忽略大小寫與前後空白） */
export function folderNameTaken(
  items: readonly FileItem[],
  area: FileArea,
  parentId: string | null,
  name: string,
  exceptId?: string,
): boolean {
  return items.some(
    (item) =>
      item.kind === 'folder' &&
      item.id !== exceptId &&
      item.parentId === parentId &&
      sameArea(item.area, area) &&
      sameName(item.name, name),
  )
}

/** 同一位置是否已有同名同副檔名的檔案 */
export function fileNameTaken(
  items: readonly FileItem[],
  area: FileArea,
  parentId: string | null,
  name: string,
  ext: string,
  exceptId?: string,
): boolean {
  return items.some(
    (item) =>
      item.kind !== 'folder' &&
      item.id !== exceptId &&
      item.parentId === parentId &&
      sameArea(item.area, area) &&
      sameName(item.name, name) &&
      sameName(item.ext, ext),
  )
}

/** 副本名稱：「名稱 (副本)」，已存在時「名稱 (副本 2)」、「名稱 (副本 3)」… */
export function copyName(items: readonly FileItem[], area: FileArea, parentId: string | null, name: string, ext: string): string {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? `${name} (副本)` : `${name} (副本 ${n})`
    if (!fileNameTaken(items, area, parentId, candidate, ext)) return candidate
  }
}

/** 名稱在目的地不衝突就用原名，否則套用副本規則（派發用） */
export function freeName(items: readonly FileItem[], area: FileArea, parentId: string | null, name: string, ext: string): string {
  return fileNameTaken(items, area, parentId, name, ext) ? copyName(items, area, parentId, name, ext) : name
}

/** 資料夾是否還在且屬於這個檔案區；根目錄（null）一律存在 */
export function folderExists(items: readonly FileItem[], area: FileArea, folderId: string | null): boolean {
  if (folderId === null) return true
  return items.some((item) => item.id === folderId && item.kind === 'folder' && sameArea(item.area, area))
}
