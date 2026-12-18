// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FeatureNotification } from '../../app/featureModules'
import { NotificationBell } from './NotificationBell'

const source = vi.hoisted(() => {
  let items: readonly { id: string; title: string; time: string }[] = []
  const listeners = new Set<() => void>()
  return {
    get: () => items,
    set(next: readonly { id: string; title: string; time: string }[]) {
      items = next
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
})

vi.mock('../../app/featureModules', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    featureModules: [{ name: 'test', useNotifications: () => useSyncExternalStore(source.subscribe, source.get) }],
  }
})
vi.mock('../../auth/currentUserContext', () => ({ useCurrentUser: () => ({ currentUser: { id: 'u1' } }) }))
vi.mock('../../mocks/notifications', () => ({ mockNotifications: [] }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null

/** 第 1 則最新，編號越大越舊 */
function makeNotifications(count: number): FeatureNotification[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `n${index + 1}`,
    title: `通知 ${index + 1}`,
    time: new Date(Date.UTC(2026, 0, 1, 12, 0) - index * 60_000).toISOString(),
  }))
}

const bell = () => document.querySelector('button[aria-expanded]') as HTMLButtonElement
const shownTitles = () => [...document.querySelectorAll('[role="dialog"] li p:first-child')].map((title) => title.textContent)

async function mount(items: FeatureNotification[]) {
  source.set(items)
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<NotificationBell />))
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  source.set([])
})

describe('鈴鐺只顯示最近 30 筆通知', () => {
  it('超過 30 則時只顯示最新 30 則', async () => {
    const items = makeNotifications(35)
    // 來源順序打亂，確認是依時間取最新的 30 則
    await mount([...items].reverse())
    await act(async () => bell().click())

    expect(shownTitles()).toEqual(items.slice(0, 30).map(({ title }) => title))
  })

  it('第 31 則是未讀時，打開鈴鐺後它仍維持未讀', async () => {
    const items = makeNotifications(31)
    await mount(items)
    expect(bell().getAttribute('aria-label')).toBe('通知（有未讀）')

    // 打開再關閉：顯示的 30 則變成已讀，紅點熄滅
    await act(async () => bell().click())
    await act(async () => bell().click())
    expect(bell().getAttribute('aria-label')).toBe('通知')

    // 最新的一則被來源移除，原本的第 31 則回到清單，而且仍然是未讀
    await act(async () => source.set(items.slice(1)))
    expect(bell().getAttribute('aria-label')).toBe('通知（有未讀）')

    await act(async () => bell().click())
    expect(shownTitles()).toContain('通知 31')
  })
})
