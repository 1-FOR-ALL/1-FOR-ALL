// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { byText, click, dialog, pageText, type, visible } from '../../files/test/mountApp'
import { mockUsers } from '../../../mocks/users'
import { createProjectStore, parseSnapshot } from '../projectStore'
import { mountProjects, unmountProjects } from '../test/mountProjects'

afterEach(() => unmountProjects())

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const wait = (ms: number) => act(async () => new Promise<void>((resolve) => setTimeout(resolve, ms)))

describe('專案設定只儲存這次有改的欄位', () => {
  // 回歸測試（PR #33 審查意見）：A 分頁顯示「儲存中…」時，B 分頁存了別的欄位，A 存完後兩邊的修改都要在
  it('儲存中另一個分頁存了描述：名稱和描述都保留，重新載入後也一致', async () => {
    // 兩個分頁共用同一份存檔；B 寫入時 A 不會收到通知（測試環境沒有 storage 事件）
    let saved: string | null = null
    const storage = { available: () => true, read: () => saved, write: (value: string) => ((saved = value), true) }
    const first = await mountProjects('/projects', 8)
    const tabA = createProjectStore(storage)
    const tabB = createProjectStore(storage)
    await mountProjects('/projects/website-refresh/settings', 8, { keep: { ...first, projects: tabA } })

    const name = visible<HTMLInputElement>('input[placeholder="輸入專案名稱"]')[0]
    await type(name, '官網改版 2.0')
    await click(byText('儲存'))
    expect(pageText()).toContain('儲存中…')

    const before = tabB.getAll().find((project) => project.id === 'website-refresh')!
    const other = tabB.update(user(8), 'website-refresh', {
      name: before.name,
      department: before.department,
      description: 'B 分頁存的描述',
      startDate: before.startDate,
      endDate: before.endDate,
    })
    expect(other.ok).toBe(true)

    await wait(500)
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 變更已儲存')
    const stored = parseSnapshot(saved)!.find((project) => project.id === 'website-refresh')!
    expect(stored).toMatchObject({ name: '官網改版 2.0', description: 'B 分頁存的描述' })
    // 重新載入（新的分頁）讀到的也一樣
    const reloaded = createProjectStore(storage)
      .getAll()
      .find((project) => project.id === 'website-refresh')!
    expect(reloaded).toMatchObject({ name: '官網改版 2.0', description: 'B 分頁存的描述' })
    // A 的畫面也顯示 B 存的描述
    expect(visible<HTMLTextAreaElement>('textarea')[0].value).toBe('B 分頁存的描述')
  })
})

const nameInput = () => visible<HTMLInputElement>('input[placeholder="輸入專案名稱"]')[0]
const descriptionInput = () => visible<HTMLTextAreaElement>('textarea')[0]

describe('專案設定的草稿只屬於目前這個專案、只含真的改過的欄位', () => {
  // 回歸測試（PR #33 審查意見）：兩個專案的設定頁共用同一個路由，草稿不能跟著換到另一個專案
  it('從 A 的設定頁返回 B 的設定頁並確定放棄：B 顯示原本的值，再按儲存兩個專案都不變', async () => {
    const app = await mountProjects('/projects/sales-materials/settings', 8)
    await act(async () => {
      await app.router.navigate('/projects/website-refresh/settings')
    })
    expect(nameInput().value).toBe('官網改版')
    await type(nameInput(), '官網改版（草稿）')

    // 用瀏覽器的上一頁直接回到另一個專案的設定頁
    await act(async () => {
      await app.router.navigate(-1)
    })
    expect(dialog()?.getAttribute('aria-label')).toBe('確定放棄？')
    await click(byText('確定放棄'))
    expect(app.router.state.location.pathname).toBe('/projects/sales-materials/settings')
    expect(nameInput().value).toBe('銷售資料整理')

    await click(byText('儲存'))
    await wait(500)
    const names = Object.fromEntries(app.projects.getAll().map((project) => [project.id, project.name]))
    expect(names['sales-materials']).toBe('銷售資料整理')
    expect(names['website-refresh']).toBe('官網改版')
  })

  // 回歸測試（PR #33 審查意見）：欄位改回原值後不算改過，之後要跟著其他分頁存的新值，儲存時也不能蓋回去
  it('名稱改回原值後另一個分頁存了新名稱：表單顯示新名稱，只改描述儲存後兩者都保留', async () => {
    let saved: string | null = null
    const storage = { available: () => true, read: () => saved, write: (value: string) => ((saved = value), true) }
    const first = await mountProjects('/projects', 8)
    const tabA = createProjectStore(storage)
    const tabB = createProjectStore(storage)
    await mountProjects('/projects/website-refresh/settings', 8, { keep: { ...first, projects: tabA } })

    await type(nameInput(), '官網改版（改到一半）')
    await type(nameInput(), '官網改版')

    expect(tabB.update(user(8), 'website-refresh', { name: 'B 分頁存的名稱' }).ok).toBe(true)
    // A 收到其他分頁的變更（瀏覽器的 storage 事件）
    await act(async () => tabA.reload())
    expect(nameInput().value).toBe('B 分頁存的名稱')

    await type(descriptionInput(), 'A 分頁存的描述')
    await click(byText('儲存'))
    await wait(500)
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 變更已儲存')
    const reloaded = createProjectStore(storage)
      .getAll()
      .find((project) => project.id === 'website-refresh')!
    expect(reloaded).toMatchObject({ name: 'B 分頁存的名稱', description: 'A 分頁存的描述' })
  })

  // 回歸測試（PR #33 審查意見）：其他分頁存了和草稿一樣的值，這個欄位就不再是草稿，之後要跟著其他分頁的新值
  it('另一個分頁存了和草稿相同的名稱、又改成別的：表單跟著顯示新名稱，只改描述儲存後不會蓋回去', async () => {
    let saved: string | null = null
    const storage = { available: () => true, read: () => saved, write: (value: string) => ((saved = value), true) }
    const first = await mountProjects('/projects', 8)
    const tabA = createProjectStore(storage)
    const tabB = createProjectStore(storage)
    await mountProjects('/projects/website-refresh/settings', 8, { keep: { ...first, projects: tabA } })
    const cancel = () => byText('取消') as HTMLButtonElement
    /** B 存入新名稱，A 收到跨分頁更新 */
    const otherTabSaves = async (name: string) => {
      expect(tabB.update(user(8), 'website-refresh', { name }).ok).toBe(true)
      await act(async () => tabA.reload())
    }

    await type(nameInput(), '新版')
    expect(cancel().disabled).toBe(false)

    await otherTabSaves('新版')
    expect(nameInput().value).toBe('新版')
    expect(cancel().disabled).toBe(true)

    await otherTabSaves('正式版')
    expect(nameInput().value).toBe('正式版')
    expect(cancel().disabled).toBe(true)

    await type(descriptionInput(), 'A 最後存的描述')
    await click(byText('儲存'))
    await wait(500)
    expect(dialog()?.getAttribute('aria-label')).toBe('✓ 變更已儲存')
    const reloaded = createProjectStore(storage)
      .getAll()
      .find((project) => project.id === 'website-refresh')!
    expect(reloaded).toMatchObject({ name: '正式版', description: 'A 最後存的描述' })
  })
})
