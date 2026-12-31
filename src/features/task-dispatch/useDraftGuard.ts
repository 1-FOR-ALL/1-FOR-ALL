import { useEffect, useRef, useState } from 'react'
import { useBeforeUnload, useBlocker } from 'react-router'

/** 視窗關閉與路由切換共用放棄確認，避免上一頁或下一頁直接卸載草稿。 */
export function useDraftGuard(dirty: boolean, pending: boolean, onDiscard: () => void) {
  const [requested, setRequested] = useState(false)
  const closing = useRef(false)
  const navigation = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !closing.current &&
      (dirty || pending) &&
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
  )

  // 送出途中攔下的導覽只適用當下。請求結束後應先讓使用者看到結果。
  useEffect(() => {
    if (pending && navigation.state === 'blocked') navigation.reset()
  }, [pending, navigation])

  useBeforeUnload((event) => {
    if (!closing.current && (dirty || pending)) event.preventDefault()
  })

  function continueEditing() {
    if (navigation.state === 'blocked') navigation.reset()
    setRequested(false)
  }

  function discardDraft() {
    if (navigation.state === 'blocked') {
      navigation.proceed()
      return
    }
    // 主動關閉任務連結時會同步更新網址，只略過這次關閉觸發的攔截。
    closing.current = true
    try {
      onDiscard()
    } finally {
      closing.current = false
    }
  }

  const confirmDiscard = requested || (navigation.state === 'blocked' && !pending)
  function requestCancel() {
    if (pending) return
    if (confirmDiscard) continueEditing()
    else if (dirty) setRequested(true)
    else onDiscard()
  }

  return { confirmDiscard, continueEditing, discardDraft, requestCancel }
}
