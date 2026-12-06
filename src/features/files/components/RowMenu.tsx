import { ChevronRight, MoreHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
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
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
        setSubmenuOf(null)
      }
    }
    document.addEventListener('mousedown', onDown)
    listRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (submenuOf) subListRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus()
  }, [submenuOf])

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
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className="flex size-8 items-center justify-center rounded text-ink hover:bg-paper-soft"
      >
        <MoreHorizontal className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={listRef}
          role="menu"
          aria-label={label}
          onKeyDown={(event) => moveFocus(listRef.current, event)}
          className="absolute top-full right-0 z-30 mt-1 flex w-50 flex-col rounded border border-line bg-white p-1 text-ink shadow-sm"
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
        </ul>
      )}
    </div>
  )
}
