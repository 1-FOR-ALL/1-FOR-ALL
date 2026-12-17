import { useId, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type SyntheticEvent } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { mockUsers } from '../../mocks/users'
import { departmentLabels, type User } from '../../types'
import { activeMentionQuery, filterCandidates, insertMention, mentionCandidates } from './mentions'
import { Avatar } from './parts'
import type { BoardScope } from './types'

type Field = HTMLInputElement | HTMLTextAreaElement

/**
 * 「@」提及：給輸入框或內文框用的事件處理，以及要放在同一個 relative 容器內的同事選單。
 * 選單開著時，↑／↓ 移動、Enter 插入、Esc 關閉；中文輸入法選字中的 Enter 不處理。
 */
export function useMentionField(value: string, onChange: (value: string) => void, scope: BoardScope) {
  const { currentUser } = useCurrentUser()
  const listId = useId()
  const fieldRef = useRef<Field | null>(null)
  const [mention, setMention] = useState<{ start: number; caret: number; query: string } | null>(null)
  const [active, setActive] = useState(0)
  // 按 Esc 關掉的「@」位置：之後只移動游標（React 的 onSelect 在放開按鍵時也會觸發）不會重新打開，改了文字才會
  const dismissedRef = useRef<number | null>(null)

  const candidates = useMemo(() => mentionCandidates(scope, currentUser, mockUsers), [scope, currentUser])
  const options = mention ? filterCandidates(candidates, mention.query) : []
  const activeIndex = Math.min(active, Math.max(0, options.length - 1))

  const sync = (field: Field) => {
    fieldRef.current = field
    const caret = field.selectionStart ?? field.value.length
    const match = activeMentionQuery(field.value, caret)
    const found = match && match.start !== dismissedRef.current ? match : null
    // 篩選文字變了就把選取移回第一位
    if (found && (mention?.query !== found.query || mention?.start !== found.start)) setActive(0)
    setMention(found ? { ...found, caret } : null)
  }

  const pick = (user: User) => {
    if (!mention) return
    const next = insertMention(value, mention.start, mention.caret, user.name)
    onChange(next.text)
    setMention(null)
    // 等 React 寫入新文字後再把游標放到插入的「@姓名 」之後
    requestAnimationFrame(() => {
      const field = fieldRef.current
      if (!field) return
      field.focus()
      field.setSelectionRange(next.caret, next.caret)
    })
  }

  const fieldProps = {
    value,
    'aria-autocomplete': 'list' as const,
    'aria-expanded': mention !== null,
    'aria-controls': mention ? listId : undefined,
    'aria-activedescendant': mention && options.length > 0 ? `${listId}-${activeIndex}` : undefined,
    onChange: (event: ChangeEvent<Field>) => {
      dismissedRef.current = null
      onChange(event.target.value)
      sync(event.target)
    },
    onSelect: (event: SyntheticEvent<Field>) => sync(event.currentTarget),
    onBlur: () => setMention(null),
    onKeyDown: (event: KeyboardEvent<Field>) => {
      if (!mention || event.nativeEvent.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        dismissedRef.current = mention.start
        setMention(null)
      } else if (event.key === 'ArrowDown' && options.length > 0) {
        event.preventDefault()
        setActive((activeIndex + 1) % options.length)
      } else if (event.key === 'ArrowUp' && options.length > 0) {
        event.preventDefault()
        setActive((activeIndex - 1 + options.length) % options.length)
      } else if (event.key === 'Enter') {
        if (options.length > 0) {
          // 有候選人時 Enter 只用來選人，不送出表單、不換行
          event.preventDefault()
          pick(options[activeIndex])
        } else {
          // 沒有符合的同事：關掉選單，Enter 照常送出或換行
          dismissedRef.current = mention.start
          setMention(null)
        }
      }
    },
  }

  const menu = mention ? (
    <ul
      id={listId}
      role="listbox"
      aria-label="提及同事"
      className="absolute top-full left-0 z-30 mt-1 flex w-72 flex-col rounded border border-line bg-white p-1 shadow-sm"
    >
      {options.length === 0 ? (
        <li className="px-2 py-2 text-[13px] leading-5 text-ink-2">沒有符合的同事</li>
      ) : (
        options.map((user, index) => (
          <li
            key={user.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === activeIndex}
            // mousedown 先於輸入框的 blur，避免選單在點選前就關閉
            onMouseDown={(event) => {
              event.preventDefault()
              pick(user)
            }}
            onMouseEnter={() => setActive(index)}
            className={`flex h-9 cursor-pointer items-center gap-2 rounded px-2 text-[15px] leading-6 text-ink ${index === activeIndex ? 'bg-teal-50' : ''}`}
          >
            <Avatar userId={user.id} />
            <span className="font-bold">{user.name}</span>
            <span className="text-[13px] leading-5 text-ink-2">{user.department ? departmentLabels[user.department] : '管理員'}</span>
          </li>
        ))
      )}
    </ul>
  ) : null

  return { fieldProps, menu }
}
