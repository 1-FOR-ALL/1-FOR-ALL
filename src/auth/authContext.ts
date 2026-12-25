import { createContext, useContext } from 'react'

export interface AuthContextValue {
  /** 登入者的使用者 id；未登入為 null */
  userId: number | null
  /**
   * 以指定使用者登入；id 對不到 mock 使用者時不做任何事。
   * 改用後端 API 時，id 必須是已經用 writeApiSession 存好的登入憑證裡的登入者（見 src/auth/apiSession.ts）
   */
  signIn: (userId: number) => void
  /** 登出 */
  signOut: () => void
  /**
   * 這個分頁已登出，但共用的登入紀錄清不掉（瀏覽器拒絕刪除也拒絕改寫），其他分頁可能仍保持登入。
   * 登入頁用來提示使用者；其他分頁登入或登出、或在這個分頁再登入後就不再成立。
   * 選用欄位：測試裡自己組的假登入狀態不用補，沒有值視為 false。
   */
  otherTabsMayStillBeSignedIn?: boolean
  /**
   * 改用後端 API 時：這個頁面是因為登入憑證到期或被後端拒絕而登出，不是使用者自己登出。
   * 導向登入頁時照樣記住原本的頁面，登入頁用來提示重新登入；再登入、自己登出或重新整理後就不成立。
   * 選用欄位：沒有值視為 false。
   */
  sessionEnded?: boolean
  /**
   * 改用後端 API 時：載入時讀不到共用的登入憑證（瀏覽器暫時拒絕讀取），還不知道有沒有登入，正在補讀。
   * 這期間 userId 是 null，但需登入的頁面不可因此導向登入頁（守衛先不顯示任何東西）；
   * 讀到結果、補讀幾次仍讀不到（改導向登入頁，仍可登入）、或在這個頁面登入／登出後變回 false。
   * 選用欄位：沒有值視為 false。
   */
  checking?: boolean
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/** 讀取登入狀態；任何頁面（包含不需登入的頁面）都可以使用 */
export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth 必須在 <AuthProvider> 裡使用')
  }
  return value
}
