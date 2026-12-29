import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { CurrentUserContext } from '../../../auth/currentUserContext'
import { TopBarTabsContext, type TopBarTab } from '../../../components/topBar/topBarTabsContext'
import { mockUsers } from '../../../mocks/users'
import type { User } from '../../../types'
import { MessageBoardProvider } from '../MessageBoardProvider'
import { MessageBoardContext, useMessageBoard, type MessageBoardContextValue, type WriteResult } from '../messageBoardContext'
import { featureModule } from '../module'
import type { PostDetail, PostSummary, ReplyView } from '../types'

/*
 * 瀏覽器環境（happy-dom）的測試工具：檔案開頭加上 `// @vitest-environment happy-dom` 再使用。
 * 掛載留言板的資料層（MessageBoardProvider）與模組路由（/message-board、/message-board/manage）；
 * 不經過共用版面與登入流程，登入者直接由 context 給，頂部列頁籤由 tabs() 讀出。
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export const userOf = (id: number): User => {
  const user = mockUsers.find((item) => item.id === id)
  if (!user) throw new Error(`沒有 id 為 ${id} 的 mock 使用者`)
  return user
}

/** 常用的 mock 使用者 */
export const ADMIN = userOf(1)
export const SALES_MANAGER = userOf(8)
export const WANG = userOf(9)
export const HR_STAFF = userOf(3)

export interface Mounted {
  container: HTMLElement
  /** 最近一次渲染時 useMessageBoard() 的值 */
  ctx: () => MessageBoardContextValue
  /** 模組提供給頂部列的頁籤 */
  tabs: () => TopBarTab[] | null
  router: ReturnType<typeof createMemoryRouter> | null
  /** 目前的路徑（含查詢字串） */
  path: () => string
  navigate: (to: string) => Promise<void>
  setUser: (user: User) => Promise<void>
  /** 重新渲染（假的 context 值改了之後呼叫） */
  rerender: () => Promise<void>
  unmount: () => void
}

let current: { root: Root; container: HTMLElement } | null = null

export function unmountMessageBoard() {
  if (!current) return
  const { root, container } = current
  current = null
  act(() => root.unmount())
  container.remove()
}

/**
 * 掛載留言板資料層。path 有值時連同模組路由一起掛載；沒有時只掛資料層，相當於使用者停在其他模組的頁面。
 * 不會清除 localStorage／sessionStorage，需要乾淨的種子資料時由測試自己在 beforeEach 清除。
 * fake 有值時不掛真的資料層，改用它回傳的 context 值（每次渲染都重新呼叫），用來測頁面在各種讀取與寫入結果下的畫面。
 */
export async function mountMessageBoard(user: User, path?: string, fake?: () => MessageBoardContextValue): Promise<Mounted> {
  unmountMessageBoard()
  document.body.innerHTML = ''
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  current = { root, container }

  let latest: MessageBoardContextValue | null = null
  let tabs: TopBarTab[] | null = null
  function Probe() {
    latest = useMessageBoard()
    return null
  }
  const topBar = {
    tabs: null,
    setTabs: (next: TopBarTab[] | null) => {
      tabs = next
    },
  }
  const routes = featureModule.routes
  const router = path
    ? createMemoryRouter(
        [
          { path: '/message-board', ...routes['/message-board'] },
          { path: '/message-board/manage', ...routes['/message-board/manage'] },
          { path: '*', element: <p>其他頁面</p> },
        ],
        { initialEntries: [path] },
      )
    : null
  const setCurrentUserId = () => {}
  const tree = (currentUser: User): ReactNode => (
    <CurrentUserContext.Provider value={{ currentUser, setCurrentUserId }}>
      <TopBarTabsContext.Provider value={topBar}>
        {fake ? (
          <FakeProvider fake={fake}>
            <Probe />
            {router && <RouterProvider router={router} />}
          </FakeProvider>
        ) : (
          <MessageBoardProvider>
            <Probe />
            {router && <RouterProvider router={router} />}
          </MessageBoardProvider>
        )}
      </TopBarTabsContext.Provider>
    </CurrentUserContext.Provider>
  )
  let shownUser = user
  await act(async () => {
    root.render(tree(user))
  })
  await settle()
  return {
    container,
    ctx: () => {
      if (!latest) throw new Error('資料層還沒有渲染')
      return latest
    },
    tabs: () => tabs,
    router,
    path: () => (router ? router.state.location.pathname + router.state.location.search : ''),
    navigate: async (to) => {
      await act(async () => {
        await router?.navigate(to)
      })
      await settle()
    },
    setUser: async (next) => {
      shownUser = next
      await act(async () => {
        root.render(tree(next))
      })
      await settle()
    },
    rerender: async () => {
      await act(async () => {
        root.render(tree(shownUser))
      })
      await settle()
    },
    unmount: unmountMessageBoard,
  }
}

function FakeProvider({ fake, children }: { fake: () => MessageBoardContextValue; children: ReactNode }) {
  return <MessageBoardContext.Provider value={fake()}>{children}</MessageBoardContext.Provider>
}

/** 測試用的留言摘要（後端回傳後轉好的樣子）；預設是王小明（id 9）發在公司留言板的一般留言 */
export function summary(id: string, overrides: Partial<PostSummary> = {}): PostSummary {
  return {
    id,
    scope: 'company',
    title: `留言 ${id}`,
    body: `留言 ${id} 的內文`,
    author_id: 9,
    author_name: '王小明',
    created_at: '2026-12-20T02:00:00.000Z',
    updated_at: '2026-12-20T02:00:00.000Z',
    is_pinned: false,
    status: 'normal',
    view_count: 0,
    reply_count: 0,
    replier_count: 0,
    latest_repliers: [],
    is_unread: false,
    has_new_mention: false,
    mention_names: [],
    ...overrides,
  }
}

export function reply(id: string, overrides: Partial<ReplyView> = {}): ReplyView {
  return {
    id,
    author_id: 10,
    author_name: '林冠宇',
    body: `回覆 ${id}`,
    created_at: '2026-12-21T02:00:00.000Z',
    deleted: false,
    mention_names: [],
    ...overrides,
  }
}

export function detail(id: string, overrides: Partial<PostDetail> = {}): PostDetail {
  const replies = overrides.replies ?? []
  return { ...summary(id, { reply_count: replies.filter((item) => !item.deleted).length }), replies, ...overrides }
}

const OK: WriteResult = { ok: true, value: undefined }

/** 假的資料層：預設列表是空的且已讀到、所有留言都不存在、所有寫入都成功；用 overrides 換掉要測的部分 */
export function fakeContext(overrides: Partial<MessageBoardContextValue> = {}): MessageBoardContextValue {
  const noWatch = () => () => {}
  return {
    identity: 'fake',
    list: { status: 'ready', posts: [] },
    watchList: noWatch,
    reloadList: () => {},
    manageList: () => ({ status: 'ready', posts: [] }),
    watchManage: noWatch,
    reloadManage: () => {},
    postState: () => ({ status: 'missing' }),
    watchPost: noWatch,
    reloadPost: () => {},
    peekPost: () => null,
    unread: { total: 0, mentioned: 0, company: false, dept: false },
    notifications: [],
    createPost: async (_values, scope) => ({ ok: true, value: summary('new', { scope }) }),
    updatePost: async () => OK,
    deletePost: async () => OK,
    addReply: async () => OK,
    updateReply: async () => OK,
    deleteReply: async () => OK,
    setPinned: async () => OK,
    setStatus: async () => OK,
    restorePost: async () => ({ ok: true, value: 'normal' }),
    setReplyDeleted: async () => OK,
    openPost: () => {},
    markRead: () => {},
    searchMembers: async () => [],
    findUnreachable: async () => ({ ok: true, value: [] }),
    ...overrides,
  }
}

/** 假的資料層裡「讀到了這則留言」：postState 與 peekPost 都回傳它 */
export function withPost(post: PostDetail): Pick<MessageBoardContextValue, 'postState' | 'peekPost'> {
  return {
    postState: (postId) => (postId === post.id ? { status: 'ready', post } : { status: 'missing' }),
    peekPost: (postId) => (postId === post.id ? post : null),
  }
}

/** 可以從外面決定何時完成的 Promise：模擬還沒回來的後端回應 */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** 等待已經排入的非同步工作（Promise 回呼與 React 更新）完成 */
export async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
  })
}

/** 畫面上的文字（包含對話框：Dialog 以 portal 掛在 body） */
export const pageText = () => document.body.textContent ?? ''

const named = (name: string) => (element: Element) => element.textContent?.trim() === name || element.getAttribute('aria-label') === name

export function buttonNamed(name: string, within: ParentNode = document.body): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find(named(name))
  if (!found) throw new Error(`找不到按鈕「${name}」`)
  return found
}

export const hasButton = (name: string, within: ParentNode = document.body) => [...within.querySelectorAll('button')].some(named(name))

export function linkNamed(name: string): HTMLAnchorElement {
  const found = [...document.body.querySelectorAll('a')].find((link) => link.textContent?.includes(name))
  if (!found) throw new Error(`找不到連結「${name}」`)
  return found
}

export async function click(element: HTMLElement) {
  await act(async () => {
    element.click()
  })
  await settle()
}

/** 在受控的輸入框輸入文字（觸發 React 的 onChange），游標放在最後 */
export async function typeInto(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(element, value)
    element.setSelectionRange(value.length, value.length)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await settle()
}

export async function pressKey(element: HTMLElement, key: string) {
  await act(async () => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
  await settle()
}

export function field(label: string): HTMLInputElement | HTMLTextAreaElement {
  const found = document.body.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `input[aria-label="${label}"], textarea[aria-label="${label}"]`,
  )
  if (found) return found
  const byLabel = [...document.body.querySelectorAll('label')].find((item) => item.textContent?.trim().startsWith(label))
  const control = byLabel?.htmlFor ? document.getElementById(byLabel.htmlFor) : byLabel?.querySelector('input, textarea')
  if (!control) throw new Error(`找不到欄位「${label}」`)
  return control as HTMLInputElement | HTMLTextAreaElement
}

/** 送出某個欄位所在的表單 */
export async function submitFormOf(element: HTMLElement) {
  const form = element.closest('form')
  if (!form) throw new Error('欄位不在表單裡')
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  await settle()
}

/** 列表下方「共 N 則留言」的 N；沒有這行字（空狀態、載入中）時回傳 null */
export function totalCount(): number | null {
  const match = /共\s*(\d+)\s*則留言/.exec(pageText())
  return match ? Number(match[1]) : null
}

/** 列表上的留言卡片標題（一般留言板與管理頁的卡片標題都是 h2） */
export const cardTitles = () => [...document.body.querySelectorAll('h2')].map((heading) => heading.textContent ?? '')
