import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { LinkExpired } from '../components/LinkExpired'
import { LINK_UNREADABLE_TEXT, LinkUnreadable } from '../components/LinkUnreadable'
import { NewPasswordForm } from '../components/NewPasswordForm'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { useLoginService } from '../data/loginServiceContext'
import { useResetLink } from '../data/useResetLink'
import { fromOf, loginPaths, type FromState } from '../paths'

/** 設定新密碼：成功後請使用者用新密碼重新登入（不會自動登入） */
export function ResetPasswordPage() {
  const service = useLoginService()
  const navigate = useNavigate()
  const from = fromOf(useLocation().state)
  const token = useSearchParams()[0].get('token') ?? ''
  // 填寫期間跟著到期與其他分頁更新：連結被取代或到期時直接顯示失效，不必等到按下「確認重設」
  const link = useResetLink(token)
  // 讀不到登入資料時還不知道連結是否有效（不是失效）；讀取恢復後由實際的連結狀態決定畫面
  const unreadable = link?.status === 'unreadable'
  const live = link?.status === 'unreadable' ? null : link
  // 第一次讀到的連結：本頁重設成功後，對話框後面的表單仍用它顯示帳號
  const [initial, setInitial] = useState(live)
  if (live && !initial) setInitial(live)
  const [done, setDone] = useState(false)
  const [expired, setExpired] = useState(false)
  // 已成功重設過的連結（重設完成後重新整理，或另一個分頁用這個連結重設）：顯示「密碼已重設」
  const showDone = done || live?.status === 'used'
  const info = live ?? initial

  // 已顯示過表單（這個連結確認有效）後才讀不到：保留表單與輸入，在頁內提示並停用送出；恢復後依實際的連結狀態處理
  // （仍有效就恢復送出，已失效就換成失效畫面、輸入跟著清掉）。一開頁就讀不到時還沒有表單，顯示整頁的讀取提示
  const keepForm = unreadable && initial?.status === 'valid'
  if (unreadable && !keepForm && !done && !expired) return <LinkUnreadable />
  if (!info || expired || (!live && !done && !keepForm)) return <LinkExpired />

  return (
    <AuthScreen>
      <AuthCard wide inert={showDone}>
        <CardTitle title="設定新密碼" subtitle={`帳號：${info.username}`} />
        <NewPasswordForm
          history={service.passwordHistory(info.userId)}
          submitLabel="確認重設"
          unreadable={keepForm && !done}
          notice={keepForm && !done ? <Notice tone="error" title="讀取失敗" message={LINK_UNREADABLE_TEXT} /> : undefined}
          onSave={(next) => {
            const result = service.resetPassword(token, next, new Date())
            if (result.ok) {
              setDone(true)
              return 'ok'
            }
            if (result.reason === 'history') return 'history'
            setExpired(true)
            return 'invalid'
          }}
        />
      </AuthCard>
      {showDone && (
        <Dialog
          title="密碼已重設"
          actions={
            // 對話框開啟時焦點移到「返回登入」，按 Enter 即可回登入頁
            // 回登入頁時帶著原本要去的頁面：用新密碼登入後回到那一頁
            <Button autoFocus onClick={() => navigate(loginPaths.signIn, { replace: true, state: { from } satisfies FromState })}>
              返回登入
            </Button>
          }
        >
          <p className="text-[15px] leading-6">請使用新密碼重新登入。</p>
        </Dialog>
      )}
    </AuthScreen>
  )
}
