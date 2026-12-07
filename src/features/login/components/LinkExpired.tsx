import { useNavigate } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { loginPaths } from '../paths'
import { AuthCard, AuthScreen, CardTitle } from './ui'

/** 重設連結不存在、已使用或已過期 */
export function LinkExpired() {
  const navigate = useNavigate()
  return (
    <AuthScreen>
      <AuthCard>
        <CardTitle title="連結已失效" subtitle="重設密碼連結已過期或已使用，請重新申請。" />
        <Button className="h-11 w-full" onClick={() => navigate(loginPaths.forgot)}>
          重新申請
        </Button>
      </AuthCard>
    </AuthScreen>
  )
}
