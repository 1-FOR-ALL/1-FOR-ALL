import { authorizedRequest, userOfEmployee, type EmployeeDto } from '../../../auth/authApi'
import { ApiError } from '../../../lib/api/client'
import type { Department, User } from '../../../types'
import type { DocTemplate } from '../domain/types'
import { positiveId } from './apiFiles'

/**
 * 後端模式的檔案 API 呼叫（後端 src/routes/files.ts），全部經過 authorizedRequest 帶上登入憑證。
 * 回傳後端原本的資料（未轉換）；轉成 FileItem 見 apiFiles.ts，錯誤訊息見 apiErrors.ts。
 */

/** 後端的檔案區：部門、專案用後端的數字 id */
export type RemoteArea = { area: 'personal' } | { area: 'department'; department_id: number } | { area: 'project'; project_id: number }

const badResponse = () => new ApiError(0, '伺服器回應的格式不正確')
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function areaParams(area: RemoteArea): URLSearchParams {
  const params = new URLSearchParams({ area: area.area })
  if (area.area === 'department') params.set('department_id', String(area.department_id))
  if (area.area === 'project') params.set('project_id', String(area.project_id))
  return params
}

/** 上層資料夾 id 轉成後端的數字；根目錄為 null */
function parentNumber(parentId: string | null): number | null {
  if (parentId === null) return null
  const id = positiveId(parentId)
  if (id === null) throw new ApiError(404, 'Folder not found', 'FOLDER_NOT_FOUND')
  return id
}

export interface AreaListing {
  canUpload: boolean
  canCreateFolder: boolean
  /** 未轉換的項目 */
  items: unknown[]
}

/** GET /api/files?area=… —— 整個檔案區的項目（不分層） */
export async function listArea(area: RemoteArea, signal?: AbortSignal): Promise<AreaListing> {
  const data = await authorizedRequest<unknown>(`/api/files?${areaParams(area)}`, signal ? { signal } : {})
  if (!isRecord(data) || !Array.isArray(data.items)) throw badResponse()
  return { canUpload: data.can_upload === true, canCreateFolder: data.can_create_folder === true, items: data.items }
}

export interface UploadFields {
  file: File
  name: string
  category: string
  /** 選填；空字串代表沒填 */
  version: string
  date: string
}

/** POST /api/files/upload?area=…&parent_id=… —— 上傳一個檔案（multipart） */
export function uploadFile(area: RemoteArea, parentId: string | null, fields: UploadFields): Promise<unknown> {
  const params = areaParams(area)
  const parent = parentNumber(parentId)
  if (parent !== null) params.set('parent_id', String(parent))
  const form = new FormData()
  form.append('file', fields.file)
  form.append('name', fields.name)
  form.append('category', fields.category)
  form.append('version', fields.version)
  form.append('date', fields.date)
  return authorizedRequest<unknown>(`/api/files/upload?${params}`, { method: 'POST', body: form })
}

function areaBody(area: RemoteArea, parentId: string | null): Record<string, unknown> {
  return { ...area, parent_id: parentNumber(parentId) }
}

/** POST /api/files/folders */
export function createFolder(area: RemoteArea, parentId: string | null, name: string): Promise<unknown> {
  return authorizedRequest<unknown>('/api/files/folders', { method: 'POST', body: { ...areaBody(area, parentId), name } })
}

export interface DocumentFields {
  template: DocTemplate
  title: string
  date: string
  body: string
}

/** POST /api/files/documents —— 版本從 v1.0 開始 */
export function createDocument(area: RemoteArea, parentId: string | null, fields: DocumentFields): Promise<unknown> {
  return authorizedRequest<unknown>('/api/files/documents', { method: 'POST', body: { ...areaBody(area, parentId), ...fields } })
}

/** PUT /api/files/documents/:id —— version 是開始編輯時的版本，別人先存了新版本時回 409 STALE_DATA */
export function saveDocument(id: string, fields: DocumentFields, version: string): Promise<unknown> {
  return authorizedRequest<unknown>(`/api/files/documents/${encodeURIComponent(id)}`, { method: 'PUT', body: { ...fields, version } })
}

/** GET /api/files/:id —— 單一項目，線上文件含內文 body */
export function getItem(id: string): Promise<unknown> {
  return authorizedRequest<unknown>(`/api/files/${encodeURIComponent(id)}`)
}

/** POST /api/files/:id/copy —— 複製到同一個資料夾，回傳副本（名稱由後端決定） */
export function copyItem(id: string): Promise<unknown> {
  return authorizedRequest<unknown>(`/api/files/${encodeURIComponent(id)}/copy`, { method: 'POST' })
}

/** GET /api/files/:id/download —— 短效網址；inline 為 true 時給預覽用（只有部分類型會在瀏覽器直接顯示） */
export async function downloadUrl(id: string, inline: boolean): Promise<string> {
  const data = await authorizedRequest<unknown>(`/api/files/${encodeURIComponent(id)}/download?inline=${inline}`)
  if (!isRecord(data) || typeof data.url !== 'string' || !data.url) throw badResponse()
  return data.url
}

/** PATCH /api/files/:id —— 重新命名 */
export function renameItem(id: string, name: string): Promise<unknown> {
  return authorizedRequest<unknown>(`/api/files/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name } })
}

/** DELETE /api/files/:id —— 資料夾連同內容一起刪除；成功為 204 */
export async function deleteItem(id: string): Promise<void> {
  await authorizedRequest<void>(`/api/files/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/** POST /api/files/dispatch —— 複製到每位對象的個人區根目錄 */
export async function dispatchFiles(fileIds: readonly string[], recipientIds: readonly number[], notify: boolean): Promise<void> {
  const ids = fileIds.map((id) => positiveId(id))
  // 不是後端的項目 id（不該發生）：當作檔案已不存在
  if (ids.some((id) => id === null)) throw new ApiError(404, 'File not found')
  await authorizedRequest<unknown>('/api/files/dispatch', {
    method: 'POST',
    body: { file_ids: ids, recipient_ids: [...recipientIds], notify },
  })
}

/** 前端的部門代號（後端部門名稱轉小寫後對應） */
export const DEPARTMENTS: readonly Department[] = ['hr', 'finance', 'sales', 'marketing', 'it']

/** GET /api/departments —— 前端部門代號 → 後端部門 id；前端不認得的部門略過 */
export async function listDepartments(): Promise<Map<Department, number>> {
  const data = await authorizedRequest<unknown>('/api/departments')
  if (!Array.isArray(data)) throw badResponse()
  const map = new Map<Department, number>()
  for (const row of data) {
    if (!isRecord(row) || typeof row.name !== 'string') continue
    const id = positiveId(row.id)
    const code = row.name.trim().toLowerCase() as Department
    if (id !== null && DEPARTMENTS.includes(code)) map.set(code, id)
  }
  return map
}

/** GET /api/directory —— 啟用中的員工；格式不對的那一筆略過 */
export async function listDirectory(): Promise<User[]> {
  const data = await authorizedRequest<unknown>('/api/directory')
  if (!Array.isArray(data)) throw badResponse()
  return data.flatMap((row) => {
    if (!isRecord(row) || typeof row.name !== 'string' || typeof row.job_grade !== 'string') return []
    try {
      return [userOfEmployee(row as unknown as EmployeeDto)]
    } catch {
      return []
    }
  })
}
