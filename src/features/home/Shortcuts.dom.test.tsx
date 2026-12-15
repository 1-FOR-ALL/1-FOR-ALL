// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { mockUsers } from '../../mocks/users'
import { Shortcuts } from './Shortcuts'

const user = mockUsers.find(({ id }) => id === 9)!
const coworker = mockUsers.find(({ id }) => id === 10)!
const keyFor = (id: number) => `eip.home.shortcuts.v1.${id}`

function view(person = user) {
  return (
    <MemoryRouter>
      <Shortcuts user={person} />
    </MemoryRouter>
  )
}

function linksFor(person = user) {
  const container = document.createElement('div')
  container.innerHTML = renderToStaticMarkup(view(person))
  return Array.from(container.querySelectorAll('a'), (link) => ({
    path: link.getAttribute('href'),
    label: link.textContent,
  }))
}

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('無效 JSON 使用原本的預設捷徑', () => {
  const defaults = linksFor()
  expect(defaults).toHaveLength(5)
  localStorage.setItem(keyFor(user.id), '{invalid')
  expect(linksFor()).toEqual(defaults)
})

it('忽略越權入口、重複入口和過長名稱，只讀取目前帳號的捷徑', () => {
  localStorage.setItem(
    keyFor(user.id),
    JSON.stringify([
      { path: '/calendar', label: '私人行事曆' },
      { path: '/calendar', label: '重複' },
      { path: '/announcements/manage', label: '越權' },
      { path: '/tasks', label: '長'.repeat(25) },
      { path: '/files', label: '附件' },
    ]),
  )
  localStorage.setItem(keyFor(coworker.id), JSON.stringify([{ path: '/messages', label: '同事的通訊' }]))

  expect(linksFor().map(({ path }) => path)).toEqual(['/calendar', '/files'])
  expect(linksFor()[0].label).toContain('私人行事曆')
  expect(linksFor(coworker).map(({ path }) => path)).toEqual(['/messages'])
  expect(linksFor(coworker)[0].label).toContain('同事的通訊')
})

it('從空狀態取消新增捷徑會直接關閉，回到原按鈕', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.setItem(keyFor(user.id), '[]')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(() => root.render(view()))
    const add = Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.trim() === '新增捷徑')!
    add.focus()
    await act(() => add.click())
    const dialog = document.querySelector('[role="dialog"][aria-label="新增捷徑"]')!
    const cancel = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === '取消')!
    await act(() => cancel.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(add)
    expect(localStorage.getItem(keyFor(user.id))).toBe('[]')
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})
