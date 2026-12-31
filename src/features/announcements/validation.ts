import type { Department } from '../../types'
import { countChars, parseLocalDateTime } from '../broadcasts/validation'
import type { Announcement, AnnouncementScope } from './types'

export { countChars, parseLocalDateTime }

/** 表單的值；publish_at、expire_at 為 <input type="datetime-local"> 的 YYYY-MM-DDTHH:mm 字串 */
export interface AnnouncementFormValues {
  title: string
  scope: AnnouncementScope
  department_id: Department | ''
  publish_mode: 'now' | 'scheduled'
  publish_at: string
  expire_at: string
  is_pinned: boolean
  content: string
}

export type AnnouncementFormField = 'title' | 'department_id' | 'publish_at' | 'expire_at' | 'content'
export type AnnouncementFormErrors = Partial<Record<AnnouncementFormField, string>>

export interface ValidateOptions {
  /**
   * 拿來和表單時間比較的現在時間。示範模式給這台電腦的時間。
   * 後端模式給 null：前端拿不到後端的時間，這台電腦的時間不準時會把合法的時間擋下，所以所有「是否早於現在」的判斷
   * （發布時間已過、下架時間已過、立即發布時以現在為起點的先後順序）都交給後端，
   * 這裡只檢查必填、格式，以及發布時間確定時（排程，或已發布鎖定的原發布時間）的先後順序。
   */
  now: Date | null
  mode: 'create' | 'edit' | 'republish'
  /** 編輯時的原始公告 */
  original?: Announcement
  /** 編輯時原始公告是否為已發布：發布時間鎖定、下架時間需晚於現在 */
  originalIsPublished?: boolean
  /**
   * 目前使用者可發布的部門（與部門下拉相同，見 departmentOptions）。
   * 有給時，範圍為部門的公告必須選在清單內；已發布公告的範圍鎖定，不必給。
   */
  allowedDepartments?: Department[]
}

export const TITLE_MAX = 50
export const CONTENT_MAX = 2000

/**
 * 送出時的欄位檢查，回傳各欄位的錯誤訊息；沒有錯誤時回傳空物件。
 * 規則見 design「欄位檢查集中在一個純函式」。
 */
export function validateAnnouncementForm(form: AnnouncementFormValues, options: ValidateOptions): AnnouncementFormErrors {
  const { now, original, originalIsPublished } = options
  const errors: AnnouncementFormErrors = {}

  const title = form.title.trim()
  if (!title) errors.title = '請輸入標題'
  else if (countChars(title) > TITLE_MAX) errors.title = `標題最多 ${TITLE_MAX} 字`

  if (form.scope === 'department') {
    if (!form.department_id) errors.department_id = '請選擇部門'
    else if (options.allowedDepartments && !options.allowedDepartments.includes(form.department_id)) {
      errors.department_id = '你沒有在此部門發布公告的權限，請改選其他部門'
    }
  }

  // 實際發布時間：已發布的公告鎖定原發布時間；立即發布為現在（now 為 null 時不知道，由後端判斷）；排程為欄位值
  const publishLocked = options.mode === 'edit' && originalIsPublished && original
  let publish: Date | null
  if (publishLocked) {
    publish = new Date(original.publish_at)
  } else if (form.publish_mode === 'now') {
    publish = now
  } else {
    publish = parseLocalDateTime(form.publish_at)
    if (!publish) errors.publish_at = '請選擇發布時間'
    else if (now && publish.getTime() < now.getTime()) errors.publish_at = '發布時間不可早於現在'
  }

  const expire = parseLocalDateTime(form.expire_at)
  if (!expire) errors.expire_at = '請選擇下架時間'
  else if (publishLocked && now && expire.getTime() <= now.getTime()) errors.expire_at = '下架時間不能早於現在'
  else if (publish && !errors.publish_at && expire.getTime() <= publish.getTime()) errors.expire_at = '下架時間不能早於發布時間'

  const content = form.content.trim()
  if (!content) errors.content = '請輸入內文'
  else if (countChars(content) > CONTENT_MAX) errors.content = `內文最多 ${CONTENT_MAX} 字`

  return errors
}
