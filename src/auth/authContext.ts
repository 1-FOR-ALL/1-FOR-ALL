import { createContext, useContext } from 'react'

export interface AuthContextValue {
  /** 登入者的使用者 id；未登入為 null */
  userId: number | null
  /** 以指定使用者登入；id 對不到 mock 使用者時不做任何事 */
  signIn: (userId: number) => void
  /** 登出 */
  signOut: () => void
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
