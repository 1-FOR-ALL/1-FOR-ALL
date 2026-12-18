import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { LinkExpired } from '../components/LinkExpired'
import { LinkUnreadable } from '../components/LinkUnreadable'
import { AuthScreen } from '../components/ui'
import { nameOf } from '../data/accounts'
import { RESET_VALID_MINUTES } from '../data/loginService'
import { useResetLink } from '../data/useResetLink'
import { fromOf, loginPaths, withToken, type FromState } from '../paths'

/** 重設密碼信件的預覽（demo，不會真的寄信） */
export function ResetMailPage() {
  const navigate = useNavigate()
  const from = fromOf(useLocation().state)
  const token = useSearchParams()[0].get('token') ?? ''
  // 停在信件上直到連結到期、或連結在其他分頁被取代或使用時，改顯示「連結已失效」，不能再按「重設密碼」
  const info = useResetLink(token)

  // 讀不到登入資料：還不知道連結是否有效，先顯示讀取提示，恢復後自動換成實際的狀態
  if (info?.status === 'unreadable') return <LinkUnreadable />
  // 已成功重設過的連結在信件裡也視為失效
  if (!info || info.status === 'used') return <LinkExpired />

  return (
    <AuthScreen>
      <article className="w-full max-w-[640px] rounded-lg border border-line bg-paper">
        <header className="flex flex-col gap-1 border-b border-line p-6">
          <p className="text-[12px] leading-4 font-bold text-ink-2">信件預覽（demo）</p>
          <h1 className="text-[20px] leading-7 font-bold">【1 FOR ALL】重設您的密碼</h1>
          <p className="text-[13px] leading-5 text-ink-2">寄件者：1 FOR ALL 企業資訊入口 &lt;no-reply@company.com&gt;</p>
          <p className="text-[13px] leading-5 text-ink-2">收件者：{info.email}</p>
        </header>
        <div className="flex flex-col items-start gap-4 p-6 text-[15px] leading-6">
          <p>{nameOf(info.userId)} 您好：</p>
          <p>我們收到您重設 1 FOR ALL 帳號（{info.username}）密碼的申請，請點選下方按鈕設定新密碼。</p>
          <Button className="h-11" onClick={() => navigate(withToken(loginPaths.reset, token), { state: { from } satisfies FromState })}>
            重設密碼
          </Button>
          <p className="text-[13px] leading-5 text-ink-2">
            此連結自建立起 {RESET_VALID_MINUTES} 分鐘內有效。若您沒有申請重設密碼，請忽略此信，您的密碼不會變更。
          </p>
        </div>
      </article>
    </AuthScreen>
  )
}
