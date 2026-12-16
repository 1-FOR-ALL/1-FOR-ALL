import { useAuth, type AuthContextValue } from '../../../auth/authContext'

/** 測試用：每次渲染把 useAuth() 的值交給 onAuth，讓測試讀取共用外框的登入狀態 */
export function AuthProbe({ onAuth }: { onAuth: (value: AuthContextValue) => void }) {
  onAuth(useAuth())
  return null
}
