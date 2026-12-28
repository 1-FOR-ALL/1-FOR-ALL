import { useLocation, useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { fromOf, loginPaths, type FromState } from '../paths'

/**
 * 忘記密碼（後端 API）：後端沒有自助重設密碼，請使用者聯絡管理員。
 * 示範用的重設流程只認得瀏覽器本機的示範帳號，後端的帳號進去會被說成「未綁定任何帳號」，所以改用後端時整個流程都換成這一頁。
 */
export function ApiForgotPasswordPage() {
  const navigate = useNavigate()
  // 從登入頁帶來的原本頁面：返回登入時原樣帶回去
  const from = fromOf(useLocation().state)
  return (
    <AuthScreen>
      <AuthCard>
        <CardTitle title="忘記密碼" />
        <Notice tone="info" title="請聯絡管理員協助重設密碼" message="管理員重設後，請用新的密碼登入，並依畫面指示變更密碼。" />
        <Button className="h-11 w-full" onClick={() => navigate(loginPaths.signIn, { state: { from } satisfies FromState })}>
          返回登入
        </Button>
      </AuthCard>
    </AuthScreen>
  )
}
