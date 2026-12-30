import { useEffect, useRef, useState } from 'react'
import { useBroadcastTabs } from './broadcastTabsContext'
import { useBroadcasts } from './broadcastsContext'
import type { TabId } from './tabs'
import type { Broadcast } from './types'
import type { useBroadcastForm } from './useBroadcastForm'

type BroadcastForm = ReturnType<typeof useBroadcastForm>

/** 取代對象已失效、需要重新選擇時，顯示在取代視窗的提示 */
export const REPLACEMENT_UNAVAILABLE_NOTICE = '選擇的廣播已下線或被取代，請重新選擇要取代的廣播'
/** 取消時發布的請求已經送出：後端可能已經完成 */
export const SENT_BEFORE_CANCEL_NOTICE = '剛才的發布在取消前已經送出，無法確認是否已經完成，請先查看目前的廣播，再決定要不要重新發布'
/** 取代對象已失效、但已有空位時，顯示在表單的提示 */
export const SLOT_AVAILABLE_NOTICE = '選擇的廣播已下線或被取代，目前已有空位，請直接再按一次發布'

/**
 * 建立與重新發布共用的發布流程：
 * 送出與確認取代都先檢查表單（示範模式用當下時間；後端模式是否早於現在交給後端），再交給 Provider 在寫入當下重新檢查欄位、判斷 3 則上限與取代對象；
 * 只有寫入成功才回傳新廣播（顯示發布成功），失敗時保留表單內容並顯示提示。
 * 無法完成（連不上後端、沒有權限等，只有後端模式會出現）時，提示顯示在送出的地方：取代視窗或表單，可以直接再送一次。
 * 寫入還在排隊時離開表單（關閉頁籤或視窗）或取消取代視窗，這次發布會在當下同步取消。
 * tabId：表單所在的頁籤，關閉頁籤（含確認放棄變更）時由版面取消；視窗型的表單關閉時自行呼叫 cancelPending。
 */
export function usePublishFlow(form: BroadcastForm, mode: 'create' | 'republish', tabId?: TabId) {
  const { publishBroadcast, trustLocalClock } = useBroadcasts()
  const { trackWrite } = useBroadcastTabs()
  const [replacing, setReplacing] = useState(false)
  const [created, setCreated] = useState<Broadcast | null>(null)
  /** 取代視窗內的提示 */
  const [replaceNotice, setReplaceNotice] = useState<string | null>(null)
  /** 表單上的提示 */
  const [formNotice, setFormNotice] = useState<string | null>(null)

  /** 寫入進行中：避免連按兩次發布成兩則 */
  const busy = useRef(false)
  /** 排隊中的寫入；離開表單時取消 */
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  const publish = async (replaceId?: string) => {
    if (busy.current) return
    // 取代視窗可能開了一段時間：用當下時間重新檢查，時間已過就回到表單顯示欄位錯誤。
    // 後端模式不拿這台電腦的時間比（now 為 null），時間是否已過由後端判斷，結果一樣回到表單的欄位錯誤
    if (!form.validate({ now: trustLocalClock ? new Date() : null, mode })) {
      setReplacing(false)
      return
    }
    busy.current = true
    const controller = new AbortController()
    pending.current = controller
    if (tabId) trackWrite(tabId, controller)
    const result = await publishBroadcast(form.values, { mode, replaceId, signal: controller.signal }).finally(() => {
      busy.current = false
    })
    if (result.ok) {
      setReplacing(false)
      setFormNotice(null)
      setCreated(result.created)
    } else if (result.reason === 'cancelled') {
      // 已離開表單時不做任何事。只關掉取代視窗、表單還在的話：請求已經送出就提醒先查看，避免再發布一次變成兩則
      if (result.sent) setFormNotice(SENT_BEFORE_CANCEL_NOTICE)
    } else if (result.reason === 'invalid') {
      // 等待寫入期間時間已過：回到表單顯示欄位錯誤，原廣播保留
      setReplacing(false)
      form.showErrors(result.errors)
    } else if (result.reason === 'failed') {
      if (replaceId !== undefined) setReplaceNotice(result.message)
      else setFormNotice(result.message)
    } else if (result.reason === 'limit_reached') {
      setReplaceNotice(null)
      setReplacing(true)
    } else if (result.slotAvailable) {
      setReplacing(false)
      setFormNotice(SLOT_AVAILABLE_NOTICE)
    } else {
      setReplaceNotice(REPLACEMENT_UNAVAILABLE_NOTICE)
    }
  }

  return {
    replacing,
    created,
    replaceNotice,
    formNotice,
    submit: () => {
      setFormNotice(null)
      void publish()
    },
    confirmReplace: (replaceId: string) => void publish(replaceId),
    // 關閉取代視窗時，同步取消還在排隊的取代
    cancelReplace: () => {
      pending.current?.abort()
      setReplacing(false)
    },
    /** 關閉表單視窗時呼叫：同步取消還在排隊的發布 */
    cancelPending: () => pending.current?.abort(),
  }
}
