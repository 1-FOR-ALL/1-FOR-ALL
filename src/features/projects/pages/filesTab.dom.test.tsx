// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { byLabel, byText, click, dialog, pageText, press, settle, type, visible } from '../../files/test/mountApp'
import { createDocument, createFolder, deleteItem } from '../../files/store/actions'
import { mockUsers } from '../../../mocks/users'
import { mountProjects, unmountProjects, type MountedProjects } from '../test/mountProjects'

let app: MountedProjects
afterEach(() => unmountProjects())

const MB = 1024 * 1024
const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const fileRows = () => visible('[role="table"] [role="row"]').filter((row) => row.querySelector('[role="cell"]'))
const location = () => app.router.state.location
const projectItems = (projectId: string) =>
  app.files.getSnapshot().filter((item) => item.area.type === 'project' && item.area.projectId === projectId)
const button = (text: string) => byText(text) as HTMLButtonElement
const openMenu = (fileName: string) => click(byLabel(`${fileName} 的操作`))
const menuState = (label: string) => {
  const entry = button(label)
  return entry.disabled ? `停用：${entry.title}` : '可以'
}

function fakeFile(name: string, size: number, content = 'x'): File {
  const file = new File([content], name)
  if (size !== file.size) Object.defineProperty(file, 'size', { value: size })
  return file
}

async function choose(files: File[]) {
  const input = byLabel<HTMLInputElement>('選擇檔案')
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function pickCategory(category: string) {
  await click(byText('請選擇'))
  await click(visible('[role="option"]').find((option) => option.textContent?.trim() === category)!)
}

/** 在官網改版的檔案分頁實際上傳一個檔案 */
async function uploadFile(name: string, content = 'hello') {
  await click(button('上傳檔案'))
  await choose([fakeFile(name, content.length, content)])
  await click(button('下一步'))
  await pickCategory('規格')
  await click(button('上傳'))
  await settle(10)
}

const titleInput = () => dialog()!.querySelector<HTMLInputElement>('input:not([type="date"])')!
const bodyInput = () => dialog()!.querySelector<HTMLTextAreaElement>('textarea')!

describe('專案頁的檔案分頁列出這個專案的檔案', () => {
  // spectra-scenario: project-files / 有檔案的專案
  // spectra-scenario: project-management / 檔案頁籤不再是提示
  it('有檔案的專案：10 筆、共 24 筆、3 頁，每列有選單', async () => {
    app = await mountProjects('/projects/q4-campaign/files', 11)
    expect(pageText()).toContain('這裡顯示專案檔案區最上層的檔案；搜尋、資料夾、派發請到檔案管理。')
    expect(fileRows()).toHaveLength(10)
    expect(pageText()).toContain('共 24 筆')
    expect(visible('nav button, [aria-label="分頁"] button').map((item) => item.textContent)).toEqual(
      expect.arrayContaining(['1', '2', '3']),
    )
    expect(visible('[aria-label$=" 的操作"]')).toHaveLength(10)
    expect(pageText()).not.toContain('待連接')
  })

  // spectra-scenario: project-files / 沒有檔案的專案
  it('沒有檔案的專案：空狀態和三個按鈕', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    expect(pageText()).toContain('這個專案還沒有檔案')
    for (const label of ['在檔案管理開啟', '＋ 新增文件', '上傳檔案']) expect(button(label).disabled).toBe(false)
  })

  // spectra-scenario: project-files / 檔案管理的變動反映在檔案分頁
  it('檔案管理刪除檔案後，檔案分頁少一筆', async () => {
    app = await mountProjects('/projects/q4-campaign/files', 11)
    // 專案檔案區只有上傳者本人可以刪除：用那筆檔案的上傳者刪
    const target = projectItems('q4-campaign').find((item) => item.parentId === null)!
    await act(async () => {
      expect((await deleteItem(target.id, user(target.uploaderId))).ok).toBe(true)
    })
    expect(pageText()).not.toContain(`${target.name}${target.ext}`)
    expect(pageText()).toContain('共 23 筆')
  })
})

describe('檔案分頁提供到檔案管理的入口', () => {
  // spectra-scenario: project-files / 在檔案管理開啟
  it('在檔案管理開啟：到檔案管理的這個專案，有搜尋框', async () => {
    app = await mountProjects('/projects/q4-campaign/files', 11)
    await click(button('在檔案管理開啟'))
    expect(location().pathname + location().search).toBe('/files?area=project&project=q4-campaign')
    expect(pageText()).toContain('共 24 筆')
    expect(byLabel('搜尋檔名或關鍵字')).toBeTruthy()
  })

  // spectra-scenario: project-files / 點資料夾
  it('點資料夾：到檔案管理的那個資料夾', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    let folderId = ''
    await act(async () => {
      const created = await createFolder({ type: 'project', projectId: 'website-refresh' }, null, '設計稿', 8)
      if (!created.ok) throw new Error(created.error)
      folderId = created.value.id
    })
    await click(byText('設計稿'))
    expect(location().pathname + location().search).toBe(`/files?area=project&project=website-refresh&folder=${folderId}`)
  })
})

describe('在檔案分頁上傳檔案', () => {
  // spectra-scenario: project-files / 上傳一個檔案
  // spectra-scenario: project-files / 檔案管理看得到同一筆
  it('上傳一個檔案：對話框關閉、網址不變、表格和檔案管理都有', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('上傳檔案'))
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳檔案')
    expect(pageText()).toContain('不限檔案格式，單檔大小上限 50MB，一次最多 10 個檔案')
    await choose([fakeFile('規格書.pdf', 5, 'hello')])
    await click(button('下一步'))
    expect(dialog()?.getAttribute('aria-label')).toBe('填寫文件資訊')
    await pickCategory('規格')
    await click(button('上傳'))
    await settle(10)
    expect(dialog()).toBeNull()
    expect(location().pathname).toBe('/projects/website-refresh/files')
    expect(pageText()).toContain('1 個檔案已上傳。')
    expect(pageText()).toContain('規格書.pdf')
    expect(pageText()).toContain('共 1 筆')
    const [stored] = projectItems('website-refresh')
    expect(stored).toMatchObject({ name: '規格書', ext: '.pdf', category: '規格', parentId: null, uploaderId: 8 })
    expect(await app.blobs.data.get(stored.blobKey!)?.text()).toBe('hello')

    app = await mountProjects('/files?area=project&project=website-refresh', 8, { keep: app })
    expect(pageText()).toContain('規格書.pdf')
    expect(pageText()).toContain('共 1 筆')
  })

  // spectra-scenario: project-files / 存放位置不能改
  it('存放位置只有這個專案一個選項', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('上傳檔案'))
    await choose([fakeFile('規格書.pdf', 5)])
    await click(button('下一步'))
    await click(byText('專案檔案區／官網改版'))
    const options = visible('[role="option"]')
    expect(options).toHaveLength(1)
    expect(options[0].textContent).toContain('專案檔案區／官網改版')
  })

  // spectra-scenario: project-files / 同名檔案
  it('同名檔案：不寫入，卡片顯示檔名已存在', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await uploadFile('規格書.pdf')
    expect(projectItems('website-refresh')).toHaveLength(1)
    await click(button('上傳檔案'))
    await choose([fakeFile('規格書.pdf', 5)])
    await click(button('下一步'))
    await pickCategory('規格')
    await click(button('上傳'))
    await settle(10)
    expect(dialog()?.getAttribute('aria-label')).toBe('填寫文件資訊')
    expect(dialog()!.textContent).toContain('檔名已存在，請改用其他名稱')
    expect(projectItems('website-refresh')).toHaveLength(1)
  })

  // spectra-scenario: project-files / 放棄上傳
  it('放棄上傳：先確認，確定放棄後沒有新增檔案', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('上傳檔案'))
    await choose([fakeFile('規格書.pdf', 5)])
    await click(button('取消'))
    expect(dialog()?.getAttribute('aria-label')).toBe('確定放棄？')
    await click(button('返回上傳'))
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳檔案')
    expect(pageText()).toContain('已選 1 個檔案')
    await press(document.body, 'Escape')
    expect(dialog()?.getAttribute('aria-label')).toBe('確定放棄？')
    await click(button('確定放棄'))
    expect(dialog()).toBeNull()
    expect(projectItems('website-refresh')).toHaveLength(0)
  })

  it('沒有選檔案時取消直接關閉', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('上傳檔案'))
    await click(button('取消'))
    expect(dialog()).toBeNull()
  })

  // spectra-scenario: project-files / 在檔案分頁上傳檔案 / 選擇檔案的限制（和檔案管理的上傳頁相同）
  it('選擇檔案的限制和檔案管理的上傳頁相同', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('上傳檔案'))
    // 0 個
    expect(button('下一步').disabled).toBe(true)
    // 1 個 60MB：不加入清單，顯示超過大小上限
    await choose([fakeFile('big.mov', 60 * MB)])
    expect(pageText()).toContain('檔案過大，無法上傳：單檔上限 50MB，此檔案為 60MB。')
    expect(pageText()).not.toContain('已選 1 個檔案')
    expect(button('下一步').disabled).toBe(true)
    // 1 個 10MB
    await choose([fakeFile('ok.zip', 10 * MB)])
    expect(pageText()).toContain('已選 1 個檔案')
    expect(button('下一步').disabled).toBe(false)
    // 10 個
    await choose(Array.from({ length: 9 }, (_, index) => fakeFile(`檔案${index + 1}.pdf`, MB)))
    expect(pageText()).toContain('已選 10 個檔案')
    expect(button('下一步').disabled).toBe(false)
    // 11 個
    await choose([fakeFile('第十一個.pdf', MB)])
    expect(pageText()).toContain('已選 11 個檔案')
    expect(pageText()).toContain('已選擇 11 個檔案，超過一次最多 10 個的上限。請移除 1 個檔案後再繼續。')
    expect(button('下一步').disabled).toBe(true)
  })
})

describe('在檔案分頁新增文件', () => {
  // spectra-scenario: project-files / 新增一份文件
  it('新增一份文件：對話框關閉、網址不變、表格有 .docx v1.0', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('＋ 新增文件'))
    expect(dialog()?.getAttribute('aria-label')).toBe('新增文件')
    expect(dialog()!.textContent).toContain('存放位置：專案檔案區／官網改版')
    await click(visible('[role="radio"]')[1])
    await click(button('下一步'))
    expect(dialog()!.textContent).toContain('存放位置：專案檔案區／官網改版')
    await type(titleInput(), '12 月週會')
    await click(button('儲存'))
    expect(dialog()).toBeNull()
    expect(location().pathname).toBe('/projects/website-refresh/files')
    expect(pageText()).toContain('「12 月週會」已儲存。')
    expect(pageText()).toContain('12 月週會.docx')
    const [stored] = projectItems('website-refresh')
    expect(stored).toMatchObject({ kind: 'doc', name: '12 月週會', ext: '.docx', version: 'v1.0', parentId: null, uploaderId: 8 })

    app = await mountProjects('/files?area=project&project=website-refresh', 8, { keep: app })
    expect(pageText()).toContain('12 月週會.docx')
  })

  // spectra-scenario: project-files / 主題名稱空白
  it('主題名稱空白：顯示請輸入主題名稱，沒有建立', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('＋ 新增文件'))
    await click(button('下一步'))
    await click(button('儲存'))
    expect(dialog()!.textContent).toContain('請輸入主題名稱')
    expect(projectItems('website-refresh')).toHaveLength(0)
  })

  // spectra-scenario: project-files / 同名文件
  it('同名文件：主題名稱顯示檔名已存在，內文保留', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('＋ 新增文件'))
    await click(button('下一步'))
    await type(titleInput(), '12 月週會')
    await click(button('儲存'))
    await click(button('＋ 新增文件'))
    await click(button('下一步'))
    await type(titleInput(), '12 月週會')
    await type(bodyInput(), '第二份的內文')
    await click(button('儲存'))
    expect(dialog()!.textContent).toContain('檔名已存在，請改用其他名稱')
    expect(bodyInput().value).toBe('第二份的內文')
    expect(projectItems('website-refresh')).toHaveLength(1)
  })

  it('有填寫內容時取消要先確認', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('＋ 新增文件'))
    await click(button('下一步'))
    await type(titleInput(), '寫到一半')
    await click(button('取消'))
    expect(dialog()?.getAttribute('aria-label')).toBe('確定放棄？')
    await click(button('返回編輯'))
    expect(titleInput().value).toBe('寫到一半')
    await click(button('取消'))
    await click(button('確定放棄'))
    expect(dialog()).toBeNull()
    expect(projectItems('website-refresh')).toHaveLength(0)
  })
})

describe('在檔案分頁對單一檔案操作', () => {
  // spectra-scenario: project-files / 重新命名自己上傳的檔案
  it('重新命名自己上傳的檔案：網址不變，檔案管理也是新檔名', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await uploadFile('規格書.pdf')
    await openMenu('規格書.pdf')
    await click(byText('重新命名'))
    await type(dialog()!.querySelector('input')!, '規格書 v2')
    await click(byText('確定'))
    expect(dialog()).toBeNull()
    expect(location().pathname).toBe('/projects/website-refresh/files')
    expect(pageText()).toContain('已將檔名改為「規格書 v2.pdf」。')
    expect(projectItems('website-refresh')[0].name).toBe('規格書 v2')
    app = await mountProjects('/files?area=project&project=website-refresh', 8, { keep: app })
    expect(pageText()).toContain('規格書 v2.pdf')
  })

  // spectra-scenario: project-files / 刪除自己上傳的檔案
  it('刪除自己上傳的檔案：表格少一筆並顯示完成訊息', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await uploadFile('規格書.pdf')
    await uploadFile('第二份.pdf')
    expect(pageText()).toContain('共 2 筆')
    await openMenu('規格書.pdf')
    await click(byText('刪除檔案'))
    await click(byText('刪除'))
    expect(pageText()).toContain('已刪除「規格書.pdf」。')
    expect(pageText()).toContain('共 1 筆')
    expect(projectItems('website-refresh').map((item) => item.name)).toEqual(['第二份'])
  })

  // spectra-scenario: project-files / 不能變更別人上傳的檔案
  // spectra-scenario: project-files / 在檔案分頁對單一檔案操作 / 「官網改版」專案裡陳志豪上傳的 PDF，各使用者的選單
  it('陳志豪上傳的 PDF：各使用者的選單', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await uploadFile('規格書.pdf')
    const denied = '停用：只有上傳者本人可以變更此檔案'
    const rows: [number, string, string][] = [
      [8, '可以', '可以'],
      [9, denied, denied],
      [1, denied, denied],
    ]
    for (const [userId, rename, remove] of rows) {
      app = await mountProjects('/projects/website-refresh/files', userId, { keep: app })
      await openMenu('規格書.pdf')
      const labels = [...document.querySelectorAll('[role="menu"] > li > [role="menuitem"]')].map((item) => item.textContent)
      expect(labels).toEqual(['預覽', '下載', '重新命名', '複製', '列印', '刪除檔案'])
      expect([menuState('預覽'), menuState('下載'), menuState('複製'), menuState('列印')]).toEqual(['可以', '可以', '可以', '可以'])
      expect(menuState('重新命名')).toBe(rename)
      expect(menuState('刪除檔案')).toBe(remove)
    }
  })

  // spectra-scenario: project-files / 複製檔案
  it('複製檔案：多一筆副本，上傳者是複製的人', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await uploadFile('規格書.pdf')
    app = await mountProjects('/projects/website-refresh/files', 9, { keep: app })
    await openMenu('規格書.pdf')
    await click(byText('複製'))
    expect(pageText()).toContain('已建立副本「規格書 (副本).pdf」。')
    expect(pageText()).toContain('共 2 筆')
    expect(projectItems('website-refresh').find((item) => item.name === '規格書 (副本)')?.uploaderId).toBe(9)
  })

  // spectra-scenario: project-files / 下載實際上傳的檔案
  it('下載實際上傳的檔案：出現下載完成，網址不變', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await uploadFile('規格書.pdf')
    app = await mountProjects('/projects/website-refresh/files', 9, { keep: app })
    const saved: string[] = []
    const original = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) saved.push(this.download)
    }
    URL.createObjectURL ??= () => 'blob:test'
    URL.revokeObjectURL ??= () => {}
    try {
      await openMenu('規格書.pdf')
      await click(byText('下載'))
      await settle(10)
    } finally {
      HTMLAnchorElement.prototype.click = original
    }
    expect(saved).toEqual(['規格書.pdf'])
    expect(dialog()?.getAttribute('aria-label')).toBe('下載完成')
    expect(location().pathname).toBe('/projects/website-refresh/files')
  })

  // spectra-scenario: project-files / 示範檔案不能下載
  it('示範檔案不能下載', async () => {
    app = await mountProjects('/projects/q4-campaign/files', 11)
    await click(visible('[aria-label$=" 的操作"]')[0])
    expect(menuState('下載')).toBe('停用：示範資料，無實際檔案')
  })

  // spectra-scenario: project-files / 編輯文件到檔案管理
  it('編輯文件：打開檔案管理的編輯頁', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await click(button('＋ 新增文件'))
    await click(button('下一步'))
    await type(titleInput(), '12 月週會')
    await click(button('儲存'))
    const [stored] = projectItems('website-refresh')
    await openMenu('12 月週會.docx')
    expect([...document.querySelectorAll('[role="menu"] > li > [role="menuitem"]')][0].textContent).toBe('編輯')
    await click(byText('編輯'))
    expect(location().pathname).toBe(`/files/documents/${stored.id}/edit`)
  })
})

describe('專案封存後檔案只能檢視', () => {
  const locked = '停用：專案已封存，檔案只能檢視'

  // spectra-scenario: project-files / 封存的專案在檔案分頁只能檢視
  it('管理員打開封存的專案：沒有上傳、新增文件和檔案管理入口，選單只剩檢視', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    await uploadFile('規格書.pdf')
    await click(button('＋ 新增文件'))
    await click(button('下一步'))
    await type(titleInput(), '封存前的會議記錄')
    await click(button('儲存'))
    await act(async () => {
      app.projects.archive(user(1), 'website-refresh')
    })

    app = await mountProjects('/projects/website-refresh/files', 1, { keep: app })
    expect(pageText()).toContain('專案已封存，檔案只能檢視；復原專案後才能異動。')
    for (const label of ['上傳檔案', '＋ 新增文件', '在檔案管理開啟']) {
      expect(visible('button').some((item) => item.textContent === label)).toBe(false)
    }
    expect(fileRows()).toHaveLength(2)

    await openMenu('規格書.pdf')
    expect([menuState('預覽'), menuState('下載'), menuState('列印')]).toEqual(['可以', '可以', '可以'])
    expect([menuState('重新命名'), menuState('複製'), menuState('刪除檔案')]).toEqual([locked, locked, locked])
    await press(document.activeElement ?? document.body, 'Escape')
    await openMenu('封存前的會議記錄.docx')
    expect(menuState('編輯')).toBe(locked)

    // 復原後回到原本的樣子
    await act(async () => {
      app.projects.restore(user(1), 'website-refresh')
    })
    app = await mountProjects('/projects/website-refresh/files', 8, { keep: app })
    expect(visible('button').some((item) => item.textContent === '上傳檔案')).toBe(true)
    await openMenu('規格書.pdf')
    expect([menuState('重新命名'), menuState('複製'), menuState('刪除檔案')]).toEqual(['可以', '可以', '可以'])
  })

  // 回歸測試（PR #33 審查意見）：封存專案的資料夾要能在檔案分頁裡唯讀瀏覽，不跳到看不到封存專案的檔案管理
  it('管理員在封存專案的檔案分頁進入資料夾：列出裡面的檔案、可以預覽、可以回上層，寫入仍被擋', async () => {
    app = await mountProjects('/projects/website-refresh/files', 8)
    const area = { type: 'project' as const, projectId: 'website-refresh' }
    await act(async () => {
      const folder = await createFolder(area, null, '設計稿', 8)
      if (!folder.ok) throw new Error(folder.error)
      const inner = await createFolder(area, folder.value.id, '第二版', 8)
      const doc = await createDocument(area, folder.value.id, { template: 'blank', title: '首頁文案', date: '2026-12-13', body: '內文' }, 8)
      if (!inner.ok || !doc.ok) throw new Error('建立測試資料失敗')
      app.projects.archive(user(1), 'website-refresh')
    })

    app = await mountProjects('/projects/website-refresh/files', 1, { keep: app })
    const names = () => fileRows().map((row) => row.querySelector('[role="cell"]')?.textContent?.trim())
    expect(names()).toEqual(['設計稿'])

    await click(button('設計稿'))
    expect(location().pathname).toBe('/projects/website-refresh/files')
    expect(pageText()).not.toContain('找不到此專案')
    expect(names()).toEqual(['第二版', '首頁文案.docx'])
    expect(pageText()).toContain('共 2 筆')

    // 裡面的檔案只能檢視
    await openMenu('首頁文案.docx')
    expect([menuState('預覽'), menuState('列印')]).toEqual(['可以', '可以'])
    expect([menuState('編輯'), menuState('重新命名'), menuState('複製'), menuState('刪除檔案')]).toEqual([locked, locked, locked, locked])
    await click(button('預覽'))
    expect(dialog()?.textContent).toContain('首頁文案')
    await press(document.activeElement ?? document.body, 'Escape')

    // 再往下一層，用麵包屑回到上層和最上層
    await click(button('第二版'))
    expect(pageText()).toContain('這個資料夾沒有檔案')
    await click(button('設計稿'))
    expect(names()).toEqual(['第二版', '首頁文案.docx'])
    await click(button('專案檔案'))
    expect(names()).toEqual(['設計稿'])
  })

  // spectra-scenario: project-management / 封存專案
  it('管理員在設定分頁封存：回到專案工作台，不停在成員分頁', async () => {
    app = await mountProjects('/projects/website-refresh/settings', 1)
    await click(button('封存專案'))
    await click(button('封存'))
    await settle(10)
    expect(location().pathname).toBe('/projects')
    expect(visible('[role="tab"]').some((tab) => tab.textContent?.includes('官網改版'))).toBe(false)
  })
})
