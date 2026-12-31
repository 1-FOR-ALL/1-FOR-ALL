import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { invitableUsers, loadPeople, onPeopleChange, usePeople, userDepartmentLabel, userName } from '../people'
import { PersonChip } from './parts'

/**
 * 輸入姓名開頭挑人（設計稿「2-1. 新增專案（邀請成員下拉）」「3-6. 邀請成員（直接輸入）」）：
 * 選到的人以標籤顯示在欄位內，按 ✕ 移除；unavailable 裡的人（建立者、已加入）顯示成灰色不能選。
 * 人選是全公司（管理員的部門顯示「管理員」）；共用的 User 沒有員工編號和 Email，所以只能用姓名搜尋。
 */
export function PeopleSearch({
  label,
  selectedIds,
  onChange,
  unavailable,
  disabled = false,
  showChips = true,
}: {
  label: string
  selectedIds: readonly number[]
  onChange: (ids: number[]) => void
  /** 不能選的人：使用者 id → 右側顯示的原因（「建立者」「已加入」） */
  unavailable: ReadonlyMap<number, string>
  disabled?: boolean
  /** 已選的人要不要以標籤顯示在欄位內（邀請對話框另外有「已選成員」區，不重複顯示） */
  showChips?: boolean
}) {
  const id = useId()
  const [text, setText] = useState('')
  // 後端模式的人選來自通訊錄：讀到之後重新列出；讀取失敗時在欄位下方提示並提供重試
  const people = usePeople()
  // 對話框打開時重讀一次通訊錄：登入之後才新增的同事也找得到（示範模式沒有作用；重讀失敗時保留原本的名單）
  useEffect(() => {
    void loadPeople()
  }, [])
  // 人員名單更新後（重讀到新的名單，或後端說沒有權限、名單清掉了）：已選的人不在名單裡就拿掉，不能再送出
  const [dropped, setDropped] = useState(0)
  useEffect(
    () =>
      onPeopleChange((next) => {
        if (next.status !== 'ready' && next.status !== 'error') return
        const known = new Set(next.people.map((person) => person.id))
        const kept = selectedIds.filter((userId) => known.has(userId))
        if (kept.length === selectedIds.length) return
        setDropped(selectedIds.length - kept.length)
        onChange(kept)
      }),
    [selectedIds, onChange],
  )
  // 習慣用「@姓名」提人的使用者會先打 @（全形 ＠ 也算），比對前去掉
  const keyword = text.trim().replace(/^[@＠]+\s*/, '')
  const candidates = keyword ? invitableUsers().filter((user) => user.name.startsWith(keyword) && !selectedIds.includes(user.id)) : []
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)

  // 清單用 fixed 定位貼著欄位：對話框有 overflow，用 absolute 會被裁掉、蓋住下方按鈕。
  // 下方空間不夠時改往上開。直接改 style，不經過 state。
  useLayoutEffect(() => {
    if (!keyword) return
    const place = () => {
      const field = box.current?.getBoundingClientRect()
      const menu = list.current
      if (!field || !menu) return
      const below = window.innerHeight - field.bottom - 12
      const above = field.top - 12
      const up = below < Math.min(menu.scrollHeight, 240) && above > below
      menu.style.left = `${field.left}px`
      menu.style.width = `${field.width}px`
      menu.style.maxHeight = `${Math.max(Math.min(up ? above : below, 240), 80)}px`
      menu.style.top = up ? 'auto' : `${field.bottom + 4}px`
      menu.style.bottom = up ? `${window.innerHeight - field.top + 4}px` : 'auto'
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [keyword, candidates.length, selectedIds.length])

  function pick(userId: number) {
    if (disabled) return
    setDropped(0)
    onChange([...selectedIds, userId])
    setText('')
  }

  return (
    <div className="relative flex flex-col gap-1">
      <label htmlFor={id} className="text-[12px] leading-4 font-bold text-ink">
        {label}
      </label>
      <div
        ref={box}
        className="flex min-h-9 flex-wrap items-center gap-2 rounded border border-line bg-white px-3 py-1 focus-within:border-ink has-disabled:bg-paper-soft"
      >
        {showChips &&
          selectedIds.map((userId) => (
            <PersonChip
              key={userId}
              name={userName(userId)}
              onRemove={() => onChange(selectedIds.filter((other) => other !== userId))}
              disabled={disabled}
            />
          ))}
        <input
          id={id}
          role="combobox"
          aria-expanded={candidates.length > 0}
          aria-controls={`${id}-list`}
          value={text}
          disabled={disabled}
          placeholder={!showChips || selectedIds.length === 0 ? '輸入姓名' : ''}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && text) {
              event.stopPropagation()
              setText('')
            }
            // Enter 選第一位可以選的人
            const first = candidates.find((user) => !unavailable.has(user.id))
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && first) {
              event.preventDefault()
              pick(first.id)
            }
          }}
          className="min-w-24 flex-1 bg-transparent text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3"
        />
      </div>
      {people.status === 'error' && (
        <p role="alert" className="flex items-center gap-2 text-[12px] leading-4 font-bold text-warning">
          人員名單載入失敗
          <button type="button" className="underline" onClick={() => void loadPeople()}>
            重試
          </button>
        </p>
      )}
      {dropped > 0 && (
        <p role="status" className="text-[12px] leading-4 font-bold text-warning">
          已選的 {dropped} 位已不在人員名單，已從已選名單移除
        </p>
      )}
      {people.status === 'loading' && <p className="text-[12px] leading-4 text-ink-3">人員名單載入中…</p>}
      {/* 送出中（disabled）收起人選清單：等待回應時不能再改選到的人 */}
      {keyword && !disabled && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label="符合的人選"
          className="fixed z-[60] flex flex-col overflow-y-auto rounded border border-line bg-white py-2 shadow-sm"
        >
          {candidates.length === 0 && <li className="px-4 py-2 text-[13px] leading-5 text-ink-2">沒有符合的人選</li>}
          {candidates.map((user) => {
            const reason = unavailable.get(user.id)
            return (
              <li key={user.id} role="option" aria-selected={false} aria-disabled={reason ? true : undefined}>
                <button
                  type="button"
                  disabled={Boolean(reason)}
                  onClick={() => pick(user.id)}
                  className="flex w-full items-center justify-between gap-4 px-4 py-1.5 text-left hover:bg-paper-soft disabled:cursor-not-allowed disabled:hover:bg-white"
                >
                  <span className="flex flex-col">
                    <span className={`text-[15px] leading-6 font-bold ${reason ? 'text-ink-3' : 'text-ink'}`}>{user.name}</span>
                    <span className={`text-[13px] leading-5 ${reason ? 'text-ink-3' : 'text-ink-2'}`}>{userDepartmentLabel(user)}</span>
                  </span>
                  {reason && <span className="text-[12px] leading-4 font-bold text-ink-3">{reason}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
