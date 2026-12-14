/** 登入模組的網址 */
export const loginPaths = {
  signIn: '/login',
  changePassword: '/login/change-password',
  forgot: '/forgot-password',
  sent: '/forgot-password/sent',
  mail: '/forgot-password/mail',
  reset: '/reset-password',
} as const

/**
 * 共用外框導向登入頁時帶的原本頁面（from）。登入模組的每一頁換頁時都原樣帶著它
 * （包含忘記密碼 → 已寄出 → 信件 → 設定新密碼 → 返回登入），只在最後導向時以 safeRedirectTarget 檢查。
 */
export interface FromState {
  from?: unknown
}

/** 從 location state 取出原本要去的頁面 */
export function fromOf(state: unknown): unknown {
  return typeof state === 'object' && state !== null ? (state as FromState).from : undefined
}

/**
 * 登入頁 → 強制改密碼頁的 location state：臨時通行與原本頁面。
 * changed：這張臨時通行已完成密碼變更；之後臨時通行過期再重新整理時，登入頁仍提示「密碼已更新」。
 */
export interface SignInFlowState extends FromState {
  ticket: string
  changed?: boolean
}

/** 強制改密碼頁的臨時通行失效時（頁面開著或重新整理時），導回登入頁時說明原因 */
export type SignInNotice = 'passwordChanged' | 'timeout'

/**
 * 導向登入頁的 location state：原本要去的頁面、要顯示的說明。
 * lockedUsername：在這一頁被鎖定的帳號；鎖定期間重新整理時恢復鎖定畫面。
 */
export interface SignInPageState extends FromState {
  notice?: SignInNotice
  lockedUsername?: string
}

export const withToken = (path: string, token: string) => `${path}?token=${encodeURIComponent(token)}`
