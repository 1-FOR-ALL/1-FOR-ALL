import type { User } from '../../types'
import { visibleScopes } from './selectors'
import type { BoardScope } from './types'

/** 選單最多顯示幾位同事 */
export const MENTION_LIMIT = 6

/**
 * 可提及的同事：看得到這個留言板的使用者（見 visibleScopes），排除目前使用者，依 users 原順序。
 * 公司留言板＝所有人；部門留言板＝該部門成員。被提及的人一定打得開這則留言。
 */
export function mentionCandidates(scope: BoardScope, currentUser: User, users: User[]): User[] {
  return users.filter((user) => user.id !== currentUser.id && visibleScopes(user).includes(scope))
}

/** 依「@」後面已輸入的文字篩選姓名，最多 MENTION_LIMIT 位 */
export function filterCandidates(candidates: User[], query: string): User[] {
  return candidates.filter((user) => user.name.includes(query)).slice(0, MENTION_LIMIT)
}

/**
 * 游標前是否正在輸入提及：往前找最近的「@」，它必須在開頭或接在空白、換行之後，
 * 且「@」到游標之間沒有空白或換行。是的話回傳「@」的位置與已輸入的篩選文字。
 */
export function activeMentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const start = before.lastIndexOf('@')
  if (start < 0) return null
  if (start > 0 && !/\s/.test(before[start - 1])) return null
  const query = before.slice(start + 1)
  if (/\s/.test(query)) return null
  return { start, query }
}

/** 把 start 到 caret 之間（「@」與篩選文字）換成「@姓名 」，回傳新文字與新游標位置 */
export function insertMention(text: string, start: number, caret: number, name: string): { text: string; caret: number } {
  const inserted = `@${name} `
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length }
}

/** 文字裡是否提及這個姓名；判斷方式和畫面上的醒目標示（splitMentions）相同，「@王小明華」不算提及「王小明」 */
export function mentionsName(text: string, name: string, names: string[]): boolean {
  return splitMentions(text, names).some((part) => part.type === 'mention' && part.name === name)
}

export type MentionPart = { type: 'text'; text: string } | { type: 'mention'; text: string; name: string }

/** 把文字切成一般片段與提及片段；只認 names 裡的姓名，同一位置符合多個時取最長的 */
export function splitMentions(text: string, names: string[]): MentionPart[] {
  const sorted = [...names].sort((a, b) => b.length - a.length)
  const parts: MentionPart[] = []
  let plain = ''
  let index = 0
  while (index < text.length) {
    const name = text[index] === '@' ? sorted.find((candidate) => text.startsWith(candidate, index + 1)) : undefined
    if (name) {
      if (plain) parts.push({ type: 'text', text: plain })
      plain = ''
      parts.push({ type: 'mention', text: `@${name}`, name })
      index += name.length + 1
    } else {
      plain += text[index]
      index += 1
    }
  }
  if (plain) parts.push({ type: 'text', text: plain })
  return parts
}

/** 文字中提及、但看不到指定留言板的使用者（依 users 原順序、不重複）；用來在發布前擋下對方收不到的提及 */
export function unreachableMentions(text: string, scope: BoardScope, users: User[]): User[] {
  const names = new Set(
    splitMentions(
      text,
      users.map((user) => user.name),
    ).flatMap((part) => (part.type === 'mention' ? [part.name] : [])),
  )
  return users.filter((user) => names.has(user.name) && !visibleScopes(user).includes(scope))
}
