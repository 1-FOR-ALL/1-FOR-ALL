import { departmentLabels, type Department, type User } from '../../types'
import type { Announcement, AnnouncementStatus, RegionFilter, StatusFilter } from './types'

export const DEPARTMENTS = Object.keys(departmentLabels) as Department[]

type Viewer = Pick<User, 'id' | 'role' | 'department'>

/**
 * 公告目前的狀態。
 *
 * 後端模式（status_from_server）：直接採用後端回報的狀態，不看這台電腦的時間——電腦時間比後端慢時，後端已下架的公告不會被當成
 * 還在發布；比後端快時，還在發布的公告不會提前消失。狀態隨每 30 秒的重新讀取更新，發布與下架最多晚 30 秒反映。
 *
 * 示範模式依時間推導：到下架時間為 expired，發布時間前為 scheduled，其餘為 published。
 * 紀錄的 status 已經是 published 時不退回 scheduled（寫入當下已發布，不因為時間往回調又退回排程中）。
 */
export function getAnnouncementStatus(
  announcement: Pick<Announcement, 'publish_at' | 'expire_at'> & { status?: AnnouncementStatus; status_from_server?: boolean },
  now: Date,
): AnnouncementStatus {
  if (announcement.status_from_server && announcement.status) return announcement.status
  const time = now.getTime()
  if (time >= Date.parse(announcement.expire_at)) return 'expired'
  if (time < Date.parse(announcement.publish_at) && announcement.status !== 'published') return 'scheduled'
  return 'published'
}

/**
 * 公告管理列表看得到的公告（未下架）：
 * 管理員看全部；主管看「已發布且為全公司或自己部門」加上「自己建立的排程中」。
 */
export function canSee(user: Viewer, announcement: Announcement, now: Date): boolean {
  const status = getAnnouncementStatus(announcement, now)
  if (status === 'expired') return false
  if (user.role === 'admin') return true
  if (user.role !== 'manager') return false
  if (status === 'scheduled') return announcement.created_by === user.id
  return announcement.scope === 'company' || announcement.department_id === user.department
}

/** 可編輯、提前下架、刪除：管理員全部；主管只有自己建立的 */
export function canManage(user: Viewer, announcement: Announcement): boolean {
  if (user.role === 'admin') return true
  return user.role === 'manager' && announcement.created_by === user.id
}

/** 可編輯、提前下架、刪除：後端有回傳 can_manage 就以它為準，否則依角色判斷（示範模式） */
export function canManageAnnouncement(user: Viewer, announcement: Announcement): boolean {
  return announcement.can_manage ?? canManage(user, announcement)
}

/** 歷史公告看得到的：管理員全部；主管只有自己建立的 */
export function canSeeHistory(user: Viewer, announcement: Announcement, now: Date): boolean {
  if (getAnnouncementStatus(announcement, now) !== 'expired') return false
  if (user.role === 'admin') return true
  return user.role === 'manager' && announcement.created_by === user.id
}

/** 置頂在前，其次依發布時間新到舊 */
export function sortForList(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || Date.parse(b.publish_at) - Date.parse(a.publish_at))
}

/** 依下架時間新到舊 */
export function sortForHistory(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => Date.parse(b.expire_at) - Date.parse(a.expire_at))
}

export function matchesRegion(announcement: Announcement, region: RegionFilter): boolean {
  if (region === 'all') return true
  if (region === 'company') return announcement.scope === 'company'
  return announcement.scope === 'department' && announcement.department_id === region
}

/** 標題包含關鍵字（不分大小寫）；空字串視為不搜尋 */
export function matchesSearch(announcement: Announcement, search: string): boolean {
  const keyword = search.trim().toLowerCase()
  return !keyword || announcement.title.toLowerCase().includes(keyword)
}

/** 公告管理列表：可見範圍 → 區域 → 狀態 → 標題搜尋，再排序 */
export function filterManageList(
  list: Announcement[],
  user: Viewer,
  now: Date,
  filters: { region: RegionFilter; status: StatusFilter; search: string },
): Announcement[] {
  return sortForList(
    list.filter(
      (item) =>
        canSee(user, item, now) &&
        matchesRegion(item, filters.region) &&
        (filters.status === 'all' || getAnnouncementStatus(item, now) === filters.status) &&
        matchesSearch(item, filters.search),
    ),
  )
}

/** 歷史公告：可見範圍 → 區域 → 標題搜尋，依下架時間新到舊 */
export function filterHistory(
  list: Announcement[],
  user: Viewer,
  now: Date,
  filters: { region: RegionFilter; search: string },
): Announcement[] {
  return sortForHistory(
    list.filter((item) => canSeeHistory(user, item, now) && matchesRegion(item, filters.region) && matchesSearch(item, filters.search)),
  )
}

/** 公告區某個內容頁籤：只有已發布；company 頁籤列全公司，部門頁籤列該部門 */
export function filterBoard(list: Announcement[], now: Date, tab: 'company' | Department, search: string): Announcement[] {
  return sortForList(
    list.filter(
      (item) =>
        getAnnouncementStatus(item, now) === 'published' &&
        (tab === 'company' ? item.scope === 'company' : item.scope === 'department' && item.department_id === tab) &&
        matchesSearch(item, search),
    ),
  )
}

/** 區域下拉選項：管理員有全部部門，主管只有自己的部門 */
export function regionOptions(user: Viewer): RegionFilter[] {
  const departments = user.role === 'admin' ? DEPARTMENTS : user.department ? [user.department] : []
  return ['all', 'company', ...departments]
}

/** 新增／重新發布時可選的部門：管理員全部，主管只有自己的部門 */
export function departmentOptions(user: Viewer): Department[] {
  if (user.role === 'admin') return DEPARTMENTS
  return user.department ? [user.department] : []
}

/** 公告區的內容頁籤：員工為全公司＋自己部門，管理員為全公司＋所有部門 */
export function boardTabs(user: Viewer): Array<'company' | Department> {
  if (user.role === 'admin') return ['company', ...DEPARTMENTS]
  return user.department ? ['company', user.department] : ['company']
}

/** 公告區看得到的公告：已發布，且範圍在使用者的公告區頁籤內 */
export function canSeeOnBoard(user: Viewer, announcement: Announcement, now: Date): boolean {
  if (getAnnouncementStatus(announcement, now) !== 'published') return false
  if (announcement.scope === 'company') return true
  return announcement.department_id != null && boardTabs(user).includes(announcement.department_id)
}

export function regionLabel(region: RegionFilter): string {
  if (region === 'all') return '全部區域'
  if (region === 'company') return '全公司'
  return departmentLabels[region]
}

/** 分頁：回傳該頁資料與總頁數；頁碼超出時夾回最後一頁 */
export function paginate<T>(list: T[], page: number, size: number): { rows: T[]; page: number; pageCount: number } {
  const pageCount = Math.max(1, Math.ceil(list.length / size))
  const current = Math.min(Math.max(1, page), pageCount)
  return {
    rows: list.slice((current - 1) * size, current * size),
    page: current,
    pageCount,
  }
}
