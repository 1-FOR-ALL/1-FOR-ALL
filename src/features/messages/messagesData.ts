import { mockUsers } from '../../mocks/users'
import { departmentLabels, type User } from '../../types'

export interface DirectoryContact {
  id: number
  name: string
  employeeNumber: string
  department: string
  email: string
}

export interface Message {
  id: string
  author: string
  text: string
  sentAt: string
  isMine: boolean
}

interface RoomDetails {
  id: string
  title: string
  unread: number
  messages: Message[]
}

export type Room = RoomDetails &
  ({ kind: 'notes' | 'department' } | { kind: 'direct'; contactId: number } | { kind: 'group'; memberIds: number[]; managerId: number })

export const directory: DirectoryContact[] = mockUsers.map(({ id, name, department }) => {
  const employeeNumber = `E${String(id).padStart(4, '0')}`
  return {
    id,
    name,
    employeeNumber,
    department: department ? departmentLabels[department] : '公司管理',
    email: `${employeeNumber.toLowerCase()}@example.com`,
  }
})

export function initialRooms(user: User): Room[] {
  const rooms: Room[] = [{ id: 'notes', title: '我的記事', kind: 'notes', unread: 0, messages: [] }]

  if (user.department) {
    rooms.push({ id: 'department', title: `${departmentLabels[user.department]}群組`, kind: 'department', unread: 0, messages: [] })
  }

  // 一般成員的示範帳號有一則尚未讀取的自訂群組訊息。
  if (user.id === 9) {
    rooms.push({
      id: 'project',
      title: '入口網站專案',
      kind: 'group',
      memberIds: [8, 9, 10],
      managerId: 8,
      unread: 1,
      messages: [
        {
          id: 'project-welcome',
          author: '陳志豪',
          text: '首頁線稿已經更新，請大家有空時看一下。',
          sentAt: '2026-12-06T09:30:00+08:00',
          isMine: false,
        },
      ],
    })
  }

  return rooms
}
