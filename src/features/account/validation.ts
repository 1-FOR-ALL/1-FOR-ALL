/** 帳號資訊的輸入格式檢查（純函式） */

export type FieldResult<T> = { ok: true; value: T } | { ok: false; error: string }

export const EMAIL_FORMAT_ERROR = 'Email 格式不正確，例：name@company.com'
export const PHONE_FORMAT_ERROR = '電話只能包含數字、空白與 - +'

export function validateEmail(input: string): FieldResult<string> {
  const value = input.trim()
  if (value === '') return { ok: false, error: '請輸入 Email' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { ok: false, error: EMAIL_FORMAT_ERROR }
  return { ok: true, value }
}

/** 電話選填：去掉前後空白，只能包含數字、空白、- +（與人員帳號後臺相同）；空白代表不填 */
export function validatePhone(input: string): FieldResult<string> {
  const value = input.trim()
  if (!/^[0-9+\-\s]*$/.test(value)) return { ok: false, error: PHONE_FORMAT_ERROR }
  return { ok: true, value }
}

export type PasswordRuleId = 'length' | 'upper' | 'lower' | 'digit' | 'symbol' | 'history'

export interface PasswordRule {
  id: PasswordRuleId
  label: string
  /** 提示列「尚未符合」用的簡短名稱 */
  shortLabel: string
}

export const PASSWORD_RULES: PasswordRule[] = [
  { id: 'length', label: '至少 8 個字元', shortLabel: '至少 8 個字元' },
  { id: 'upper', label: '包含大寫英文字母', shortLabel: '包含大寫英文字母' },
  { id: 'lower', label: '包含小寫英文字母', shortLabel: '包含小寫英文字母' },
  { id: 'digit', label: '包含數字', shortLabel: '包含數字' },
  { id: 'symbol', label: '包含特殊符號（如 ! @ # $）', shortLabel: '包含特殊符號' },
  { id: 'history', label: '不可與前 3 次密碼相同', shortLabel: '不可與前 3 次密碼相同' },
]

/** 每條規則是否符合；history 為最近 3 次密碼（含目前密碼） */
export function passwordRules(password: string, history: string[]): Record<PasswordRuleId, boolean> {
  return {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9\s]/.test(password),
    history: !history.includes(password),
  }
}

/** 後端模式：後端只要求新密碼不可與目前密碼相同（以輸入的舊密碼判斷） */
export const CURRENT_PASSWORD_RULE_LABEL = '不可與目前密碼相同'

/** 規則的顯示文字；historyLabel 有給時取代「不可與前 3 次密碼相同」 */
export function passwordRuleList(historyLabel?: string): PasswordRule[] {
  if (!historyLabel) return PASSWORD_RULES
  return PASSWORD_RULES.map((rule) => (rule.id === 'history' ? { ...rule, label: historyLabel, shortLabel: historyLabel } : rule))
}

export function unmetRules(password: string, history: string[], historyLabel?: string): PasswordRule[] {
  const result = passwordRules(password, history)
  return passwordRuleList(historyLabel).filter((rule) => !result[rule.id])
}

export interface PasswordForm {
  current: string
  next: string
  confirm: string
}

export interface PasswordFormErrors {
  current?: string
  next?: string
  confirm?: string
  /** 頁面下方的提示列；field 為造成它的欄位，編輯該欄位時才消失 */
  banner?: { title: string; message: string; field: 'current' | 'next' }
}

export const NEW_PASSWORD_RULE_ERROR = '新密碼未符合密碼規則，請參考右側說明'
export const CONFIRM_MISMATCH_ERROR = '兩次輸入的新密碼不一致'
export const OLD_PASSWORD_ERROR = '舊密碼錯誤，請重新輸入'
export const OLD_PASSWORD_BANNER = { title: '舊密碼錯誤', message: '請確認舊密碼後重新輸入', field: 'current' as const }

/** 送出前的表單檢查（不比對舊密碼是否正確）；沒有錯誤時回傳空物件 */
export function validatePasswordForm(form: PasswordForm, history: string[], historyLabel?: string): PasswordFormErrors {
  const errors: PasswordFormErrors = {}
  if (form.current === '') errors.current = '請輸入舊密碼'
  if (form.next === '') {
    errors.next = '請輸入新密碼'
  } else {
    const unmet = unmetRules(form.next, history, historyLabel)
    if (unmet.length > 0) {
      errors.next = NEW_PASSWORD_RULE_ERROR
      errors.banner = {
        title: '新密碼不符合規則',
        message: `尚未符合：${unmet.map((rule) => rule.shortLabel).join('、')}`,
        field: 'next',
      }
    }
  }
  if (form.confirm === '') errors.confirm = '請再次輸入新密碼'
  else if (form.next !== '' && form.confirm !== form.next) errors.confirm = CONFIRM_MISMATCH_ERROR
  return errors
}

export function hasErrors(errors: PasswordFormErrors): boolean {
  return Object.keys(errors).length > 0
}

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024
const AVATAR_TYPES = ['image/jpeg', 'image/png']

/** 1.2 MB（四捨五入到小數一位） */
export function formatMegabytes(bytes: number): string {
  return `${(Math.round((bytes / (1024 * 1024)) * 10) / 10).toFixed(1)} MB`
}

export function avatarFileError(file: { name: string; type: string; size: number }): string | null {
  if (AVATAR_TYPES.includes(file.type) && file.size <= AVATAR_MAX_BYTES) return null
  return `無法使用此檔案：${file.name}（${formatMegabytes(file.size)}）。頭像僅支援 JPG / PNG，且檔案大小須在 2MB 以內，請重新選擇。`
}
