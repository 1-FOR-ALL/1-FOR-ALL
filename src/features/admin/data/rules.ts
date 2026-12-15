import { departmentLabels, roleLabels, type Department, type Role } from '../../../types'
import type { AdminUser, UserDraft } from './types'

export type DraftErrors = Partial<Record<keyof UserDraft, string>>

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^[0-9+\-\s]*$/
const length = (text: string) => [...text].length

export function emptyDraft(): UserDraft {
  return { name: '', email: '', role: '', department: '', jobTitle: '', phone: '' }
}

export function draftFromUser(user: AdminUser): UserDraft {
  return {
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department ?? '',
    jobTitle: user.jobTitle,
    phone: user.phone,
  }
}

export function sameDraft(a: UserDraft, b: UserDraft): boolean {
  return (Object.keys(a) as (keyof UserDraft)[]).every((key) => a[key] === b[key])
}

/** 部門裡啟用中的主管（可排除某位人員）；停用中的主管不算 */
export function activeManagerOf(users: AdminUser[], department: Department, exceptId?: number): AdminUser | undefined {
  return users.find((user) => user.id !== exceptId && user.status === 'active' && user.role === 'manager' && user.department === department)
}

/** 「業務部已有主管陳志豪」 */
export function managerConflictText(department: Department, manager: AdminUser): string {
  return `${departmentLabels[department]}已有主管${manager.name}`
}

/**
 * 依目前資料檢查表單；回傳每個欄位的錯誤訊息，空物件代表通過。
 * editing 為正在編輯的人員（新增時省略）：自己的 Email 不算重複，主管規則依這位人員目前的啟用狀態判斷。
 */
export function validateUserDraft(draft: UserDraft, users: AdminUser[], editing?: AdminUser): DraftErrors {
  const errors: DraftErrors = {}
  const others = users.filter((user) => user.id !== editing?.id)

  const name = draft.name.trim()
  if (!name) errors.name = '請輸入姓名'
  else if (length(name) > 20) errors.name = '姓名最多 20 字'

  const email = draft.email.trim()
  if (!email) errors.email = '請輸入 Email'
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'Email 格式不正確'
  else if (others.some((user) => user.email.toLowerCase() === email.toLowerCase())) errors.email = '這個 Email 已有人使用'

  if (!draft.role) errors.role = '請選擇角色'
  else if (draft.role !== 'admin') {
    if (!draft.department) errors.department = '請選擇部門'
    else if (draft.role === 'manager' && (editing?.status ?? 'active') === 'active') {
      const manager = activeManagerOf(others, draft.department)
      if (manager) errors.department = managerConflictText(draft.department, manager)
    }
  }

  if (length(draft.jobTitle.trim()) > 30) errors.jobTitle = '職稱最多 30 字'
  if (!PHONE_PATTERN.test(draft.phone)) errors.phone = '電話只能包含數字與 - +'
  return errors
}

/**
 * 編輯時只套用使用者改過的欄位：original 是開始編輯時的資料，latest 是儲存裡的最新資料。
 * 其他分頁在這段期間改過、但這次沒動的欄位保留最新值。
 */
export function mergeDraft(original: UserDraft, draft: UserDraft, latest: UserDraft): UserDraft {
  const merged = { ...latest }
  for (const key of Object.keys(draft) as (keyof UserDraft)[]) {
    if (draft[key] !== original[key]) (merged as Record<keyof UserDraft, string>)[key] = draft[key]
  }
  if (merged.role === 'admin') merged.department = ''
  return merged
}

/** 把通過檢查的表單內容套到人員資料上（去掉前後空白；管理員沒有部門） */
export function applyDraft(draft: UserDraft, base: Pick<AdminUser, 'id' | 'uid' | 'status'>): AdminUser {
  const role = draft.role || 'employee'
  return {
    id: base.id,
    uid: base.uid,
    name: draft.name.trim(),
    email: draft.email.trim(),
    role,
    department: role === 'admin' ? null : draft.department || null,
    jobTitle: draft.jobTitle.trim(),
    phone: draft.phone.trim(),
    status: base.status,
  }
}

/**
 * 操作者能不能變更這位人員（編輯、停用、啟用、重設密碼）：管理員都可以；
 * 其他可進入後臺的人（人資部主管）不能變更管理員帳號。
 */
export function canManageUser(actorRole: Role, user: Pick<AdminUser, 'role'>): boolean {
  return actorRole === 'admin' || user.role !== 'admin'
}

/** 操作者能指定的角色：只有管理員能把人設成管理員 */
export function assignableRoles(actorRole: Role): Role[] {
  const all = Object.keys(roleLabels) as Role[]
  return actorRole === 'admin' ? all : all.filter((role) => role !== 'admin')
}

export const ADMIN_ONLY_TEXT = '只有管理員可以變更管理員帳號'
export const ADMIN_ROLE_ONLY_TEXT = '只有管理員可以設定管理員角色'

/** 不能停用自己，也不能再停用已停用的人員 */
export function canDisable(user: AdminUser, currentUserId: number): boolean {
  return user.status === 'active' && user.id !== currentUserId
}

/** 啟用停用中的主管時，同部門不可已有啟用中的主管；被擋下時回傳原因（例如「業務部已有主管王小明」） */
export function canEnable(user: AdminUser, users: AdminUser[]): { ok: true } | { ok: false; reason: string } {
  if (user.role === 'manager' && user.department) {
    const manager = activeManagerOf(users, user.department, user.id)
    if (manager) return { ok: false, reason: managerConflictText(user.department, manager) }
  }
  return { ok: true }
}
