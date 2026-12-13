// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { createProjectStore, setProjectStore, type ProjectStore } from '../../projects/projectStore'
import { storageLocations } from '../domain/locations'
import { fileProjects } from '../domain/projects'
import { PROJECT_ARCHIVED, createDocument, createFolder, saveDocumentEdit } from '../store/actions'
import { byText, click, dialog, mountFiles, pageText, settle, type, visible, type Mounted } from '../test/mountApp'

/*
 * 檔案管理的專案清單來自專案管理：只列使用者看得到的未封存專案；
 * 專案新增、改名、封存、復原、永久刪除後，開著的檔案管理不用重新整理就更新。
 */

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const values = { name: '春季展會', department: 'sales' as const, description: '', startDate: '2026-12-01', endDate: '2027-06-30' }

let app: Mounted
let projects: ProjectStore

beforeEach(() => {
  // 每個測試一份全新的示範專案（存在記憶體，不碰 localStorage）
  let saved: string | null = null
  projects = createProjectStore({ available: () => true, read: () => saved, write: (value) => ((saved = value), true) })
  setProjectStore(projects)
})
afterEach(() => {
  app?.unmount()
  setProjectStore(undefined)
})

/** 檔案表格的資料列（不含表頭） */
const fileRows = () => visible('[role="table"] [role="row"]').filter((row) => row.querySelector('[role="cell"]'))
const cards = () => visible<HTMLAnchorElement>('a[href^="/projects/"]').map((link) => link.textContent ?? '')
const cardOf = (name: string) => cards().find((text) => text.startsWith(name))
const change = (run: () => { ok: boolean } | Promise<{ ok: boolean }>) =>
  act(async () => {
    expect((await run()).ok).toBe(true)
  })

describe('Projects come from project management', () => {
  // spectra-scenario: project-files / 成員只看到自己的專案
  it('a member only sees the projects they belong to', async () => {
    app = await mountFiles('/files?area=project', 3)
    expect(cards().map((text) => text.replace(/\d+ 個檔案.*/, ''))).toEqual(['新人到職流程', '辦公室搬遷', '員工旅遊規劃'])
    expect(pageText()).toContain('共 3 個專案')
    expect(pageText()).not.toContain('Q4 行銷活動')
  })

  // spectra-scenario: project-files / 直接打開看不到的專案
  it('opening a project the user cannot see shows not found without any file', async () => {
    app = await mountFiles('/files?area=project&project=q4-campaign', 3)
    expect(pageText()).toContain('找不到此專案')
    expect(pageText()).not.toContain('Q4 行銷活動')
    expect(fileRows()).toHaveLength(0)
  })

  // spectra-scenario: project-files / 派發頁直接打開看不到的專案
  it('the dispatch page does not list the files of a project the user cannot see', async () => {
    app = await mountFiles('/files/dispatch?area=project&project=q4-campaign', 3)
    expect(pageText()).toContain('找不到此專案')
    expect(fileRows()).toHaveLength(0)
  })

  // spectra-scenario: project-files / 存放位置不含看不到的專案
  it('storage locations only offer the projects the user can see', async () => {
    app = await mountFiles('/files/upload', 3)
    const labels = storageLocations(user(3), app.store.getSnapshot(), fileProjects(user(3)), null).map((location) => location.label)
    expect(labels).toEqual(['個人檔案區', '專案檔案區／新人到職流程', '專案檔案區／辦公室搬遷', '專案檔案區／員工旅遊規劃', '人資部檔案區'])
  })

  // spectra-scenario: project-files / 新增的專案出現在檔案管理
  it('a project created in project management appears with 0 files', async () => {
    app = await mountFiles('/files?area=project', 8)
    expect(cardOf('春季展會')).toBeUndefined()
    await change(() => projects.create(user(8), values, []))
    expect(cardOf('春季展會')).toContain('0 個檔案')
  })

  // spectra-scenario: project-files / 改名後顯示新名稱
  it('a rename shows without reloading and keeps the files', async () => {
    app = await mountFiles('/files?area=project', 11)
    expect(cardOf('Q4 行銷活動')).toContain('24 個檔案')
    const q4 = projects.getActive().find((project) => project.id === 'q4-campaign')!
    await change(() => projects.update(user(11), 'q4-campaign', { ...q4, name: 'Q4 行銷活動（延長）' }))
    expect(cardOf('Q4 行銷活動（延長）')).toContain('24 個檔案')
  })
})

describe('Archived and deleted projects keep their files but are hidden', () => {
  // spectra-scenario: project-files / 封存後檔案不再顯示
  it('an archived project disappears from the cards and from its URL', async () => {
    app = await mountFiles('/files?area=project', 10)
    expect(cardOf('Q4 行銷活動')).toContain('24 個檔案')
    await change(() => projects.archive(user(11), 'q4-campaign'))
    expect(cardOf('Q4 行銷活動')).toBeUndefined()
    app = await mountFiles('/files?area=project&project=q4-campaign', 10)
    expect(pageText()).toContain('找不到此專案')
    expect(fileRows()).toHaveLength(0)
    // 檔案資料還在
    expect(app.store.getSnapshot().filter((item) => item.area.type === 'project' && item.area.projectId === 'q4-campaign')).toHaveLength(24)
  })

  // spectra-scenario: project-files / 復原後檔案回來
  it('a restored project comes back with the same files', async () => {
    app = await mountFiles('/files?area=project', 10)
    await change(() => projects.archive(user(11), 'q4-campaign'))
    await change(() => projects.restore(user(1), 'q4-campaign'))
    expect(cardOf('Q4 行銷活動')).toContain('24 個檔案')
  })

  // spectra-scenario: project-files / 永久刪除後其他檔案區照常
  it('after a permanent delete the personal area still works', async () => {
    expect(projects.archive(user(11), 'q4-campaign').ok).toBe(true)
    expect(projects.remove(user(1), 'q4-campaign').ok).toBe(true)
    // 個人檔案區：王小明（9）有示範檔案；林冠宇（10）沒有示範檔案，改確認可以寫入
    app = await mountFiles('/files', 9)
    expect(fileRows().length).toBeGreaterThan(0)
    app = await mountFiles('/files', 10)
    await change(() => createFolder({ type: 'personal', ownerId: 10 }, null, '刪除專案後建立', 10))
    expect(pageText()).toContain('刪除專案後建立')
    expect(visible<HTMLButtonElement>('button').find((button) => button.textContent === '上傳檔案')?.disabled).toBe(false)
    app = await mountFiles('/files?area=project', 10)
    expect(cardOf('Q4 行銷活動')).toBeUndefined()
  })
})

describe('An archived project cannot be written to from a page that was already open', () => {
  // 回歸測試（PR #33 審查意見）：文件編輯頁開著時專案被封存，儲存要被擋下；復原後可以儲存
  it('saving a document after its project was archived keeps the name, body and version', async () => {
    app = await mountFiles('/files', 9)
    let id = ''
    await change(async () => {
      const created = await createDocument(
        { type: 'project', projectId: 'website-refresh' },
        null,
        { template: 'blank', title: '封存前的文件', date: '2026-12-13', body: '原內文' },
        9,
      )
      if (created.ok) id = created.value.id
      return created
    })
    await act(async () => {
      await app.router.navigate(`/files/documents/${id}/edit`)
    })
    await settle()
    const body = () => visible<HTMLTextAreaElement>('textarea')[0]
    const stored = () => app.store.getSnapshot().find((item) => item.id === id)!
    expect(pageText()).not.toContain('專案已封存')

    // 另一個分頁的管理員封存了專案
    await change(() => projects.archive(user(1), 'website-refresh'))
    expect(pageText()).toContain('專案已封存')
    await type(body(), '封存後才改的內文')
    await click(byText('儲存'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('專案已封存')
    expect(stored()).toMatchObject({ name: '封存前的文件', version: 'v1.0', doc: { title: '封存前的文件', body: '原內文' } })
    // 不經過頁面直接呼叫儲存也一樣被擋下
    const direct = await saveDocumentEdit(id, { ...stored().doc!, body: '直接呼叫' }, stored().version)
    expect(direct).toEqual({ ok: false, error: PROJECT_ARCHIVED })
    expect(stored().doc?.body).toBe('原內文')
    await click(byText('繼續檢視'))

    // 復原後可以再次儲存，剛才填的內容還在
    await change(() => projects.restore(user(1), 'website-refresh'))
    expect(pageText()).not.toContain('專案已封存')
    expect(body().value).toBe('封存後才改的內文')
    await click(byText('儲存'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('文件已儲存')
    expect(stored()).toMatchObject({ version: 'v1.1', doc: { body: '封存後才改的內文' } })
  })
})
