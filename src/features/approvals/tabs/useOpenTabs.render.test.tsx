import { renderToString } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useOpenTabs, type ModuleTabs } from './useOpenTabs'

/** 在指定路徑渲染一次 useOpenTabs，回傳這次 render 拿到的頁籤陣列 */
function tabsAt(path: string): ModuleTabs['tabs'] {
  let tabs: ModuleTabs['tabs'] | undefined
  function Probe() {
    tabs = useOpenTabs({ track: false }).tabs
    return null
  }
  const router = createMemoryRouter([{ path: '*', element: <Probe /> }], { initialEntries: [path] })
  renderToString(<RouterProvider router={router} />)
  return tabs!
}

describe('No open tabs', () => {
  // 回歸：沒有頁籤時每次 render 都回傳新的 []，ApprovalsLayout 的頂部列頁籤每次重設，
  // 版面不停重新渲染，從簽核首頁點「建立申請」或側欄其他功能時，網址變了畫面卻停在原頁
  it('returns the same empty array on every render in the module home', () => {
    const first = tabsAt('/approvals')
    expect(first).toEqual([])
    expect(tabsAt('/approvals')).toBe(first)
  })

  it('returns the same empty array outside any module', () => {
    expect(tabsAt('/no-such-module')).toBe(tabsAt('/no-such-module'))
  })
})
