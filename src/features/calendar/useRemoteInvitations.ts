import { useCallback, useEffect, useRef, useState } from 'react'
import { authorizedRequest } from '../../auth/authApi'

type Notice = { id: string | number; target_id: string | number; type: string; is_read: boolean }
const invitations = new Set(['calendar_created', 'calendar_added', 'calendar_updated'])

// 後端依通知 ID 由新到舊排列；同一行程可能有多筆邀請與更新。
export async function readInvitations(signal: AbortSignal) {
  const groups = new Map<string, string[]>()
  // 鈴鐺讀過的取消與移出通知仍界定邀請有效期間，跨頁沿用同一份分界。
  const ended = new Set<string>()
  const params = new URLSearchParams({ unread: 'false', limit: '100' })
  while (true) {
    const rows = await authorizedRequest<Notice[]>('/api/notifications?' + params, { signal })
    signal.throwIfAborted()
    for (const row of rows) {
      if (!row.target_id) continue
      if (row.type === 'calendar_removed' || row.type === 'calendar_cancelled') ended.add(String(row.target_id))
      if (!invitations.has(row.type) || row.is_read || ended.has(String(row.target_id))) continue
      if (!/^[1-9]\d*$/.test(String(row.id)) || !/^[1-9]\d*$/.test(String(row.target_id))) throw new Error('行程通知編號無效')
      const key = String(row.target_id)
      const ids = groups.get(key) ?? []
      ids.push(String(row.id))
      groups.set(key, ids)
    }
    if (rows.length < 100) return groups
    const cursor = String(rows[rows.length - 1].id)
    if (cursor === params.get('before')) throw new Error('通知分頁異常')
    params.set('before', cursor)
  }
}

export function useRemoteInvitations(range: string) {
  const [groups, setGroups] = useState(new Map<string, string[]>())
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const pending = useRef(new Set<string>())
  const retry = useCallback(() => setRevision((value) => value + 1), [])
  const confirmed = useRef(new Set<string>())
  const loading = useRef<Set<string> | null>(null)
  const account = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    account.current = controller
    return () => controller.abort()
  }, [])

  const acknowledge = useCallback(
    async (eventId: string, ids?: string[]) => {
      const signal = account.current?.signal
      if (!ids || !signal || signal.aborted || pending.current.has(eventId)) return
      pending.current.add(eventId)
      try {
        for (const id of ids) {
          signal.throwIfAborted()
          await authorizedRequest('/api/notifications/' + id + '/read', { method: 'PUT', signal })
          if (signal.aborted) return
          // 查詢若在寫入途中開始，排除已成功標讀的舊結果。
          confirmed.current.add(id)
          setGroups((previous) => {
            const next = new Map(previous)
            const remaining = previous.get(eventId)?.filter((value) => value !== id)
            if (remaining?.length) next.set(eventId, remaining)
            else next.delete(eventId)
            return next
          })
        }
        retry()
      } catch {
        if (!signal.aborted) setError('已讀狀態更新失敗，請重新開啟行程')
      } finally {
        pending.current.delete(eventId)
      }
    },
    [retry],
  )

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const opened = new Set<string>()
    loading.current = opened
    readInvitations(signal).then(
      (rows) => {
        if (signal.aborted) return
        loading.current = null
        for (const [key, ids] of rows) {
          const unread = ids.filter((id) => !confirmed.current.has(id))
          if (unread.length) rows.set(key, unread)
          else rows.delete(key)
        }
        confirmed.current.clear()
        setGroups(rows)
        setError('')
        for (const eventId of opened) void acknowledge(eventId, rows.get(eventId))
      },
      () => {
        if (signal.aborted) return
        loading.current = null
        setError('邀請未讀狀態載入失敗')
      },
    )
    window.addEventListener('focus', retry)
    return () => {
      controller.abort()
      window.removeEventListener('focus', retry)
    }
  }, [range, revision, retry, acknowledge])

  function markEventRead(eventId: string) {
    if (loading.current) loading.current.add(eventId)
    else void acknowledge(eventId, groups.get(eventId))
  }
  return { unreadNoticesByEvent: new Map([...groups].map(([id, ids]) => [id, ids[0]])), markEventRead, error, retry }
}
