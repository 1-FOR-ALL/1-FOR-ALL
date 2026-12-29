import { useCallback, useState } from 'react'
import type { PostDetail } from './types'

/**
 * 詳情頁、編輯頁正在送出，或有沒送成功的回覆、表單、確認對話框時，留住畫面上的留言。
 * 寫入被拒絕後資料層會重讀；留言這時可能已被別人封存或刪除（讀到 404 或不能顯示的狀態），
 * 如果直接換成「找不到這則留言」，使用者打好的字和被拒絕的原因會一起消失。
 * current 是目前讀到而且可以顯示的留言（否則為 null）；回傳的 post 在留住期間沿用最後一次讀到的內容。
 */
export function useHeldPost(postId: string, current: PostDetail | null): { post: PostDetail | null; keep: (on: boolean) => void } {
  const [last, setLast] = useState<PostDetail | null>(null)
  if (current && last !== current) setLast(current)
  const [heldId, setHeldId] = useState<string | null>(null)
  const keep = useCallback((on: boolean) => setHeldId(on ? postId : null), [postId])
  return { post: current ?? (heldId === postId && last?.id === postId ? last : null), keep }
}
