import { ApiError } from '../../../lib/api/client'
import type { FileArea, FileItem } from '../domain/types'

/**
 * 後端模式的檔案管理：後端 /api/files 回傳的資料型別與轉換（見 docs/spectra/changes/files-api 的 design.md）。
 * bigint 的 id 以字串回傳。
 */

/** GET /api/files 的一個項目（GET /api/files/:id 另外有 body） */
export interface FileItemDto {
  id: string
  kind: 'file' | 'folder' | 'doc'
  area: 'personal' | 'department' | 'project'
  department_id: string | null
  project_id: string | null
  parent_id: string | null
  name: string
  /** 含點的副檔名；資料夾與線上文件為空字串 */
  ext: string
  category: string | null
  version: string | null
  /** YYYY-MM-DD；資料夾為 null */
  date: string | null
  size: number | null
  mime_type: string | null
  template: string | null
  confidential: boolean
  uploader_id: string
  uploader_name: string | null
  created_at: string
  updated_at: string
  body?: string | null
  /** 登入者對這個項目的權限：開啟（預覽、下載、列印、複製）、變更（改名、刪除、編輯）、派發 */
  can_open?: boolean
  can_edit?: boolean
  can_dispatch?: boolean
}

const BAD_RESPONSE = '伺服器回應的格式不正確'
const badResponse = () => new ApiError(0, BAD_RESPONSE)

const KINDS: readonly FileItem['kind'][] = ['file', 'folder', 'doc']

/** 十進位正整數的 id（字串或數字），其他一律回傳 null */
export function positiveId(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? value : null
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

const idString = (value: unknown): string | null => (positiveId(value) === null ? null : String(value))
const textOr = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback)
/** 後端的權限旗標；缺少時視為允許（規格），有給但不是布林值時視為不允許，避免格式異常時誤開操作入口 */
const flag = (value: unknown): boolean => (value === undefined ? true : value === true)

/** ISO 時間在台北時區的日期 YYYY-MM-DD；無法解析時回傳 null */
function taipeiDate(iso: unknown): string | null {
  if (typeof iso !== 'string') return null
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  // en-CA 的日期格式就是 YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(time)
}

/**
 * 後端項目 → FileItem（標記 remote）。area 是讀取時的檔案區。
 * 缺必要欄位或型別錯誤時丟出 ApiError(0, '伺服器回應的格式不正確')。
 */
export function fileItemOf(value: unknown, area: FileArea): { item: FileItem; uploaderName: string | null } {
  if (typeof value !== 'object' || value === null) throw badResponse()
  const dto = value as Record<string, unknown>
  const id = idString(dto.id)
  const uploaderId = positiveId(dto.uploader_id)
  const kind = dto.kind as FileItem['kind']
  if (id === null || uploaderId === null || !KINDS.includes(kind) || typeof dto.name !== 'string' || typeof dto.ext !== 'string') {
    throw badResponse()
  }
  let parentId: string | null = null
  if (dto.parent_id !== null && dto.parent_id !== undefined) {
    parentId = idString(dto.parent_id)
    if (parentId === null) throw badResponse()
  }
  const date = typeof dto.date === 'string' ? dto.date : taipeiDate(dto.created_at)
  if (date === null) throw badResponse()

  const item: FileItem = {
    id,
    kind,
    area,
    parentId,
    name: dto.name,
    // 線上文件在後端沒有副檔名，畫面上和示範模式一樣顯示 .docx
    ext: kind === 'doc' ? '.docx' : dto.ext,
    category: textOr(dto.category, kind === 'folder' ? '資料夾' : ''),
    version: textOr(dto.version, ''),
    date,
    size: typeof dto.size === 'number' && Number.isFinite(dto.size) ? dto.size : 0,
    uploaderId,
    confidential: dto.confidential === true,
    remote: true,
    access: { open: flag(dto.can_open), edit: flag(dto.can_edit), dispatch: flag(dto.can_dispatch) },
  }
  if (typeof dto.mime_type === 'string' && dto.mime_type) item.mimeType = dto.mime_type
  return { item, uploaderName: typeof dto.uploader_name === 'string' ? dto.uploader_name : null }
}
