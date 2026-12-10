import { ChevronRight, MoreHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { MenuAction, MenuEntry } from '../domain/menu'

const itemClass =
  'flex h-10 w-full items-center justify-between gap-2 rounded px-3 text-left text-[15px] leading-6 outline-none hover:bg-paper-soft focus:bg-paper-soft disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:bg-transparent'

/** 選單內的項目（不含停用者）以方向鍵移動焦點 */
function moveFocus(list: HTMLElement | null, event: KeyboardEvent, onLeft?: () => void) {
  if (!list) return
  const buttons = [...list.querySelectorAll<HTMLButtonElement>(':scope > li > [role="menuitem"]:not([disabled])')]
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    event.stopPropagation()
    const step = event.key === 'ArrowDown' ? 1 : -1
    buttons[(index + step + buttons.length) % buttons.length]?.focus()
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus()
  } else if (event.key === 'ArrowLeft' && onLeft) {
    event.preventDefault()
    event.stopPropagation()
    onLeft()
  }
}

/**
 * 「⋯」操作選單（設計稿 5、5-1）：寬 200、項目高 40、刪除前有分隔線並用 warning 色＋垃圾桶圖示；
 * 下載有子選單時向左展開 200 寬。Esc、點選單外、選擇後關閉；方向鍵移動、Enter 選擇、→ 開子選單。
 */
export function RowMenu({ label, entries, onSelect }: { label: string; entries: MenuEntry[]; onSelect: (action: MenuAction) => void }) {
  const [open, setOpen] = useState(false)
  const [submenuOf, setSubmenuOf] = useState<MenuAction | null>(null)
  const [position, setPosition] = useState<CSSProperties>({})
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const subListRef = useRef<HTMLUListElement>(null)

  function close(returnFocus = true) {
    setOpen(false)
    setSubmenuOf(null)
    if (returnFocus) triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !listRef.current?.contains(target)) {
        setOpen(false)
        setSubmenuOf(null)
      }
    }
    // 選單是掛在 body 的固定定位：頁面捲動或視窗大小改變時位置會跑掉，直接關閉
    const onMove = (event: Event) => {
      if (listRef.current?.contains(event.target as Node)) return
      setOpen(false)
      setSubmenuOf(null)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    listRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus()
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [open])

  useEffect(() => {
    if (submenuOf) subListRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus()
  }, [submenuOf])

  /** 依按鈕位置決定選單位置：貼齊按鈕右側往下，下方放不下時往上 */
  function openMenu() {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const height = entries.length * 40 + 8 + (entries.some((entry) => entry.danger) ? 9 : 0)
      const below = rect.bottom + 4
      const top = below + height > window.innerHeight && rect.top - 4 - height > 0 ? rect.top - 4 - height : below
      setPosition({ top, left: Math.max(8, rect.right - 200) })
    }
    setOpen(true)
  }

  function choose(action: MenuAction) {
    close()
    onSelect(action)
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={(event) => event.key === 'Escape' && open && (event.stopPropagation(), close())}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            openMenu()
          }
        }}
        className="flex size-8 items-center justify-center rounded text-ink hover:bg-paper-soft"
      >
        <MoreHorizontal className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <ul
            ref={listRef}
            role="menu"
            aria-label={label}
            onKeyDown={(event) => moveFocus(listRef.current, event)}
            style={position}
            className="fixed z-40 flex w-50 flex-col rounded border border-line bg-white p-1 text-ink shadow-sm"
          >
            {entries.map((entry) => (
              <li key={entry.action} role="none" className="relative">
                {entry.danger && <div role="separator" className="my-1 h-px bg-line" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={entry.disabledReason !== null}
                  title={entry.disabledReason ?? undefined}
                  aria-haspopup={entry.submenu ? 'menu' : undefined}
                  aria-expanded={entry.submenu ? submenuOf === entry.action : undefined}
                  onClick={() => (entry.submenu ? setSubmenuOf(submenuOf === entry.action ? null : entry.action) : choose(entry.action))}
                  onKeyDown={(event) => {
                    if (entry.submenu && event.key === 'ArrowRight') {
                      event.preventDefault()
                      setSubmenuOf(entry.action)
                    }
                  }}
                  className={`${itemClass} ${entry.danger ? 'text-warning' : ''}`}
                >
                  <span className="flex items-center gap-2">
                    {entry.danger && <Trash2 className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                    {entry.label}
                  </span>
                  {entry.submenu && <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                </button>
                {entry.submenu && submenuOf === entry.action && (
                  <ul
                    ref={subListRef}
                    role="menu"
                    aria-label={entry.label}
                    onKeyDown={(event) =>
                      moveFocus(subListRef.current, event, () => {
                        setSubmenuOf(null)
                        listRef.current?.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')?.focus()
                      })
                    }
                    className="absolute top-0 right-full z-40 mr-1 flex w-50 flex-col rounded border border-line bg-white p-1 shadow-sm"
                  >
                    {entry.submenu.map((sub) => (
                      <li key={sub.action} role="none">
                        <button
                          type="button"
                          role="menuitem"
                          disabled={sub.disabledReason !== null}
                          title={sub.disabledReason ?? undefined}
                          onClick={() => choose(sub.action)}
                          className={itemClass}
                        >
                          {sub.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  )
}
