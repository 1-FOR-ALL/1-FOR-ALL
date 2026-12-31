import { useCallback, useEffect, useRef, useState } from 'react'
import { authorizedRequest } from '../../auth/authApi'

type Notice = { id: string | number; target_id: string | number; type: string; is_read: boolean }
const invitations = new Set(['calendar_created', 'calendar_added', 'calendar_updated'])

// 後端依通知 ID 由新到舊排列；同一行程可能有多筆邀請與更新。
export async function readInvitations(signal: AbortSignal) {
  const groups = new Map<string, string[]>()
  const params = new URLSearchParams({ unread: 'true', limit: '100' })
  while (true) {
    const rows = await authorizedRequest<Notice[]>('/api/notifications?' + params, { signal })
    for (const row of rows) {
      if (!invitations.has(row.type) || row.is_read || !row.target_id) continue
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
  useEffect(() => {
    if (!range) return
    const controller = new AbortController()
    const { signal } = controller
    readInvitations(signal).then(
      (rows) => {
        if (!signal.aborted) {
          setGroups(rows)
          setError('')
        }
      },
      () => {
        if (!signal.aborted) setError('邀請未讀狀態載入失敗')
      },
    )
    window.addEventListener('focus', retry)
    return () => {
      controller.abort()
      window.removeEventListener('focus', retry)
    }
  }, [range, revision, retry])

  async function markEventRead(eventId: string) {
    const ids = groups.get(eventId)
    if (!ids || pending.current.has(eventId)) return
    pending.current.add(eventId)
    try {
      for (const id of ids) {
        await authorizedRequest('/api/notifications/' + id + '/read', { method: 'PUT' })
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
      setError('已讀狀態更新失敗，請重新開啟行程')
    } finally {
      pending.current.delete(eventId)
    }
  }
  return { unreadNoticesByEvent: new Map([...groups].map(([id, ids]) => [id, ids[0]])), markEventRead, error, retry }
}
