/** 登入模組的網址 */
export const loginPaths = {
  signIn: '/login',
  changePassword: '/login/change-password',
  forgot: '/forgot-password',
  sent: '/forgot-password/sent',
  mail: '/forgot-password/mail',
  reset: '/reset-password',
} as const

/** 登入完成後前往的頁面 */
export const HOME_PATH = '/'

export const withToken = (path: string, token: string) => `${path}?token=${encodeURIComponent(token)}`
