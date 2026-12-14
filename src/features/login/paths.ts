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
 * 登入頁 → 強制改密碼頁的 location state：臨時通行，以及共用外框導向登入頁時帶的原本頁面（from）。
 * from 只在最後導向時以 safeRedirectTarget 檢查，這裡原樣傳遞。
 */
export interface SignInFlowState {
  ticket: string
  from?: unknown
}

/** 強制改密碼頁的臨時通行在頁面開著時失效，導回登入頁時說明原因 */
export type SignInNotice = 'passwordChanged' | 'timeout'

/** 導向登入頁的 location state：原本要去的頁面，以及要顯示的說明 */
export interface SignInPageState {
  from?: unknown
  notice?: SignInNotice
}

export const withToken = (path: string, token: string) => `${path}?token=${encodeURIComponent(token)}`
