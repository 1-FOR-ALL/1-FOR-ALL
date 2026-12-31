import { useCallback, useState } from 'react'
import type { PostDetail } from './types'

/**
 * 詳情頁、編輯頁有還沒送出的內容（打到一半的回覆或表單、編輯中的回覆）、正在送出，或有沒送成功的回覆、表單、確認對話框時，
 * 留住畫面上的留言。
 * 定時重讀或寫入被拒絕後的重讀，可能讀到留言已被別人封存或刪除（404 或不能顯示的狀態）；
 * 如果直接換成「找不到這則留言」，使用者打好的字和被拒絕的原因會一起消失。
 * current 是目前讀到而且可以顯示的留言（否則為 null）；回傳的 post 在留住期間沿用最後一次讀到的內容，
 * gone 為真表示畫面上是留住的舊內容、留言其實已經不能使用。
 */
export function useHeldPost(
  postId: string,
  current: PostDetail | null,
): { post: PostDetail | null; keep: (on: boolean) => void; gone: boolean } {
  const [last, setLast] = useState<PostDetail | null>(null)
  if (current && last !== current) setLast(current)
  const [heldId, setHeldId] = useState<string | null>(null)
  const keep = useCallback((on: boolean) => setHeldId(on ? postId : null), [postId])
  const post = current ?? (heldId === postId && last?.id === postId ? last : null)
  return { post, keep, gone: current === null && post !== null }
}
