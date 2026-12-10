import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import {
  AnnouncementsContext,
  type AnnouncementsContextValue,
  type CreateResult,
  type ManageResult,
  type UpdateResult,
} from './announcementsContext'
import { canManage, departmentOptions, getAnnouncementStatus } from './logic'
import { readStorage, writeStorage } from './safeStorage'
import { createSeedAnnouncements } from './seed'
import * as store from './store'
import type { Announcement } from './types'
import { announcementToForm, rebaseFormValues } from './useAnnouncementForm'
import { validateAnnouncementForm, type AnnouncementFormErrors } from './validation'

const hasErrors = (errors: AnnouncementFormErrors) => Object.keys(errors).length > 0

const STORAGE_KEY = 'eip.announcements'
/** 到期檢查間隔 */
const TICK_MS = 30_000

function isAnnouncementArray(value: unknown): value is Announcement[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.content === 'string' &&
        typeof item.publish_at === 'string' &&
        typeof item.expire_at === 'string',
    )
  )
}

/** 解析存檔；沒有存檔或內容無法解析時回傳 null */
function parseAnnouncements(raw: string | null): Announcement[] | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isAnnouncementArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** 讀取存檔；沒有存檔、無法解析或封鎖儲存時，改用以現在時間產生的範例資料 */
function loadAnnouncements(raw: string | null, now: Date): Announcement[] {
  return parseAnnouncements(raw) ?? createSeedAnnouncements(now)
}

/** 公告 mock 資料層：公告管理與公告區讀同一份，資料存在 localStorage；封鎖儲存時只存在記憶體 */
export function AnnouncementsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [now, setNow] = useState(() => new Date())
  const [initial] = useState(() => {
    const raw = readStorage('localStorage', STORAGE_KEY)
    return { raw, list: loadAnnouncements(raw, new Date()) }
  })
  const [announcements, setAnnouncements] = useState(initial.list)
  /** 記憶體中的最新清單：封鎖儲存或寫入失敗時，存檔不是最新的，改用這份 */
  const latest = useRef(initial.list)
  /** latest 所根據的存檔內容；存檔和它不同，代表其他分頁改過 */
  const synced = useRef(initial.raw)

  /**
   * 套用一次變更並立即保存。存檔被其他分頁改過時，先讀出最新資料再套用，
   * 只把這一次的變更寫回，避免用本分頁的舊清單整份蓋掉其他分頁的修改。
   * 存檔沒被改過時沿用記憶體的清單，上一次寫入失敗（例如容量已滿）的變更才不會被舊存檔蓋回。
   */
  const apply = useCallback((change: (list: Announcement[]) => Announcement[]) => {
    const raw = readStorage('localStorage', STORAGE_KEY)
    const base = raw !== synced.current ? (parseAnnouncements(raw) ?? latest.current) : latest.current
    const next = change(base)
    latest.current = next
    setAnnouncements(next)
    const serialized = JSON.stringify(next)
    if (serialized === raw) {
      synced.current = raw
      return
    }
    // 寫入失敗時維持原本的對照，下次操作仍會沿用記憶體的清單
    synced.current = writeStorage('localStorage', STORAGE_KEY, serialized) ? serialized : raw
  }, [])

  // 第一次載入時保存範例資料
  useEffect(() => {
    apply((list) => list)
  }, [apply])

  // 其他分頁修改公告時，同步成最新資料
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const saved = parseAnnouncements(event.newValue)
      if (!saved) return
      synced.current = event.newValue
      latest.current = saved
      setAnnouncements(saved)
      // 一併更新現在時間，剛被下架或發布的公告才會立即反映
      setNow(new Date())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  const value = useMemo<AnnouncementsContextValue>(() => {
    const touch = () => setNow(new Date())
    /** 提前下架、刪除寫入前的檢查：用最新公告（含其他分頁的修改）與目前使用者重查管理權限，已下架的不再變動 */
    const checkManage = (list: Announcement[], id: string, at: Date): ManageResult => {
      const item = list.find((announcement) => announcement.id === id)
      if (!item || !canManage(currentUser, item)) return { ok: false, reason: 'unavailable' }
      if (getAnnouncementStatus(item, at) === 'expired') return { ok: false, reason: 'expired' }
      return { ok: true }
    }
    return {
      now,
      announcements,
      getAnnouncement: (id) => announcements.find((item) => item.id === id),
      createAnnouncement: (values, mode) => {
        const at = new Date()
        let result: CreateResult = { ok: false, reason: 'invalid', errors: {} }
        apply((list) => {
          // 寫入前用目前使用者的權限再檢查（部門需在 departmentOptions 內）
          const errors = validateAnnouncementForm(values, { now: at, mode, allowedDepartments: departmentOptions(currentUser) })
          if (hasErrors(errors)) {
            result = { ok: false, reason: 'invalid', errors }
            return list
          }
          const written = store.createAnnouncement(list, values, { now: at, userId: currentUser.id })
          result = { ok: true, created: written.created }
          return written.list
        })
        touch()
        return result
      },
      updateAnnouncement: (id, form, options) => {
        const at = new Date()
        let result: UpdateResult = { ok: false, reason: 'unavailable' }
        apply((list) => {
          // 用最新公告（含其他分頁的修改）與當下時間判斷狀態
          const item = list.find((announcement) => announcement.id === id)
          if (!item || !canManage(currentUser, item)) return list
          const status = getAnnouncementStatus(item, at)
          if (status === 'expired') {
            // 已下架的公告不能再修改，舊草稿（例如改選立即發布）不能讓它重新上線
            result = { ok: false, reason: 'expired' }
            return list
          }
          const published = status === 'published'
          // 只套用表單實際改過的欄位（和 base 不同的），其餘沿用最新公告
          const values = options?.base ? rebaseFormValues(form, options.base, announcementToForm(item)) : form
          if (published && !options?.onlyUnlocked && store.lockedFieldsChanged(item, values)) {
            result = { ok: false, reason: 'locked_fields_changed' }
            return list
          }
          const errors = validateAnnouncementForm(values, {
            now: at,
            mode: 'edit',
            original: item,
            originalIsPublished: published,
            // 已發布時範圍鎖定，依原公告的管理權限判斷；排程中可改範圍，部門需在允許清單內
            allowedDepartments: published ? undefined : departmentOptions(currentUser),
          })
          if (hasErrors(errors)) {
            result = { ok: false, reason: 'invalid', errors }
            return list
          }
          result = { ok: true }
          return store.updateAnnouncement(list, id, values, at)
        })
        touch()
        return result
      },
      unpublishAnnouncement: (id) => {
        const at = new Date()
        let result: ManageResult = { ok: false, reason: 'unavailable' }
        apply((list) => {
          result = checkManage(list, id, at)
          return result.ok ? store.unpublishAnnouncement(list, id, at) : list
        })
        touch()
        return result
      },
      deleteAnnouncement: (id) => {
        let result: ManageResult = { ok: false, reason: 'unavailable' }
        apply((list) => {
          result = checkManage(list, id, new Date())
          return result.ok ? store.deleteAnnouncement(list, id) : list
        })
        touch()
        return result
      },
      // 目前資料來自 localStorage mock，不會載入失敗；載入失敗畫面保留給之後接 API 使用
      loadFailed: false,
      reload: () => {
        apply(() => loadAnnouncements(readStorage('localStorage', STORAGE_KEY), new Date()))
        touch()
      },
    }
  }, [announcements, now, currentUser, apply])

  return <AnnouncementsContext.Provider value={value}>{children}</AnnouncementsContext.Provider>
}
