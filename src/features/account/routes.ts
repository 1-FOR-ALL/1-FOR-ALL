/** 帳號資訊的路徑；不在側欄選單，從側欄個人區的齒輪進入 */
export const ACCOUNT_PATH = '/account'

export const accountPaths = {
  home: ACCOUNT_PATH,
  profile: `${ACCOUNT_PATH}/profile`,
  profileEdit: `${ACCOUNT_PATH}/profile/edit`,
  security: `${ACCOUNT_PATH}/security`,
  password: `${ACCOUNT_PATH}/security/password`,
} as const

/** 子頁頁籤以區段為單位：個人資訊（含編輯資料）、密碼與隱私（含變更密碼） */
export type SectionKey = 'profile' | 'security'

export const sectionLabels: Record<SectionKey, string> = {
  profile: '個人資訊',
  security: '密碼與隱私',
}

export const sectionRoots: Record<SectionKey, string> = {
  profile: accountPaths.profile,
  security: accountPaths.security,
}
