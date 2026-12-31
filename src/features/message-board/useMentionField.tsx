import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent, type SyntheticEvent } from 'react'
import { MENTION_LIMIT, activeMentionQuery, insertMention } from './mentions'
import { useMessageBoard } from './messageBoardContext'
import { Avatar } from './parts'
import type { BoardScope, Member } from './types'

type Field = HTMLInputElement | HTMLTextAreaElement

/**
 * 「@」提及：給輸入框或內文框用的事件處理，以及要放在同一個 relative 容器內的同事選單。
 * 選單開著時，↑／↓ 移動、Enter 插入、Esc 關閉；中文輸入法選字中的 Enter 不處理。
 * 候選人向資料層查詢（示範模式立即回來，後端模式要等後端回應）：結果回來前選單不顯示內容、Enter 沒有作用，
 * 較早的查詢比較晚回來時丟棄；查不到時顯示「同事名單載入失敗」，Enter 的行為和沒有符合的同事相同。
 * onPick：使用者從選單選了一位同事時通知（新增留言的表單用來記下提及過的人）。
 * disabled：送出後、結果回來前為 true。欄位鎖定、選單關閉，晚回來的同事名單也不會再打開選單或改寫文字；
 * 否則這段期間多打的字不會送到後端，成功後畫面關閉或換頁，使用者會以為也存到了。
 */
export function useMentionField(
  value: string,
  onChange: (value: string) => void,
  scope: BoardScope,
  onPick?: (member: Member) => void,
  disabled = false,
) {
  const { searchMembers } = useMessageBoard()
  const listId = useId()
  const fieldRef = useRef<Field | null>(null)
  const [mention, setMention] = useState<{ start: number; caret: number; query: string } | null>(null)
  const [active, setActive] = useState(0)
  // 鎖定時關掉開著的選單；解除鎖定後也不會自己再打開
  if (disabled && mention !== null) setMention(null)
  // 按 Esc 關掉的「@」位置：之後只移動游標（React 的 onSelect 在放開按鍵時也會觸發）不會重新打開，改了文字才會
  const dismissedRef = useRef<number | null>(null)

  // 查詢結果連同它的條件一起記下；條件和目前的不同（新的查詢還沒回來）就當作還在讀取
  const query = mention?.query ?? null
  const searchKey = query === null ? null : `${scope}\n${query}`
  const [found, setFound] = useState<{ key: string; members: Member[] | null } | null>(null)
  useEffect(() => {
    if (query === null) return
    const key = `${scope}\n${query}`
    let stale = false
    searchMembers(scope, query).then(
      (members) => {
        if (!stale) setFound({ key, members: members.slice(0, MENTION_LIMIT) })
      },
      () => {
        if (!stale) setFound({ key, members: null })
      },
    )
    return () => {
      stale = true
    }
  }, [searchMembers, scope, query])
  const loaded = found !== null && found.key === searchKey
  const failed = loaded && found.members === null
  const options: Member[] = loaded ? (found.members ?? []) : []
  const activeIndex = Math.min(active, Math.max(0, options.length - 1))

  const sync = (field: Field) => {
    fieldRef.current = field
    if (disabled) return
    const caret = field.selectionStart ?? field.value.length
    const match = activeMentionQuery(field.value, caret)
    const next = match && match.start !== dismissedRef.current ? match : null
    // 篩選文字變了就把選取移回第一位
    if (next && (mention?.query !== next.query || mention?.start !== next.start)) setActive(0)
    setMention(next ? { ...next, caret } : null)
  }

  const pick = (member: Member) => {
    if (!mention || disabled) return
    const next = insertMention(value, mention.start, mention.caret, member.name)
    onChange(next.text)
    onPick?.(member)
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
    disabled,
    'aria-autocomplete': 'list' as const,
    'aria-expanded': mention !== null,
    'aria-controls': mention ? listId : undefined,
    'aria-activedescendant': mention && options.length > 0 ? `${listId}-${activeIndex}` : undefined,
    onChange: (event: ChangeEvent<Field>) => {
      if (disabled) return
      dismissedRef.current = null
      onChange(event.target.value)
      sync(event.target)
    },
    onSelect: (event: SyntheticEvent<Field>) => sync(event.currentTarget),
    onBlur: () => setMention(null),
    onKeyDown: (event: KeyboardEvent<Field>) => {
      if (!mention || disabled || event.nativeEvent.isComposing) return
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
        if (!loaded) {
          // 名單還沒回來：先攔下，不然想選人的 Enter 會把沒寫完的內容送出去
          event.preventDefault()
        } else if (options.length > 0) {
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

  // 結果還沒回來時先不顯示選單，避免閃一下「沒有符合的同事」
  const menu =
    mention && loaded && !disabled ? (
      <ul
        id={listId}
        role="listbox"
        aria-label="提及同事"
        className="absolute top-full left-0 z-30 mt-1 flex w-72 flex-col rounded border border-line bg-white p-1 shadow-sm"
      >
        {options.length === 0 ? (
          <li className="px-2 py-2 text-[13px] leading-5 text-ink-2">{failed ? '同事名單載入失敗' : '沒有符合的同事'}</li>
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
              <Avatar name={user.name} />
              <span className="font-bold">{user.name}</span>
              {user.detail && <span className="text-[13px] leading-5 text-ink-2">{user.detail}</span>}
            </li>
          ))
        )}
      </ul>
    ) : null

  return { fieldProps, menu }
}
