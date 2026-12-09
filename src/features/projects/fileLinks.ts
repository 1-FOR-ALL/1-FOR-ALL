import { areaLabel } from '../files/domain/listing'
import { locationKey, type StorageLocation } from '../files/domain/locations'
import type { FileArea } from '../files/domain/types'
import { filePaths, homeHref } from '../files/routes'
import type { Project } from './types'

/*
 * 專案頁和檔案管理之間的連結與位置；網址一律用檔案管理 routes.ts 的函式組出來，不自己拼字串。
 */

/** 這個專案在檔案管理的專案檔案區 */
export function projectFileArea(projectId: string): FileArea {
  return { type: 'project', projectId }
}

/** 檔案管理裡這個專案的檔案區（搜尋、資料夾、派發在那裡做） */
export function projectFilesHref(projectId: string): string {
  return homeHref({ area: 'project', projectId })
}

/** 檔案管理裡這個專案的某個資料夾 */
export function projectFolderHref(projectId: string, folderId: string): string {
  return homeHref({ area: 'project', projectId, folderId })
}

/** 檔案管理的文件編輯頁 */
export function editDocumentHref(documentId: string): string {
  return filePaths.editDocument(documentId)
}

/** 在專案頁上傳、新增文件時唯一的存放位置：這個專案的專案檔案區最上層 */
export function projectStorageLocation(project: Pick<Project, 'id' | 'name'>): StorageLocation {
  const area = projectFileArea(project.id)
  return { key: locationKey(area, null), label: areaLabel(area, [project]), area, parentId: null }
}
