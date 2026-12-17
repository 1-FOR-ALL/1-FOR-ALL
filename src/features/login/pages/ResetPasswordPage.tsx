import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { LinkExpired } from '../components/LinkExpired'
import { LINK_UNREADABLE_TEXT, LinkUnreadable } from '../components/LinkUnreadable'
import { NewPasswordForm } from '../components/NewPasswordForm'
import { LoginStorageError } from '../data/loginService'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { useLoginService } from '../data/loginServiceContext'
import { useResetLink } from '../data/useResetLink'
import { fromOf, loginPaths, type FromState } from '../paths'

/**
 * 設定新密碼：成功後請使用者用新密碼重新登入（不會自動登入）。
 * 以 token 當 key：同一頁換成另一個連結時（例如站內導覽換了網址的 token）整個流程重新開始，
 * 上一個連結的帳號、完成或失效狀態與已輸入的密碼都不帶到新連結；同一個 token 則保留輸入（#57）
 */
export function ResetPasswordPage() {
  const token = useSearchParams()[0].get('token') ?? ''
  return <ResetPasswordFlow key={token} token={token} />
}

function ResetPasswordFlow({ token }: { token: string }) {
  const service = useLoginService()
  const navigate = useNavigate()
  const from = fromOf(useLocation().state)
  // 填寫期間跟著到期與其他分頁更新：連結被取代或到期時直接顯示失效，不必等到按下「確認重設」
  const link = useResetLink(token)
  // 讀不到登入資料時還不知道連結是否有效（不是失效）；讀取恢復後由實際的連結狀態決定畫面
  const unreadable = link?.status === 'unreadable'
  const live = link?.status === 'unreadable' ? null : link
  // 第一次讀到的連結：本頁重設成功後，對話框後面的表單仍用它顯示帳號
  const [initial, setInitial] = useState(live)
  if (live && !initial) setInitial(live)
  // 這個連結最後一次讀得到時的狀態（none＝已失效），null 表示還沒讀到過。讀不到時沿用它判斷畫面：
  // 確認失效後不會再變回有效，之後讀不到也維持失效畫面，不會用第一次讀到的有效紀錄把表單掛回來
  const current = unreadable ? null : (live?.status ?? 'none')
  const [confirmed, setConfirmed] = useState(current)
  if (current !== null && current !== confirmed) setConfirmed(current)
  const status = current ?? confirmed
  const [done, setDone] = useState(false)
  const [expired, setExpired] = useState(false)
  // 按下「確認重設」時才讀不到：表單顯示讀取提示並停用送出，登入服務下一次通知（讀取恢復後的重讀、其他分頁的修改）時
  // 清掉，由那次讀到的狀態決定是否仍要提示
  const [saveUnreadable, setSaveUnreadable] = useState(false)
  useEffect(() => service.subscribe(() => setSaveUnreadable(false)), [service])
  // 已成功重設過的連結（重設完成後重新整理，或另一個分頁用這個連結重設）：顯示「密碼已重設」
  const showDone = done || status === 'used'
  const info = live ?? initial

  // 已確認有效、顯示過表單後才讀不到：保留表單與輸入，在頁內提示並停用送出；恢復後依實際的連結狀態處理
  // （仍有效就恢復送出，已失效就換成失效畫面、輸入跟著清掉）。一開頁就讀不到時還沒有表單，顯示整頁的讀取提示
  if (status === null && !done && !expired) return <LinkUnreadable />
  if (!info || expired || (status === 'none' && !done)) return <LinkExpired />
  // 密碼紀錄和連結分開讀取：連結讀得到、密碼紀錄這次讀不到時，紀錄是預設值，同樣提示並停用送出
  const history = service.passwordStatus(info.userId, new Date())
  const formUnreadable = !done && (unreadable || history.unreadable || saveUnreadable)

  return (
    <AuthScreen>
      <AuthCard wide inert={showDone}>
        <CardTitle title="設定新密碼" subtitle={`帳號：${info.username}`} />
        <NewPasswordForm
          history={history.passwords}
          submitLabel="確認重設"
          unreadable={formUnreadable}
          notice={formUnreadable ? <Notice tone="error" title="讀取失敗" message={LINK_UNREADABLE_TEXT} /> : undefined}
          onSave={(next) => {
            let result
            try {
              result = service.resetPassword(token, next, new Date())
            } catch (error) {
              // 送出時才讀不到：不是儲存失敗，讀取恢復後提示自動消失，輸入保留
              if (error instanceof LoginStorageError && error.reason === 'unreadable') {
                setSaveUnreadable(true)
                return 'unreadable'
              }
              throw error
            }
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
