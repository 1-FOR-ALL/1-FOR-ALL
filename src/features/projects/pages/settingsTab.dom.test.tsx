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
