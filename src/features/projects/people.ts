import { useSyncExternalStore } from 'react'
import { isRemoteMode } from './mode'
import { ApiError } from '../../lib/api/client'
import { mockUsers } from '../../mocks/users'
import { departmentLabels, type User } from '../../types'
import { getProjectStore } from './projectStore'
import { fetchDirectory } from './remote'
import type { ProjectMember } from './types'

/**
 * 專案模組用到的人員資料：姓名、部門、可以邀請的人。
 * 示範模式查示範人員名單。後端模式查後端的通訊錄（GET /api/directory）；
 * 通訊錄還沒讀到或不含某個人時，姓名退回專案資料裡後端附的姓名。
 */

export type PeopleStatus = 'idle' | 'loading' | 'ready' | 'error'

interface PeopleState {
  status: PeopleStatus
  people: readonly User[]
}

const EMPTY: PeopleState = { status: 'idle', people: [] }
const UNKNOWN = '未知使用者'
let state: PeopleState = EMPTY
let ticket = 0
const listeners = new Set<() => void>()

function publish(next: PeopleState) {
  state = next
  listeners.forEach((listener) => listener())
}

/**
 * 後端模式：讀取通訊錄。較早發出的讀取晚回來時丟棄；重讀失敗而先前讀到過時保留名單。
 * 後端說沒有權限（403）時不保留：先前讀到的名單不能繼續拿來選人。
 */
export async function loadPeople(): Promise<void> {
  if (!isRemoteMode()) return
  const mine = ++ticket
  if (state.status !== 'ready') publish({ ...state, status: 'loading' })
  try {
    const people = await fetchDirectory()
    if (mine === ticket) publish({ status: 'ready', people })
  } catch (error) {
    if (mine !== ticket) return
    const denied = error instanceof ApiError && error.status === 403
    if (denied || state.status !== 'ready') publish({ status: 'error', people: [] })
  }
}

/** 登入者換人時清掉前一位讀到的通訊錄；進行中的讀取作廢 */
export function clearPeople() {
  ticket += 1
  if (state !== EMPTY) publish(EMPTY)
}

/** 專案資料裡後端附的姓名（成員、建立者、封存者） */
function nameFromProjects(id: number): string | undefined {
  for (const project of getProjectStore().getAll()) {
    const member = project.members.find((item) => item.userId === id)
    if (member?.name) return member.name
    if (project.createdBy === id && project.createdByName) return project.createdByName
    if (project.archivedBy === id && project.archivedByName) return project.archivedByName
  }
  return undefined
}

export function findUser(id: number | null): User | undefined {
  const people = isRemoteMode() ? state.people : mockUsers
  return people.find((user) => user.id === id)
}

export function userName(id: number | null): string {
  if (id === null) return UNKNOWN
  return findUser(id)?.name ?? (isRemoteMode() ? nameFromProjects(id) : undefined) ?? UNKNOWN
}

/** 成員的姓名：後端有附就用後端的 */
export function memberName(member: ProjectMember): string {
  return member.name ?? userName(member.userId)
}

/** 使用者的部門名稱；管理員沒有部門，顯示「管理員」 */
export function userDepartmentLabel(user: Pick<User, 'department'>): string {
  return user.department ? departmentLabels[user.department] : '管理員'
}

/** 成員的部門名稱：後端有附就用後端的；查不到人時顯示「—」 */
export function memberDepartmentLabel(member: ProjectMember): string {
  if (member.department !== undefined) return userDepartmentLabel({ department: member.department })
  const user = findUser(member.userId)
  return user ? userDepartmentLabel(user) : '—'
}

/** 可以被邀請的人：全公司，包含管理員。後端模式來自通訊錄，還沒讀到時是空的 */
export function invitableUsers(): readonly User[] {
  return isRemoteMode() ? state.people : mockUsers
}

/** 後端模式：通訊錄每次更新（讀到新的名單、或被清掉）時通知；回傳取消訂閱的函式 */
export function onPeopleChange(listener: (state: PeopleState) => void): () => void {
  const notify = () => listener(state)
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const READY: PeopleState = { status: 'ready', people: mockUsers }

/** React hook：人員名單的讀取狀態；名單更新時重新渲染。示範模式一律是 ready */
export function usePeople(): PeopleState {
  return useSyncExternalStore(subscribe, () => (isRemoteMode() ? state : READY))
}
