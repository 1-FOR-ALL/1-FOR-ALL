import {
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardCheck,
  FileText,
  Folder,
  Mail,
  Megaphone,
  MessageSquare,
  Plus,
  Settings,
} from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { canAccessPage } from '../../auth/access'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Select, type SelectOption } from '../../components/ui/Select'
import { TextField } from '../../components/ui/TextField'
import { navItems } from '../../config/navItems'
import { readLocalPreference, writeLocalPreference } from '../../lib/localPreferences'
import type { User } from '../../types'
import { approvalPaths } from '../approvals/routes'

const appearance: Partial<Record<string, { label?: string; detail?: string; Icon: typeof FileText }>> = {
  '/announcements': { Icon: Megaphone },
  '/broadcasts': { Icon: Megaphone },
  '/message-board': { Icon: MessageSquare },
  '/attendance': { Icon: ClipboardCheck },
  '/calendar': { Icon: CalendarDays, detail: '查看與管理行程' },
  '/messages': { Icon: Mail, detail: '聊天室與訊息' },
  '/files': { Icon: Folder, detail: '個人專案檔案' },
  [approvalPaths.home]: { Icon: Check, label: '簽核中心', detail: '處理待簽核項目' },
}

const defaultPaths = [approvalPaths.mine, '/calendar', approvalPaths.home, '/messages', '/files']
const labelLength = 24
type Shortcut = { path: string; label: string }
type ShortcutEditor =
  | { type: 'manage' }
  | { type: 'edit'; original?: string; path: string; label: string; fromEmpty?: boolean }
  | { type: 'delete'; path: string }

function getDestinations(user: Pick<User, 'role' | 'department'>) {
  const destinations = navItems
    .filter((item) => item.path !== '/' && canAccessPage(item, user))
    .map(({ group, label, path }) => ({
      path,
      label: appearance[path]?.label ?? label,
      detail: appearance[path]?.detail ?? label,
      Icon: appearance[path]?.Icon ?? FileText,
      personal: group === '個人作業',
    }))
  return [{ path: approvalPaths.mine, label: '我的申請', detail: '查看本人申請進度', Icon: FileText, personal: true }, ...destinations]
}

function readShortcuts(storageKey: string, allowed: Set<string>): Shortcut[] {
  const stored = readLocalPreference(storageKey)
  if (stored !== null) {
    try {
      const entries: unknown = JSON.parse(stored)
      if (Array.isArray(entries)) {
        const seen = new Set<string>()
        return entries.filter((entry: unknown): entry is Shortcut => {
          if (!entry || typeof entry !== 'object' || !('path' in entry) || !('label' in entry)) return false
          if (typeof entry.path !== 'string' || !allowed.has(entry.path) || seen.has(entry.path) || typeof entry.label !== 'string')
            return false
          if (entry.label.length > labelLength) return false
          seen.add(entry.path)
          return true
        })
      }
    } catch {
      // 讀不到有效的偏好設定時使用首頁預設捷徑。
    }
  }
  return defaultPaths.filter((path) => allowed.has(path)).map((path) => ({ path, label: '' }))
}

function ShortcutDestinationSelect({
  value,
  options,
  onChange,
}: {
  value: string
  options: SelectOption<string>[]
  onChange: (path: string) => void
}) {
  const fieldRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const field = fieldRef.current
    const dialog = field?.closest<HTMLElement>('[role="dialog"]')
    const trigger = field?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')
    if (!field || !dialog || !trigger) return

    // 以對話框的捲動視窗為界，避免選單可捲動的區域落在對話框外。
    const fitMenu = () => {
      const top = dialog.getBoundingClientRect().top + dialog.clientTop
      const button = trigger.getBoundingClientRect()
      const gap = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 4 || 4
      const above = button.top - top - gap
      const below = top + dialog.clientHeight - button.bottom - gap
      field.toggleAttribute('data-menu-above', above > below)
      field.style.setProperty('--shortcut-menu-height', `${Math.max(0, Math.floor(Math.max(above, below)))}px`)
    }

    const observer = new ResizeObserver(fitMenu)
    observer.observe(dialog)
    observer.observe(trigger)
    dialog.addEventListener('scroll', fitMenu)
    fitMenu()
    return () => {
      observer.disconnect()
      dialog.removeEventListener('scroll', fitMenu)
    }
  }, [])

  return (
    <div
      ref={fieldRef}
      className={`[&_[role=listbox]]:max-h-[min(8rem,var(--shortcut-menu-height,8rem))]
        [&_[role=listbox]]:overflow-y-auto [&_[role=listbox]]:overscroll-y-contain [&_[role=option]]:shrink-0
        [&[data-menu-above]_[role=listbox]]:top-auto [&[data-menu-above]_[role=listbox]]:bottom-full
        [&[data-menu-above]_[role=listbox]]:mt-0 [&[data-menu-above]_[role=listbox]]:mb-1`}
    >
      <Select className="w-full" label="功能入口" value={value} options={options} onChange={onChange} />
    </div>
  )
}

export function Shortcuts({ user }: { user: User }) {
  const destinations = getDestinations(user)
  const byPath = new Map(destinations.map((item) => [item.path, item]))
  const storageKey = `eip.home.shortcuts.v1.${user.id}`
  const [items, setItems] = useState(() => readShortcuts(storageKey, new Set(byPath.keys())))
  const [editor, setEditor] = useState<ShortcutEditor>()
  const formId = useId()
  const triggerRef = useRef<HTMLDivElement>(null)
  const emptyTriggerRef = useRef<HTMLButtonElement>(null)
  const used = new Set(items.map(({ path }) => path))
  const options = destinations.filter(({ path }) => path === (editor?.type === 'edit' ? editor.original : undefined) || !used.has(path))
  const editDestination = editor?.type === 'edit' ? byPath.get(editor.path) : undefined
  const manage = () => setEditor({ type: 'manage' })

  function update(next: Shortcut[]) {
    setItems(next)
    writeLocalPreference(storageKey, JSON.stringify(next))
    manage()
  }

  function close() {
    setEditor(undefined)
    triggerRef.current?.querySelector('button')?.focus()
  }

  function cancelEdit() {
    if (editor?.type === 'edit' && editor.fromEmpty) {
      setEditor(undefined)
      emptyTriggerRef.current?.focus()
    } else {
      manage()
    }
  }

  function save() {
    if (editor?.type !== 'edit' || !options.some(({ path }) => path === editor.path)) return
    const next = { path: editor.path, label: editor.label.trim() }
    update(editor.original ? items.map((item) => (item.path === editor.original ? next : item)) : [...items, next])
  }

  return (
    <section aria-labelledby="home-shortcuts" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 border-b-2 border-line-strong pb-1">
        <h2 id="home-shortcuts" className="text-xl leading-7 font-bold">
          常用功能
        </h2>
        <div ref={triggerRef}>
          <Button variant="text" aria-haspopup="dialog" onClick={manage}>
            <Settings size={16} aria-hidden="true" /> 管理常用功能
          </Button>
        </div>
      </div>
      {items.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 @sm:grid-cols-2 @2xl:grid-cols-3 @5xl:grid-cols-5 @5xl:gap-6">
          {items.map(({ path, label }) => {
            const { label: defaultLabel, detail, Icon, personal } = byPath.get(path)!
            return (
              <li key={path} className="min-w-0">
                <Link
                  to={path}
                  className={`flex h-full min-h-19 items-center gap-3 rounded-lg border border-line p-3 ${personal ? 'hover:bg-yellow-50' : 'hover:bg-teal-50'}`}
                >
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded ${personal ? 'bg-yellow-100 text-yellow-800' : 'bg-teal-100 text-teal-800'}`}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block wrap-break-word font-semibold">{label || defaultLabel}</span>
                    {detail !== (label || defaultLabel) && <span className="block text-sm text-ink-2">{detail}</span>}
                  </span>
                  <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState
          title="尚未新增常用功能"
          action={
            <Button
              variant="secondary"
              onClick={(event) => {
                emptyTriggerRef.current = event.currentTarget
                setEditor({ type: 'edit', path: '', label: '', fromEmpty: true })
              }}
            >
              新增捷徑
            </Button>
          }
        />
      )}

      {editor?.type === 'manage' && (
        <Dialog
          title="管理常用功能"
          onClose={close}
          showClose
          actions={
            <Button variant="secondary" onClick={close}>
              完成
            </Button>
          }
        >
          {items.length > 0 ? (
            <ul className="divide-y divide-line">
              {items.map(({ path, label }) => (
                <li className="flex flex-wrap items-center gap-2 py-2" key={path}>
                  <span className="min-w-0 flex-1 wrap-break-word font-semibold">{label || byPath.get(path)?.label}</span>
                  <Button
                    variant="text"
                    aria-label={`編輯 ${label || byPath.get(path)?.label}`}
                    onClick={() => setEditor({ type: 'edit', original: path, path, label })}
                  >
                    編輯
                  </Button>
                  <Button
                    variant="text"
                    className="text-warning-strong"
                    aria-label={`刪除 ${label || byPath.get(path)?.label}`}
                    onClick={() => setEditor({ type: 'delete', path })}
                  >
                    刪除
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">尚未新增捷徑。</p>
          )}
          <Button
            className="self-start"
            variant="secondary"
            disabled={options.length === 0}
            onClick={() => setEditor({ type: 'edit', path: '', label: '' })}
          >
            <Plus size={16} aria-hidden="true" /> 新增捷徑
          </Button>
        </Dialog>
      )}
      {editor?.type === 'edit' && (
        <Dialog
          title={editor.original ? '編輯捷徑' : '新增捷徑'}
          onClose={cancelEdit}
          actions={
            <>
              <Button variant="secondary" onClick={cancelEdit}>
                取消
              </Button>
              <Button type="submit" form={formId} disabled={!editDestination}>
                儲存
              </Button>
            </>
          }
        >
          <form
            id={formId}
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              save()
            }}
          >
            <ShortcutDestinationSelect
              value={editor.path}
              options={options.map(({ path, label }) => ({ value: path, label }))}
              onChange={(path) => setEditor({ ...editor, path })}
            />
            <TextField
              label="顯示名稱（選填）"
              value={editor.label}
              placeholder={editDestination?.label}
              maxLength={labelLength}
              onChange={(event) => setEditor({ ...editor, label: event.target.value })}
            />
          </form>
        </Dialog>
      )}
      {editor?.type === 'delete' && (
        <Dialog
          title="刪除捷徑"
          onClose={manage}
          actions={
            <>
              <Button variant="secondary" onClick={manage}>
                取消
              </Button>
              <Button variant="danger" onClick={() => update(items.filter(({ path }) => path !== editor.path))}>
                刪除
              </Button>
            </>
          }
        >
          <p>要從常用功能移除「{items.find(({ path }) => path === editor.path)?.label || byPath.get(editor.path)?.label}」嗎？</p>
        </Dialog>
      )}
    </section>
  )
}
