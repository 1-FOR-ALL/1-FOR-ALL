/** 登入模組的輸入檢查（純函式）；密碼規則與帳號資訊的變更密碼頁相同 */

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

/**
 * 改用後端 API 時「不可重複」那條規則的文字：後端只比對目前的密碼，沒有前 3 次的紀錄。
 * 傳給 PasswordRulesPanel 與 validateNewPassword 的 historyLabel；判斷方式不變（history 只放目前密碼）。
 */
export const CURRENT_PASSWORD_RULE_LABEL = '不可與目前密碼相同'

/** 規則的顯示文字；historyLabel 有給時取代「不可與前 3 次密碼相同」 */
export function passwordRuleList(historyLabel?: string): PasswordRule[] {
  if (historyLabel === undefined) return PASSWORD_RULES
  return PASSWORD_RULES.map((rule) => (rule.id === 'history' ? { ...rule, label: historyLabel, shortLabel: historyLabel } : rule))
}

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

export function unmetRules(password: string, history: string[], historyLabel?: string): PasswordRule[] {
  const result = passwordRules(password, history)
  return passwordRuleList(historyLabel).filter((rule) => !result[rule.id])
}

export interface NewPasswordForm {
  next: string
  confirm: string
}

export interface Notice {
  title: string
  message?: string
}

export interface NewPasswordErrors {
  next?: string
  confirm?: string
  /** 提示列；編輯新密碼時消失 */
  banner?: Notice
}

export const RULES_FIELD_ERROR = '新密碼未符合密碼規則，請參考下方說明'

export function validateNewPassword(form: NewPasswordForm, history: string[], historyLabel?: string): NewPasswordErrors {
  const errors: NewPasswordErrors = {}
  if (form.next === '') {
    errors.next = '請輸入新密碼'
  } else {
    const unmet = unmetRules(form.next, history, historyLabel)
    if (unmet.length > 0) {
      errors.next = RULES_FIELD_ERROR
      errors.banner = { title: '新密碼不符合規則', message: `尚未符合：${unmet.map((rule) => rule.shortLabel).join('、')}` }
    }
  }
  if (form.confirm === '') errors.confirm = '請再次輸入新密碼'
  else if (form.next !== '' && form.confirm !== form.next) errors.confirm = '兩次輸入的新密碼不一致'
  return errors
}

export function hasErrors(errors: NewPasswordErrors): boolean {
  return Boolean(errors.next || errors.confirm || errors.banner)
}

export const EMAIL_FORMAT_ERROR = 'Email 格式不正確，例：name@company.com'

/** Email 格式檢查；通過時回傳 null */
export function emailFormatError(input: string): string | null {
  const value = input.trim()
  if (value === '') return '請輸入 Email'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return EMAIL_FORMAT_ERROR
  return null
}

/** 保留 @ 前的第一個字元，其餘每個字元換成 *，網域不變 */
export function maskEmail(email: string): string {
  const at = email.indexOf('@')
  if (at <= 0) return email
  return `${email[0]}${'*'.repeat(at - 1)}${email.slice(at)}`
}
