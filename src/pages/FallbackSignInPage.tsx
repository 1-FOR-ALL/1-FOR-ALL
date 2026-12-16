import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/authContext'
import { safeRedirectTarget } from '../auth/signInRedirect'
import { Button } from '../components/ui/Button'
import { Select } from '../components/ui/Select'
import { mockUsers } from '../mocks/users'
import { departmentLabels, roleLabels } from '../types'

const userOptions = mockUsers.map((user) => ({
  value: String(user.id),
  label: `${user.name}｜${roleLabels[user.role]}${user.department ? `｜${departmentLabels[user.department]}` : ''}`,
}))

/**
 * 備用登入頁：還沒有模組以 publicRoutes 註冊 /login 時由共用外框顯示（所有建置模式）。
 * 選一位 mock 使用者登入，登入後回到原本要去的頁面（location state 的 from），沒有就回首頁。
 */
export function FallbackSignInPage() {
  const { signIn, otherTabsMayStillBeSignedIn } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [userId, setUserId] = useState(userOptions[0].value)

  const submit = () => {
    signIn(Number(userId))
    navigate(safeRedirectTarget(location.state), { replace: true })
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper-soft p-8">
      <section className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-line bg-white p-8">
        <h1 className="text-2xl font-bold text-ink">登入功能建置中</h1>
        <p className="text-[15px] text-ink-2">登入畫面完成前，請選擇要以哪位使用者登入。</p>
        {otherTabsMayStillBeSignedIn && (
          <p role="status" className="rounded-md bg-warning-soft px-3 py-2 text-[14px] text-warning-strong">
            此分頁已登出，其他分頁可能仍保持登入。
          </p>
        )}
        <Select label="使用者" value={userId} options={userOptions} onChange={setUserId} className="w-full" />
        <Button onClick={submit}>登入</Button>
      </section>
    </main>
  )
}
