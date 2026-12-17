import { useEffect, useReducer, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../../auth/authContext'
import { safeRedirectTarget } from '../../../auth/signInRedirect'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { LINK_UNREADABLE_TEXT, LinkUnreadable } from '../components/LinkUnreadable'
import { NewPasswordForm } from '../components/NewPasswordForm'
import { AuthCard, AuthScreen, CardTitle, Notice } from '../components/ui'
import { usernameOf } from '../data/accounts'
import { isUnreadable, LoginStorageError, UNREADABLE, type LoginService, type Unreadable } from '../data/loginService'
import { useLoginService } from '../data/loginServiceContext'
import { formatDate } from '../dates'
import { loginPaths, type SignInFlowState, type SignInNotice, type SignInPageState } from '../paths'

/** 進入頁面時查到的臨時通行：使用者（null＝已失效）與已完成變更時新密碼的下次須變更日期 */
type TicketLookup = { userId: number | null; dueDate: string | null }

function lookupTicket(service: LoginService, ticket: string): TicketLookup | Unreadable {
  const now = new Date()
  const userId = service.ticketUserId(ticket, now)
  if (isUnreadable(userId)) return UNREADABLE
  const dueDate = service.changedTicketDueDate(ticket, now)
  if (isUnreadable(dueDate)) return UNREADABLE
  return { userId, dueDate }
}

/** 讀不到登入資料時的提示（讀取恢復後自動消失） */
const unreadableNotice = <Notice tone="error" title="讀取失敗" message={LINK_UNREADABLE_TEXT} />

/**
 * 密碼過期：設定新密碼後才能進入系統。
 * 「進入系統」以 useAuth().signIn 登入並回到原本要去的頁面；「登出」只丟棄臨時通行，不影響任何人的登入狀態。
 */
export function ForceChangePasswordPage() {
  const ticket = (useLocation().state as Partial<SignInFlowState> | null)?.ticket
  if (typeof ticket !== 'string') return <Navigate to={loginPaths.signIn} replace />
  // 以臨時通行當 key：同一頁換成另一張臨時通行時整個流程重新開始，不沿用上一位的帳號、狀態與已輸入的密碼
  return <ForceChangeFlow key={ticket} ticket={ticket} />
}

function ForceChangeFlow({ ticket }: { ticket: string }) {
  const service = useLoginService()
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const flow = useLocation().state as Partial<SignInFlowState> | null
  // 只在進入頁面時查一次：按「進入系統」後臨時通行會失效，頁面不能因此跳回登入頁。
  // 這時讀不到登入資料（記憶體裡沒有臨時通行）不可當成失效：顯示讀取提示，讀取恢復後再查（#57）
  const [lookup, setLookup] = useState(() => lookupTicket(service, ticket))
  const waiting = isUnreadable(lookup)
  useEffect(() => {
    if (!waiting) return
    // 讀不到期間登入服務會定時通知；讀得到時換成實際的臨時通行狀態
    const recheck = () => setLookup(lookupTicket(service, ticket))
    const unsubscribe = service.subscribe(recheck)
    // 訂閱前最後一次讀取可能已經成功（例如開發模式的 StrictMode 把初始化跑兩次，畫面用的是第一次失敗的結果），
    // 這時服務不會再排重試通知：訂閱後先重查一次，仍讀不到時這次讀取會排下一次通知
    recheck()
    return unsubscribe
  }, [waiting, service, ticket])
  // 本頁變更密碼成功後的下次須變更日期；已變更、還沒按「進入系統」就重新整理時，從臨時通行紀錄恢復「密碼已更新」對話框
  const [savedDueDate, setDueDate] = useState<string | null>(null)
  const dueDate = savedDueDate ?? (lookup && !isUnreadable(lookup) ? lookup.dueDate : null)
  // 「登出」與「進入系統」各自的寫入失敗提示：對話框只顯示「進入系統」本身的失敗
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const [enterError, setEnterError] = useState<string | null>(null)
  // 按下「變更密碼並登入」或「進入系統」時才讀不到：顯示讀取提示（表單另停用送出），確認讀得到時才清掉
  const [saveUnreadable, setSaveUnreadable] = useState(false)
  const [enterUnreadable, setEnterUnreadable] = useState(false)
  // 密碼紀錄每次畫面更新時重讀：讀不到時登入服務定時通知，讀取恢復後重畫
  const [, refresh] = useReducer((count: number) => count + 1, 0)
  useEffect(
    () =>
      service.subscribe(() => {
        // 讀不到期間登入服務每秒通知一次，不代表已經恢復：先讀一次，讀得到才清掉讀取提示（仍讀不到時會再排下一次通知）
        if (!isUnreadable(service.ticketUserId(ticket, new Date()))) {
          setSaveUnreadable(false)
          setEnterUnreadable(false)
        }
        refresh()
      }),
    [service, ticket],
  )

  if (isUnreadable(lookup)) {
    // 讀取一直失敗時仍能離開：回登入頁並保留原本要去的頁面。讀不到時無法作廢臨時通行，留到它自然過期。
    // 已完成密碼變更時（記在網址的 state，重新整理仍在）提醒改用新密碼登入，和完成對話框的「返回登入」一致
    const backState: SignInPageState = { from: flow?.from, ...(flow?.changed === true ? { notice: 'passwordChanged' } : {}) }
    return (
      <LinkUnreadable title="請變更密碼">
        <div className="flex justify-center">
          <Button variant="text" onClick={() => navigate(loginPaths.signIn, { replace: true, state: backState })}>
            返回登入
          </Button>
        </div>
      </LinkUnreadable>
    )
  }
  const userId = lookup?.userId ?? null
  if (userId === null) {
    // 臨時通行已失效（例如過期後重新整理）：和頁面開著時失效一樣，說明原因並保留原本要去的頁面。
    // 已完成密碼變更時（記在網址的 state，重新整理仍在）提醒改用新密碼登入
    const state: SignInPageState = { from: flow?.from, notice: flow?.changed === true ? 'passwordChanged' : 'timeout' }
    return <Navigate to={loginPaths.signIn} replace state={state} />
  }

  /** 臨時通行在頁面開著時失效：回登入頁說明原因，並保留原本要去的頁面 */
  const backToSignIn = (notice: SignInNotice) =>
    navigate(loginPaths.signIn, { replace: true, state: { from: flow?.from, notice } satisfies SignInPageState })

  /** 寫入失敗時顯示提示列並停在原頁；每次操作先清掉上一次的提示 */
  const attempt = (setError: (message: string | null) => void, action: () => void) => {
    setError(null)
    try {
      action()
    } catch (error) {
      if (error instanceof LoginStorageError) setError(error.message)
      else throw error
    }
  }

  const enter = () =>
    attempt(setEnterError, () => {
      // 每次按下只顯示這一次的結果：先清掉上一次的讀取提示，這次仍讀不到時下面會再設回（同一次事件內批次更新，不會閃一下）
      setEnterUnreadable(false)
      let completed: number | null
      try {
        // 先作廢臨時通行（寫入失敗會停在原頁、不登入），成功後才登入
        completed = service.completeSignIn(ticket, new Date())
      } catch (error) {
        // 讀不到登入資料：還不知道臨時通行是否有效，停在對話框，讀取恢復後可再按「進入系統」
        if (error instanceof LoginStorageError && error.reason === 'unreadable') {
          setEnterUnreadable(true)
          return
        }
        throw error
      }
      if (completed === null) {
        // 密碼已經改好，只是臨時通行過期：提醒改用新密碼登入
        backToSignIn('passwordChanged')
        return
      }
      signIn(completed)
      navigate(safeRedirectTarget({ from: flow?.from }), { replace: true })
    })

  const signOut = () =>
    attempt(setSignOutError, () => {
      service.discardTicket(ticket)
      navigate(loginPaths.signIn, { replace: true })
    })

  // 密碼紀錄這次讀不到時是預設值：和送出時讀不到一樣提示、停用送出，「不可與前 3 次密碼相同」顯示中性
  const history = service.passwordStatus(userId, new Date())
  const formUnreadable = dueDate === null && (history.unreadable || saveUnreadable)

  return (
    <AuthScreen>
      <AuthCard wide inert={dueDate !== null}>
        <CardTitle title="請變更密碼" subtitle={`帳號：${usernameOf(userId)}`} />
        {signOutError && !dueDate && <Notice tone="error" title={signOutError} />}
        <NewPasswordForm
          history={history.passwords}
          submitLabel="變更密碼並登入"
          unreadable={formUnreadable}
          notice={
            formUnreadable ? (
              unreadableNotice
            ) : (
              <Notice tone="info" title="密碼已過期" message="密碼每 3 個月須變更，請設定新密碼後再繼續使用。" />
            )
          }
          onSave={(next) => {
            setSignOutError(null)
            let result
            try {
              result = service.changeExpiredPassword(ticket, next, new Date())
            } catch (error) {
              // 送出時才讀不到：不是儲存失敗，讀取恢復後提示自動消失，輸入保留
              if (error instanceof LoginStorageError && error.reason === 'unreadable') {
                setSaveUnreadable(true)
                return 'unreadable'
              }
              throw error
            }
            if (result.ok) {
              setDueDate(result.dueDate)
              // 記下「已完成密碼變更」：之後臨時通行過期再重新整理，登入頁仍提示「密碼已更新」
              navigate(loginPaths.changePassword, { replace: true, state: { ...flow, ticket, changed: true } satisfies SignInFlowState })
              return 'ok'
            }
            if (result.reason === 'history') return 'history'
            backToSignIn('timeout')
            return 'invalid'
          }}
        >
          <Button variant="text" onClick={signOut}>
            登出
          </Button>
        </NewPasswordForm>
      </AuthCard>
      {dueDate && (
        <Dialog
          title="密碼已更新"
          actions={
            <>
              {/* 一直讀不到或一直寫入失敗（例如儲存空間不足）時仍能離開：新密碼已生效，回登入頁提醒用新密碼登入，並保留原本要去的頁面 */}
              {(enterUnreadable || enterError !== null) && (
                <Button variant="secondary" onClick={() => backToSignIn('passwordChanged')}>
                  返回登入
                </Button>
              )}
              <Button autoFocus onClick={enter}>
                進入系統
              </Button>
            </>
          }
        >
          {enterError && <Notice tone="error" title={enterError} />}
          {enterUnreadable && unreadableNotice}
          <p className="text-[15px] leading-6">新密碼已生效，下次須變更日期為 {formatDate(dueDate)}。</p>
        </Dialog>
      )}
    </AuthScreen>
  )
}
