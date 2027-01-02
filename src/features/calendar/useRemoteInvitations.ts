import { useCallback, useEffect, useRef, useState } from 'react'
import { authorizedRequest } from '../../auth/authApi'

type Notice = { id: string | number; target_id: string | number; type: string; is_read: boolean }
const invitations = new Set(['calendar_created', 'calendar_added', 'calendar_updated'])

const pageSize = 100

function positiveId(value: Notice['id']) {
  if (!/^[1-9]\d*$/.test(String(value))) throw new Error('行程通知編號無效')
  return String(value)
}

// 後端依 ID 由新到舊排列，before 不包含上一頁最後一筆。
async function* pages(signal: AbortSignal, type?: string) {
  const params = new URLSearchParams({ unread: String(!type), limit: String(pageSize) })
  if (type) params.set('type', type)
  while (true) {
    const rows = await authorizedRequest<Notice[]>('/api/notifications?' + params, { signal })
    signal.throwIfAborted()
    yield rows
    if (rows.length < pageSize) return
    const cursor = positiveId(rows[rows.length - 1].id)
    const before = params.get('before')
    if (before && BigInt(cursor) >= BigInt(before)) throw new Error('通知分頁異常')
    params.set('before', cursor)
  }
}

// 鈴鐺已讀的移出與取消仍有效，只查比最舊未讀邀請更新的分界。
async function findBoundaries(signal: AbortSignal, type: string, oldest: string) {
  const boundaries = new Map<string, bigint>()
  for await (const rows of pages(signal, type)) {
    for (const row of rows) {
      if (row.type !== type || !row.target_id) continue
      const id = BigInt(positiveId(row.id))
      if (id <= BigInt(oldest)) return boundaries
      const key = String(row.target_id)
      if (!boundaries.has(key)) boundaries.set(key, id)
    }
  }
  return boundaries
}

export async function readInvitations(signal: AbortSignal) {
  const groups = new Map<string, string[]>()
  let oldest = ''
  for await (const rows of pages(signal)) {
    for (const row of rows) {
      if (!invitations.has(row.type) || row.is_read || !row.target_id) continue
      const key = positiveId(row.target_id)
      const ids = groups.get(key) ?? []
      oldest = positiveId(row.id)
      ids.push(oldest)
      groups.set(key, ids)
    }
  }
  if (!oldest) return groups
  const [removed, cancelled] = await Promise.all([
    findBoundaries(signal, 'calendar_removed', oldest),
    findBoundaries(signal, 'calendar_cancelled', oldest),
  ])
  for (const [key, ids] of groups) {
    const removal = removed.get(key) ?? 0n
    const cancellation = cancelled.get(key) ?? 0n
    const boundary = removal > cancellation ? removal : cancellation
    if (!boundary) continue
    const active = ids.filter((id) => BigInt(id) > boundary)
    if (active.length) groups.set(key, active)
    else groups.delete(key)
  }
  return groups
}

export function useRemoteInvitations(range: string) {
  const [groups, setGroups] = useState(new Map<string, string[]>())
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const pending = useRef(new Set<string>())
  const retry = useCallback(() => setRevision((value) => value + 1), [])
  const confirmed = useRef(new Set<string>())
  const loading = useRef(false)
  const opened = useRef(new Map<string, Set<string> | null>())
  const hasSnapshot = useRef(false)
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
        // 進行中的查詢會用 confirmed 排除已讀，保留該次查詢期間開過的其他行程。
        if (!loading.current) retry()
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
    loading.current = true
    readInvitations(signal).then(
      (rows) => {
        if (signal.aborted) return
        loading.current = false
        for (const [key, ids] of rows) {
          const unread = ids.filter((id) => !confirmed.current.has(id))
          if (unread.length) rows.set(key, unread)
          else rows.delete(key)
        }
        confirmed.current.clear()
        setGroups(rows)
        setError('')
        hasSnapshot.current = true
        // 只補送開啟當下的通知。首次載入沒有快照時，以第一份有效回應為準。
        for (const [eventId, snapshot] of opened.current) {
          const ids = rows.get(eventId)?.filter((id) => snapshot === null || snapshot.has(id))
          if (ids?.length) void acknowledge(eventId, ids)
        }
        opened.current.clear()
      },
      () => {
        if (signal.aborted) return
        loading.current = false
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
    const ids = groups.get(eventId)
    if (loading.current || !hasSnapshot.current) {
      opened.current.set(eventId, hasSnapshot.current ? new Set(ids) : null)
    } else {
      opened.current.delete(eventId)
      void acknowledge(eventId, ids)
    }
  }
  return { unreadNoticesByEvent: new Map([...groups].map(([id, ids]) => [id, ids[0]])), markEventRead, error, retry }
}
