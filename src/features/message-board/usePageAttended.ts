import { useSyncExternalStore } from 'react'

function subscribeToPageAttention(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('focus', onChange)
  window.addEventListener('blur', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('focus', onChange)
    window.removeEventListener('blur', onChange)
  }
}

/** 使用者是不是正在看這個分頁：分頁顯示在畫面上，而且視窗有焦點 */
export const isPageAttended = () => document.visibilityState === 'visible' && document.hasFocus()

/** 訂閱「正在看這個分頁」的變化（分頁顯示或隱藏、視窗取得或失去焦點） */
export const onPageAttentionChange = subscribeToPageAttention

/**
 * 使用者是不是正在看這個分頁：分頁顯示在畫面上，而且視窗有焦點。
 * 切到其他分頁、視窗最小化，或視窗還看得到但正在操作另一個視窗（例如並排兩個視窗）時為 false。
 */
export function usePageAttended(): boolean {
  return useSyncExternalStore(subscribeToPageAttention, isPageAttended)
}
