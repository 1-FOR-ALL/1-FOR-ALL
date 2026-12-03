import { renderToString } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { mockUsers } from '../../../mocks/users'
import { appRoutes } from '../../../appRoutes'
import { STORAGE_KEY, getApprovalStore } from '../store/approvalStore'
import { getOpenTabsStore } from '../../../lib/useOpenTabs'

// 測試環境沒有 localStorage：用記憶體版本代替（側欄收合狀態與簽核資料都會讀寫它）
const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
})

/** 以指定身分在指定路徑渲染整個 App（含側欄、頂部列與背景頁籤），回傳 HTML */
function renderAll(path: string, userId: number): string {
  const memoryRouter = createMemoryRouter(appRoutes, { initialEntries: [path] })
  const currentUser = mockUsers.find((user) => user.id === userId)!
  return renderToString(
    <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId: () => {} }}>
      <RouterProvider router={memoryRouter} />
    </CurrentUserContext.Provider>,
  )
}

/**
 * 去掉背景（隱藏）頁籤的內容，只留下畫面上看得到的部分。
 * 頁籤容器是 main 裡相鄰的 div：每段從 <div data-tab= 開始，最後一段延伸到 </main> 之後。
 */
function withoutHiddenTabs(html: string): string {
  return html
    .split(/(?=<div data-tab=)/)
    .map((part) => {
      if (!/^<div data-tab="[^"]*" hidden=""/.test(part)) return part
      const mainEnd = part.indexOf('</main>')
      return mainEnd < 0 ? '' : part.slice(mainEnd)
    })
    .join('')
}

/** 以指定身分在指定路徑渲染整個 App，只回傳看得到的 HTML */
function render(path: string, userId: number): string {
  return withoutHiddenTabs(renderAll(path, userId))
}

const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

describe('approval pages render inside the shared layout', () => {
  it('home page shows counts and recent activity for 陳志豪', () => {
    const html = text(render('/approvals', 8))
    expect(html).toContain('文件簽核')
    expect(html).toContain('件等待您簽核')
    expect(html).toContain('申請人：林冠宇')
  })

  it('home page shows own progress for 王小明', () => {
    const html = text(render('/approvals', 9))
    expect(html).toContain('我的申請・請修改後重送')
    expect(html).toContain('我的申請・已結案')
  })

  it('create page shows the form and parent/child tabs', () => {
    const html = render('/approvals/new', 9)
    expect(text(html)).toContain('建立申請')
    expect(text(html)).toContain('簽核關卡設定')
    expect(html).toContain('關閉建立申請')
    expect(html).toContain('border-t-yellow-400')
  })

  it('pending list lists items awaiting 劉建宏', () => {
    const html = text(render('/approvals/pending', 5))
    expect(html).toContain('待簽核 5')
    expect(html).toContain('共 5 筆')
  })

  it('my requests shows 王小明 with filter chips', () => {
    const html = text(render('/approvals/mine', 9))
    expect(html).toContain('全部 9')
    expect(html).toContain('已撤銷')
  })

  it('review detail shows actions only to the current approver', () => {
    expect(text(render('/approvals/review/demo-10', 8))).toContain('核准')
    expect(render('/approvals/review/demo-10', 8)).toContain('請輸入簽核意見')
    expect(render('/approvals/review/demo-10', 5)).not.toContain('請輸入簽核意見')
  })

  it('request detail of a returned request shows banner and both actions', () => {
    const html = text(render('/approvals/requests/demo-03', 9))
    expect(html).toContain('退回意見（陳志豪')
    expect(html).toContain('撤銷申請')
    expect(html).toContain('修改後重送')
  })

  it('request detail of an approved request has no actions', () => {
    const html = text(render('/approvals/requests/demo-04', 9))
    expect(html).not.toContain('撤銷申請')
    expect(html).not.toContain('修改後重送')
  })

  it('unknown request id shows 找不到此申請 with a link back to the approval home', () => {
    const html = render('/approvals/requests/does-not-exist', 9)
    expect(text(html)).toContain('找不到此申請')
    expect(text(html)).toContain('回到文件簽核首頁')
    expect(html).toMatch(/<a[^>]*href="\/approvals"[^>]*>回到文件簽核首頁<\/a>/)
  })

  it('Attachment display: a demo attachment shows 下載 disabled with the 示範資料 tooltip', () => {
    // demo-01 附件 att-01「報價單_B廠商.pdf」沒有實際檔案
    const html = render('/approvals/requests/demo-01', 9)
    expect(html).toContain('報價單_B廠商.pdf')
    expect(html).toMatch(/<span[^>]*aria-disabled="true"[^>]*title="示範資料，無實際檔案"[^>]*>下載<\/span>/)
    expect(html).not.toMatch(/<a[^>]*download=/)
  })

  it('edit page of a returned request shows the banner and 重新送出', () => {
    const html = text(render('/approvals/requests/demo-03/edit', 9))
    expect(html).toContain('修改申請')
    expect(html).toContain('重新送出')
  })

  it('sidebar marks 文件簽核 active with yellow on sub-paths and shows the pending dot', () => {
    const html = render('/approvals/review/demo-10', 8)
    expect(html).toMatch(/aria-current="page"[^>]*class="[^"]*bg-yellow-200[^"]*"[^>]*>.*?文件簽核/s)
    expect(html).toContain('有待處理事項')
  })

  it('other modules keep a single teal tab', () => {
    const html = render('/calendar', 9)
    expect(html).toContain('border-t-teal-400')
    expect(html).not.toContain('關閉')
  })
})

// 會改動資料的測試結束後，回到示範資料
afterEach(() => {
  getOpenTabsStore().set({}, null)
  memory.delete(STORAGE_KEY)
  getApprovalStore().reload()
})

/** 取出 HTML 中第一個文字為 label 的狀態標籤（含 class） */
function tagHtml(html: string, label: string): string | undefined {
  return html.match(new RegExp(`<span[^>]*class="[^"]*"[^>]*>(?:<svg[\\s\\S]*?</svg>)?${label}</span>`))?.[0]
}

describe('Approval routes: edit route for a non-editable request', () => {
  it('does not show the form for an approved request (redirects to 申請詳情)', () => {
    const html = text(render('/approvals/requests/demo-04/edit', 9))
    expect(html).not.toContain('修改申請')
    expect(html).not.toContain('存草稿')
  })
})

describe('Request detail page: withdraw from detail', () => {
  it('after withdrawing, the request shows 已撤銷 and no action buttons', () => {
    // demo-01：王小明的採購申請，簽核中
    const before = text(render('/approvals/requests/demo-01', 9))
    expect(before).toContain('撤銷申請')

    const result = getApprovalStore().dispatch('demo-01', { type: 'withdraw' }, 9)
    expect(result.ok).toBe(true)

    const after = text(render('/approvals/requests/demo-01', 9))
    expect(after).toContain('已撤銷')
    expect(after).not.toContain('撤銷申請')
    expect(after).not.toContain('修改後重送')
  })
})

describe('Status tag rendering: same tag on every page', () => {
  it('a returned request shows the identical 已退回 tag on home, my requests and detail', () => {
    const tags = ['/approvals', '/approvals/mine', '/approvals/requests/demo-03'].map((path) =>
      tagHtml(render(path, 9), '已退回'),
    )
    expect(tags[0]).toBeDefined()
    expect(tags[0]).toContain('bg-warning-soft')
    expect(new Set(tags).size).toBe(1)
  })
})

describe('Sidebar active background follows item dot color', () => {
  it.each([
    // [path, user, item label, active background]
    ['/approvals', 9, '文件簽核', 'bg-yellow-200'],
    ['/projects', 9, '專案管理', 'bg-yellow-300'],
    ['/announcements', 9, '公告區', 'bg-teal-200'],
    ['/announcements/manage', 8, '公告管理', 'bg-teal-300'],
  ] as const)('%s → %s uses %s', (path, userId, label, background) => {
    const html = render(path, userId)
    const active = html.match(/<a[^>]*aria-current="page"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? ''
    expect(text(active)).toContain(label)
    expect(active).toContain(background)
  })
})

describe('Live pending dot for approvals: dot clears after last approval', () => {
  it('the dot disappears once 陳志豪 approves every pending request, without reloading the store', () => {
    expect(render('/approvals', 8)).toContain('有待處理事項')
    for (const id of ['demo-01', 'demo-10', 'demo-11']) {
      expect(getApprovalStore().dispatch(id, { type: 'approve', comment: '' }, 8).ok).toBe(true)
    }
    const html = render('/approvals', 8)
    expect(html).not.toContain('有待處理事項')
    expect(text(html)).toContain('0 件等待您簽核')
  })
})

describe('Open sub-page tabs per module: top bar', () => {
  const openTabs = {
    '/approvals': [
      { key: '/approvals/pending', path: '/approvals/pending' },
      { key: '/approvals/mine', path: '/approvals/mine' },
    ],
  }
  const header = (html: string) => html.match(/<header[\s\S]*?<\/header>/)?.[0] ?? ''

  it('shows 文件簽核, 待簽核 ×, 我的申請 × with 我的申請 active', () => {
    getOpenTabsStore().set(openTabs, null)
    const bar = header(render('/approvals/mine', 9))
    expect(text(bar).trim()).toBe('文件簽核 待簽核 我的申請')
    expect(bar).toContain('關閉待簽核')
    expect(bar).toContain('關閉我的申請')
    expect(bar).not.toContain('關閉文件簽核')
    expect(bar.match(/<a[^>]*aria-current="page"[^>]*>([^<]*)</)?.[1]).toBe('我的申請')
  })

  it('back on the module home the opened tabs stay and 文件簽核 is active', () => {
    getOpenTabsStore().set(openTabs, null)
    const bar = header(render('/approvals', 9))
    expect(text(bar).trim()).toBe('文件簽核 待簽核 我的申請')
    expect(bar.match(/<a[^>]*aria-current="page"[^>]*>([^<]*)</)?.[1]).toBe('文件簽核')
  })

  it('request tabs are titled with the request number', () => {
    getOpenTabsStore().set({ '/approvals': [{ key: '/approvals/mine', path: '/approvals/mine' }] }, null)
    expect(text(header(render('/approvals/requests/demo-03', 9))).trim()).toBe('文件簽核 我的申請 SF-20261120-003')
  })

  it('only the current module tabs are shown', () => {
    getOpenTabsStore().set(openTabs, null)
    expect(text(header(render('/calendar', 9))).trim()).toBe('行事曆')
  })
})

describe('Tab content is kept while switching tabs', () => {
  const openTabs = {
    '/approvals': [
      { key: '/approvals/pending', path: '/approvals/pending' },
      { key: '/approvals/new', path: '/approvals/new' },
      { key: '/approvals/mine', path: '/approvals/mine' },
    ],
  }

  it('keeps every open tab mounted and shows only the current one', () => {
    getOpenTabsStore().set(openTabs, null)
    const html = renderAll('/approvals/mine', 9)
    // 首頁與三個已開頁籤各有一份頁面
    expect(html).toMatch(/<div data-tab="\/approvals" hidden="">/)
    expect(html).toMatch(/<div data-tab="\/approvals\/pending" hidden="">/)
    expect(html).toMatch(/<div data-tab="\/approvals\/new" hidden="">/)
    expect(html).toMatch(/<div data-tab="\/approvals\/mine">/)
    expect(text(html)).toContain('簽核關卡設定') // 建立申請頁仍在背景
    const visible = text(render('/approvals/mine', 9))
    expect(visible).toContain('全部 9')
    expect(visible).not.toContain('簽核關卡設定')
  })

  it('a background tab of a request that can no longer be edited renders nothing instead of redirecting', () => {
    getOpenTabsStore().set(
      { '/approvals': [{ key: '/approvals/requests/demo-04', path: '/approvals/requests/demo-04/edit' }] },
      null,
    )
    const html = renderAll('/approvals', 9)
    expect(html).toMatch(/<div data-tab="\/approvals\/requests\/demo-04" hidden=""><\/div>/)
  })

  it('a closed tab is no longer mounted', () => {
    getOpenTabsStore().set({ '/approvals': [{ key: '/approvals/pending', path: '/approvals/pending' }] }, null)
    expect(renderAll('/approvals', 9)).not.toContain('data-tab="/approvals/new"')
  })
})
