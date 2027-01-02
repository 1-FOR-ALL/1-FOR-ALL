// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ADMIN,
  HR_STAFF,
  SALES_MANAGER,
  WANG,
  buttonNamed,
  cardTitles,
  click,
  deferred,
  detail,
  fakeContext,
  field,
  hasButton,
  linkNamed,
  mountMessageBoard,
  pageText,
  pressKey,
  reply,
  submitFormOf,
  summary,
  totalCount,
  typeInto,
  unmountMessageBoard,
  withPost,
} from './test/mountMessageBoard'
import type { WriteResult } from './messageBoardContext'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(() => unmountMessageBoard())

/*
 * 示範模式的基準：種子資料在各列表的「共 N 則留言」。
 * 資料層介面調整前（dev f9d097c）量到的數字：公司留言板 4、業務部 3、所有部門 7、管理頁一般 11、封存 2、已刪除 2。
 * 之後的修改不能改變它們。
 */
describe('示範模式的基準筆數', () => {
  it.each([
    ['王小明的公司留言板', WANG, '/message-board', 4],
    ['王小明的業務部', WANG, '/message-board/dept', 3],
    ['管理員的所有部門', ADMIN, '/message-board/dept', 7],
    ['管理頁「一般」', ADMIN, '/message-board/manage', 11],
    ['管理頁「封存」', ADMIN, '/message-board/manage/archived', 2],
    ['管理頁「已刪除」', ADMIN, '/message-board/manage/deleted', 2],
  ] as const)('%s', async (_name, user, path, expected) => {
    await mountMessageBoard(user, path)
    expect(totalCount()).toBe(expected)
  })
})

describe('字數上限（兩種模式都檢查）', () => {
  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it('一般詳情的回覆超過 2000 個字時不新增，輸入的文字還在', async () => {
    await mountMessageBoard(WANG, '/message-board/seed-company-seating')
    const before = /回覆（(\d+)）/.exec(pageText())?.[1]
    const long = '字'.repeat(2001)
    await typeInto(field('回覆內容'), long)
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('回覆最多 2000 個字')
    expect(field('回覆內容').value).toBe(long)
    expect(/回覆（(\d+)）/.exec(pageText())?.[1]).toBe(before)
  })

  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it('管理詳情的回覆超過 2000 個字時不新增', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/seed-company-seating')
    await typeInto(field('回覆內容'), '字'.repeat(2001))
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('回覆最多 2000 個字')
  })

  // spectra-scenario: message-board / 超過上限時不送出 / 字數邊界
  it('標題超過 100 個字時不建立留言', async () => {
    const mounted = await mountMessageBoard(WANG, '/message-board/new')
    await typeInto(field('標題'), '字'.repeat(101))
    await typeInto(field('內文'), '內文')
    await click(buttonNamed('發布'))
    expect(pageText()).toContain('標題最多 100 個字')
    expect(mounted.path()).toBe('/message-board/new')
  })
})

describe('置頂只限一般留言', () => {
  // spectra-scenario: message-board-management / 封存留言的詳情按鈕
  it('封存留言的管理詳情沒有置頂按鈕', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/seed-sales-q3-review')
    expect(pageText()).toContain('Q3 業績檢討會議紀錄')
    expect(hasButton('取消封存')).toBe(true)
    expect(hasButton('刪除留言')).toBe(true)
    expect(hasButton('置頂')).toBe(false)
    expect(hasButton('取消置頂')).toBe(false)
  })

  // spectra-scenario: message-board-management / 封存的留言不能改置頂
  it('置頂的留言封存後沒有置頂按鈕，取消封存後仍是置頂', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/seed-company-year-end-party')
    expect(hasButton('取消置頂')).toBe(true)
    await click(buttonNamed('封存'))
    expect(hasButton('取消置頂')).toBe(false)
    expect(hasButton('置頂')).toBe(false)
    await click(buttonNamed('取消封存'))
    expect(hasButton('取消置頂')).toBe(true)
  })
})

const REJECTED: WriteResult<never> = { ok: false, uncertain: false, message: '這則留言已被封存或刪除，無法完成這個操作' }

describe('一般留言板（示範模式）', () => {
  it('發布後打開新留言，點擊數 1，頂部列多一個頁籤', async () => {
    const mounted = await mountMessageBoard(WANG, '/message-board/new?board=dept')
    await typeInto(field('標題'), '客戶回饋整理')
    await typeInto(field('內文'), '這週的客戶回饋')
    await click(buttonNamed('發布'))
    expect(mounted.path()).toMatch(/^\/message-board\/(?!new)/)
    expect(pageText()).toContain('客戶回饋整理')
    expect(pageText()).toContain('點擊數 1')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板', '客戶回饋整理'])
    await mounted.navigate('/message-board/dept')
    expect(totalCount()).toBe(4)
  })

  it('送出回覆後回覆出現在最後，回覆框清空', async () => {
    await mountMessageBoard(HR_STAFF, '/message-board/seed-company-seating')
    const before = Number(/回覆（(\d+)）/.exec(pageText())?.[1])
    await typeInto(field('回覆內容'), '我也想報名')
    await submitFormOf(field('回覆內容'))
    expect(Number(/回覆（(\d+)）/.exec(pageText())?.[1])).toBe(before + 1)
    expect(field('回覆內容').value).toBe('')
    expect([...document.querySelectorAll('li[aria-label^="回覆"]')].at(-1)?.textContent).toContain('我也想報名')
  })

  it('只有新開頁籤才計點擊數；打開後不再算未讀', async () => {
    const mounted = await mountMessageBoard(HR_STAFF, '/message-board')
    const unreadBefore = mounted.ctx().unread.total
    await click(linkNamed('辦公室座位調整意見調查'))
    const views = Number(/點擊數 (\d+)/.exec(pageText())?.[1])
    await mounted.navigate('/message-board')
    await click(linkNamed('辦公室座位調整意見調查'))
    expect(Number(/點擊數 (\d+)/.exec(pageText())?.[1])).toBe(views)
    expect(mounted.tabs()?.filter((tab) => tab.id.startsWith('post:'))).toHaveLength(1)
    // 自己發的留言本來就不算未讀，所以未讀數不變
    expect(mounted.ctx().unread.total).toBe(unreadBefore)
  })

  it('打開別人的未讀留言後未讀數少 1，卡片的「未讀」消失', async () => {
    const mounted = await mountMessageBoard(WANG, '/message-board')
    const unreadBefore = mounted.ctx().unread.total
    expect(linkNamed('辦公室座位調整意見調查').getAttribute('aria-label')).toContain('未讀')
    await click(linkNamed('辦公室座位調整意見調查'))
    await mounted.navigate('/message-board')
    expect(mounted.ctx().unread.total).toBe(unreadBefore - 1)
    expect(linkNamed('辦公室座位調整意見調查').getAttribute('aria-label')).not.toContain('未讀')
  })

  it('看不到的留言顯示找不到，不新增頁籤', async () => {
    const mounted = await mountMessageBoard(HR_STAFF, '/message-board/seed-sales-client-visits')
    expect(pageText()).toContain('找不到這則留言')
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板'])
  })

  it('主管封存部門留言後回到部門列表並顯示完成提示', async () => {
    const mounted = await mountMessageBoard(SALES_MANAGER, '/message-board/seed-sales-client-visits')
    await click(buttonNamed('封存留言'))
    await click(buttonNamed('確定封存'))
    expect(mounted.path()).toBe('/message-board/dept')
    expect(pageText()).toContain('已封存「客戶拜訪排程協調」')
    expect(totalCount()).toBe(2)
  })

  it('示範模式的提及選單：王小明在業務部輸入「@林」只有林冠宇，Enter 插入而不送出', async () => {
    await mountMessageBoard(WANG, '/message-board/seed-sales-client-visits')
    const before = /回覆（(\d+)）/.exec(pageText())?.[1]
    await typeInto(field('回覆內容'), '請 @林')
    const options = [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent)
    expect(options).toEqual(['林林冠宇業務部'])
    await pressKey(field('回覆內容'), 'Enter')
    expect(field('回覆內容').value).toBe('請 @林冠宇 ')
    expect(/回覆（(\d+)）/.exec(pageText())?.[1]).toBe(before)
  })
})

describe('一般留言板的讀取與寫入結果（假的資料層）', () => {
  it('列表讀到之前顯示載入中，沒有筆數', async () => {
    await mountMessageBoard(WANG, '/message-board', () => fakeContext({ boardList: () => ({ status: 'loading', posts: [] }) }))
    expect(pageText()).toContain('載入中…')
    expect(totalCount()).toBeNull()
    expect(pageText()).not.toContain('這個留言板還沒有留言')
  })

  it('列表讀取失敗時顯示留言載入失敗，按重新載入會重讀', async () => {
    const reloadBoard = vi.fn()
    await mountMessageBoard(WANG, '/message-board', () => fakeContext({ boardList: () => ({ status: 'error', posts: [] }), reloadBoard }))
    expect(pageText()).toContain('留言載入失敗')
    await click(buttonNamed('重新載入'))
    expect(reloadBoard).toHaveBeenCalledWith(['company'], '')
  })

  it('詳情讀到之前顯示載入中；讀取失敗顯示留言載入失敗而不是找不到', async () => {
    let status: 'loading' | 'error' = 'loading'
    const reloadPost = vi.fn()
    const mounted = await mountMessageBoard(WANG, '/message-board/42', () =>
      fakeContext({ postState: () => ({ status }), peekPost: () => undefined, reloadPost }),
    )
    expect(pageText()).toContain('載入中…')
    status = 'error'
    await mounted.rerender()
    expect(pageText()).toContain('留言載入失敗')
    expect(pageText()).not.toContain('找不到這則留言')
    await click(buttonNamed('重新載入'))
    expect(reloadPost).toHaveBeenCalledWith('42')
  })

  it('作者姓名、頭像與回覆者用資料裡的姓名', async () => {
    const post = summary('42', {
      author_id: 99,
      author_name: '歐陽小美',
      reply_count: 6,
      replier_count: 5,
      latest_repliers: [
        { id: 71, name: '甲同事' },
        { id: 72, name: '乙同事' },
        { id: 73, name: '丙同事' },
      ],
    })
    await mountMessageBoard(WANG, '/message-board', () => fakeContext({ boardList: () => ({ status: 'ready', posts: [post] }) }))
    expect(cardTitles()).toEqual(['留言 42'])
    expect(pageText()).toContain('歐陽小美')
    expect(pageText()).toContain('甲同事、乙同事等 5 人已回覆')
    expect(pageText()).toContain('回覆數 6')
    expect(pageText()).not.toContain('未知使用者')
  })

  it('回覆被拒絕時訊息顯示在回覆框下方，輸入的文字還在', async () => {
    const post = detail('42', { author_id: 10, author_name: '林冠宇' })
    await mountMessageBoard(WANG, '/message-board/42', () => fakeContext({ ...withPost(post), addReply: async () => REJECTED }))
    await typeInto(field('回覆內容'), '我也想報名')
    await submitFormOf(field('回覆內容'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(field('回覆內容').value).toBe('我也想報名')
  })

  it('結果回來前送出按鈕停用，不會重複送出', async () => {
    const pending = deferred<WriteResult>()
    const addReply = vi.fn(() => pending.promise)
    await mountMessageBoard(WANG, '/message-board/42', () => fakeContext({ ...withPost(detail('42')), addReply }))
    await typeInto(field('回覆內容'), '我也想報名')
    await submitFormOf(field('回覆內容'))
    expect(buttonNamed('送出').disabled).toBe(true)
    await submitFormOf(field('回覆內容'))
    expect(addReply).toHaveBeenCalledTimes(1)
    pending.resolve({ ok: true, value: undefined })
    await submitFormOf(field('回覆內容'))
    expect(field('回覆內容').value).toBe('')
  })

  it('發布被拒絕時留在表單：欄位錯誤顯示在欄位下，其他顯示在表單下方，內容保留', async () => {
    let result: WriteResult<never> = { ok: false, uncertain: false, message: '標題不符規定', field: 'title' }
    const mounted = await mountMessageBoard(WANG, '/message-board/new', () => fakeContext({ createPost: async () => result }))
    await typeInto(field('標題'), '我的標題')
    await typeInto(field('內文'), '我的內文')
    await click(buttonNamed('發布'))
    expect(pageText()).toContain('標題不符規定')
    result = { ok: false, uncertain: true, message: '無法連線到伺服器，無法確認是否已經完成，請先查看目前的留言，再決定要不要重試' }
    await click(buttonNamed('發布'))
    expect(pageText()).toContain('無法確認是否已經完成')
    expect(pageText()).not.toContain('標題不符規定')
    expect(mounted.path()).toBe('/message-board/new')
    expect(field('標題').value).toBe('我的標題')
    expect(field('內文').value).toBe('我的內文')
  })

  it('刪除留言被拒絕時訊息顯示在對話框內，對話框不關閉', async () => {
    const mounted = await mountMessageBoard(WANG, '/message-board/42', () =>
      fakeContext({ ...withPost(detail('42')), deletePost: async () => REJECTED }),
    )
    await click(buttonNamed('刪除留言'))
    await click(buttonNamed('確定刪除'))
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(mounted.path()).toBe('/message-board/42')
  })

  it('編輯回覆被拒絕時保留編輯框與文字', async () => {
    const post = detail('42', { replies: [reply('7', { author_id: 9, author_name: '王小明', body: '原本的回覆' })] })
    await mountMessageBoard(WANG, '/message-board/42', () => fakeContext({ ...withPost(post), updateReply: async () => REJECTED }))
    await click(buttonNamed('編輯'))
    await typeInto(field('編輯回覆'), '改過的回覆')
    await submitFormOf(field('編輯回覆'))
    expect(pageText()).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(field('編輯回覆').value).toBe('改過的回覆')
  })
})

/** 管理列表目前這一頁的卡片標題（卡片的 aria-label，不含範圍標籤） */
const manageTitles = () => [...document.querySelectorAll('article')].map((card) => card.getAttribute('aria-label') ?? '')

describe('留言板管理（示範模式）', () => {
  it('置頂、封存、刪除與還原的提示列文字不變，筆數跟著改變', async () => {
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage')
    const card = (title: string) => document.querySelector<HTMLElement>(`article[aria-label="${title}"]`)!
    const inCard = (title: string, name: string) =>
      [...card(title).querySelectorAll('button')].find((button) => button.textContent?.trim() === name)!

    await mounted.navigate('/message-board/manage')
    // 這一頁第一則還沒置頂的留言
    const first = manageTitles().find((title) => inCard(title, '置頂'))!
    await click(inCard(first, '置頂'))
    expect(pageText()).toContain(`已置頂「${first}」`)
    expect(pageText()).toContain('完成')

    await click(inCard(first, '封存'))
    expect(pageText()).toContain(`已封存「${first}」`)
    expect(totalCount()).toBe(10)

    await mounted.navigate('/message-board/manage/archived')
    expect(totalCount()).toBe(3)
    await click(inCard(first, '刪除'))
    await click(buttonNamed('確定刪除'))
    expect(pageText()).toContain(`已將「${first}」移至已刪除區`)
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    await mounted.navigate('/message-board/manage/deleted')
    expect(totalCount()).toBe(3)
    await click(inCard(first, '還原'))
    // 刪除前是封存，還原回封存區
    expect(pageText()).toContain(`已還原「${first}」至封存區`)
    expect(totalCount()).toBe(2)
  })

  it('管理詳情：已刪除的回覆顯示刪除者並可還原', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/seed-company-year-end-party')
    const firstReply = document.querySelector<HTMLElement>('li[aria-label^="回覆"]')!
    const author = firstReply.getAttribute('aria-label')!.split('｜')[1]
    await click([...firstReply.querySelectorAll('button')].find((button) => button.textContent?.trim() === '刪除')!)
    await click(buttonNamed('確定刪除'))
    expect(pageText()).toContain(`已刪除${author}的回覆`)
    expect(pageText()).toContain('此回覆已由管理員刪除')
    await click(buttonNamed('還原'))
    expect(pageText()).toContain(`已還原${author}的回覆`)
    expect(pageText()).not.toContain('此回覆已由管理員刪除')
  })

  // spectra-scenario: message-board-management / 已刪除留言的網址
  it('已刪除的留言不能打開管理詳情，也沒有頁籤', async () => {
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage/seed-company-used-monitor')
    expect(pageText()).toContain('這則留言在已刪除區')
    expect(hasButton('前往已刪除區')).toBe(true)
    expect(mounted.tabs()?.map((tab) => tab.label)).toEqual(['留言板管理'])
  })
})

describe('留言板管理的置頂與詳情（示範模式）', () => {
  const card = (title: string) => document.querySelector<HTMLElement>(`article[aria-label="${title}"]`)
  const inCard = (title: string, name: string) =>
    [...card(title)!.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)

  // spectra-scenario: message-board-management / 從列表置頂
  it('從列表置頂：卡片顯示圖釘與取消置頂，移到置頂群組，出現提示列', async () => {
    const title = '測試環境部署時段調整'
    await mountMessageBoard(ADMIN, '/message-board/manage')
    await typeInto(field('搜尋留言'), '部署')
    await submitFormOf(field('搜尋留言'))
    await click(inCard(title, '置頂')!)
    expect(pageText()).toContain(`已置頂「${title}」`)
    expect(inCard(title, '取消置頂')).toBeTruthy()
    expect(card(title)?.querySelector('[aria-label="置頂"]')).not.toBeNull()
    // 清掉搜尋後，置頂的留言排在第一頁（置頂群組在前）
    await typeInto(field('搜尋留言'), '')
    await submitFormOf(field('搜尋留言'))
    expect(card(title)).not.toBeNull()
  })

  // spectra-scenario: message-board-management / 詳情的計數和一般留言板相同
  it('詳情的計數和一般留言板相同：點擊數只加 1，未讀數不再包含這則', async () => {
    const title = '業務部 12 月業績目標討論'
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage')
    const unreadBefore = mounted.ctx().unread.total
    const post = mounted
      .ctx()
      .manageList('normal', 'all', '')
      .posts.find((item) => item.title === title)!
    expect(post.is_unread).toBe(true)
    await mounted.navigate(`/message-board/manage/${post.id}`)
    expect(pageText()).toContain(`點擊數 ${post.view_count + 1}`)
    // 重新整理（頁籤還在），再從列表打開一次
    const again = await mountMessageBoard(ADMIN, `/message-board/manage/${post.id}`)
    await again.navigate('/message-board/manage')
    await again.navigate(`/message-board/manage/${post.id}`)
    expect(pageText()).toContain(`點擊數 ${post.view_count + 1}`)
    expect(again.ctx().unread.total).toBe(unreadBefore - 1)
  })
})

describe('留言板管理的讀取與寫入結果（假的資料層）', () => {
  const normal = summary('42', { title: '尾牙報名', author_id: 99, author_name: '歐陽小美' })
  const lists = (posts = [normal]) => ({
    manageList: (status: string) => ({ status: 'ready' as const, posts: posts.filter((post) => post.status === status) }),
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('管理列表讀到之前顯示載入中；讀取失敗時可以重新載入該狀態', async () => {
    let status: 'loading' | 'error' = 'loading'
    const reloadManage = vi.fn()
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage/archived', () =>
      fakeContext({ manageList: () => ({ status, posts: [] }), reloadManage }),
    )
    expect(pageText()).toContain('載入中…')
    expect(pageText()).not.toContain('目前沒有封存的留言')
    status = 'error'
    await mounted.rerender()
    expect(pageText()).toContain('留言載入失敗')
    await click(buttonNamed('重新載入'))
    expect(reloadManage).toHaveBeenCalledWith('archived', 'all', '')
  })

  it('管理詳情讀取失敗顯示留言載入失敗，不是找不到', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage/42', () =>
      fakeContext({ postState: () => ({ status: 'error' }), peekPost: () => undefined }),
    )
    expect(pageText()).toContain('留言載入失敗')
    expect(pageText()).not.toContain('找不到這則留言')
  })

  it('管理列表可以用資料裡的作者姓名搜尋', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage', () => fakeContext(lists([normal, summary('43', { title: '座位調整' })])))
    await typeInto(field('搜尋留言'), '歐陽')
    await submitFormOf(field('搜尋留言'))
    expect(manageTitles()).toEqual(['尾牙報名'])
  })

  // spectra-scenario: message-board-api / 管理卡片的操作被拒絕
  it('管理卡片的操作被拒絕：提示列標示失敗，超過 2 秒仍在，按關閉才消失', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage', () => fakeContext({ ...lists(), setPinned: async () => REJECTED }))
    vi.useFakeTimers()
    await click(buttonNamed('置頂'))
    const toast = () => document.querySelector('[role="alert"]')
    expect(toast()?.textContent).toContain('失敗')
    expect(toast()?.textContent).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(pageText()).not.toContain('已置頂')
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(toast()).not.toBeNull()
    await click(document.querySelector<HTMLButtonElement>('button[aria-label="關閉提示"]')!)
    expect(toast()).toBeNull()
  })

  it('完成的提示列 2 秒後自動隱藏', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage', () => fakeContext(lists()))
    vi.useFakeTimers()
    await click(buttonNamed('置頂'))
    expect(pageText()).toContain('已置頂「尾牙報名」')
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(pageText()).not.toContain('已置頂「尾牙報名」')
  })

  it('刪除留言的對話框：被拒絕時訊息留在對話框內，不顯示完成提示', async () => {
    await mountMessageBoard(ADMIN, '/message-board/manage', () => fakeContext({ ...lists(), setStatus: async () => REJECTED }))
    await click(buttonNamed('刪除'))
    await click(buttonNamed('確定刪除'))
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('這則留言已被封存或刪除，無法完成這個操作')
    expect(pageText()).not.toContain('已將「尾牙報名」移至已刪除區')
  })

  // spectra-scenario: message-board-api / 還原後的提示依後端的狀態
  it('還原後的提示依資料層回報的狀態', async () => {
    const deleted = summary('42', { title: '尾牙報名', status: 'deleted' })
    await mountMessageBoard(ADMIN, '/message-board/manage/deleted', () =>
      fakeContext({ ...lists([deleted]), restorePost: async () => ({ ok: true, value: 'archived' }) }),
    )
    await click(buttonNamed('還原'))
    expect(pageText()).toContain('已還原「尾牙報名」至封存區')
  })

  it('管理詳情的按鈕被拒絕時顯示失敗提示列；封存的留言沒有置頂按鈕', async () => {
    let post = detail('42', { title: '尾牙報名' })
    const mounted = await mountMessageBoard(ADMIN, '/message-board/manage/42', () =>
      fakeContext({ ...withPost(post), setStatus: async () => REJECTED }),
    )
    await click(buttonNamed('封存'))
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('失敗')
    post = detail('42', { title: '尾牙報名', status: 'archived' })
    await mounted.rerender()
    expect(hasButton('置頂')).toBe(false)
    expect(hasButton('取消封存')).toBe(true)
  })
})
