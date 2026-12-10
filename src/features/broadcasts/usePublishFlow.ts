import { useRef, useState } from 'react'
import { useBroadcasts } from './broadcastsContext'
import type { Broadcast } from './types'
import type { useBroadcastForm } from './useBroadcastForm'

type BroadcastForm = ReturnType<typeof useBroadcastForm>

/** 取代對象已失效、需要重新選擇時，顯示在取代視窗的提示 */
export const REPLACEMENT_UNAVAILABLE_NOTICE = '選擇的廣播已下線或被取代，請重新選擇要取代的廣播'
/** 取代對象已失效、但已有空位時，顯示在表單的提示 */
export const SLOT_AVAILABLE_NOTICE = '選擇的廣播已下線或被取代，目前已有空位，請直接再按一次發布'

/**
 * 建立與重新發布共用的發布流程：
 * 送出與確認取代都先用當下時間檢查表單，再交給 Provider 在寫入當下判斷 3 則上限與取代對象；
 * 只有寫入成功才回傳新廣播（顯示發布成功），失敗時保留表單內容並顯示提示。
 */
export function usePublishFlow(form: BroadcastForm, mode: 'create' | 'republish') {
  const { publishBroadcast } = useBroadcasts()
  const [replacing, setReplacing] = useState(false)
  const [created, setCreated] = useState<Broadcast | null>(null)
  /** 取代視窗內的提示 */
  const [replaceNotice, setReplaceNotice] = useState<string | null>(null)
  /** 表單上的提示 */
  const [formNotice, setFormNotice] = useState<string | null>(null)

  /** 寫入進行中：避免連按兩次發布成兩則 */
  const busy = useRef(false)

  const publish = async (replaceId?: string) => {
    if (busy.current) return
    // 取代視窗可能開了一段時間：用當下時間重新檢查，時間已過就回到表單顯示欄位錯誤
    if (!form.validate({ now: new Date(), mode })) {
      setReplacing(false)
      return
    }
    busy.current = true
    const result = await publishBroadcast(form.values, replaceId).finally(() => {
      busy.current = false
    })
    if (result.ok) {
      setReplacing(false)
      setFormNotice(null)
      setCreated(result.created)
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
    cancelReplace: () => setReplacing(false),
  }
}
