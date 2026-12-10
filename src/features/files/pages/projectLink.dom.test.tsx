// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { byText, click, mountFiles, pageText, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

describe('Project cards', () => {
  it('Card goes to the project management waiting page', async () => {
    app = await mountFiles('/files?area=project', 9)
    await click(visible<HTMLElement>('a').find((link) => link.textContent?.startsWith('Q4 行銷活動'))!)
    expect(app.router.state.location.pathname).toBe('/files/projects/q4-campaign')
    expect(pageText()).toContain('此專案將連接專案管理，待專案管理完成後進行連接。')
    await click(byText('回到專案清單'))
    expect(app.router.state.location.pathname).toBe('/files')
    expect(app.router.state.location.search).toBe('?area=project')
  })

  it('an unknown project shows not found', async () => {
    app = await mountFiles('/files/projects/nope', 9)
    expect(pageText()).toContain('找不到此專案')
  })

  it('the project file table stays reachable by URL', async () => {
    app = await mountFiles('/files?area=project&project=q4-campaign', 9)
    expect(pageText()).toContain('共 24 筆')
  })
})
