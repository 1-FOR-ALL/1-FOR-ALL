// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { byText, click, mountFiles, pageText, settle, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

const card = (name: string) => visible<HTMLAnchorElement>('a').find((link) => link.textContent?.startsWith(name))

describe('Project cards', () => {
  // spectra-scenario: project-files / 點專案卡
  it('Card links to the files tab of the project page', async () => {
    // 楊淑芬（11）是「Q4 行銷活動」的擁有者
    app = await mountFiles('/files?area=project', 11)
    expect(card('Q4 行銷活動')!.getAttribute('href')).toBe('/projects/q4-campaign/files')
    expect(pageText()).not.toContain('待專案管理完成後進行連接')
    await click(card('Q4 行銷活動')!)
    expect(app.router.state.location.pathname).toBe('/projects/q4-campaign/files')
  })

  // spectra-scenario: project-files / 舊的等待頁網址
  it('the old waiting page URL redirects to the files tab of the project page', async () => {
    app = await mountFiles('/files/projects/q4-campaign', 11)
    await settle()
    expect(app.router.state.location.pathname).toBe('/projects/q4-campaign/files')
  })

  // spectra-scenario: project-files / 等待頁網址指向看不到的專案
  it('the old URL of a project the user cannot see shows not found', async () => {
    // 黃怡君（3）不是「Q4 行銷活動」的成員
    app = await mountFiles('/files/projects/q4-campaign', 3)
    await settle()
    expect(app.router.state.location.pathname).toBe('/files/projects/q4-campaign')
    expect(pageText()).toContain('找不到此專案')
    expect(pageText()).not.toContain('Q4 行銷活動')
    await click(byText('回到專案清單'))
    expect(app.router.state.location.pathname).toBe('/files')
    expect(app.router.state.location.search).toBe('?area=project')
  })

  // spectra-scenario: project-files / 留在背景的舊網址頁籤不轉址
  it('a not-found tab left in the background does not pull the user away later', async () => {
    // 黃怡君看不到這個專案：頁籤留著；換成看得到的人之後，在別的頁面不應該被轉走
    app = await mountFiles('/files/projects/q4-campaign', 3)
    await act(async () => {
      await app.router.navigate('/files?area=project')
    })
    await app.setUser(11)
    await settle()
    expect(app.router.state.location.pathname).toBe('/files')
    expect(card('Q4 行銷活動')).toBeTruthy()
  })

  it('an unknown project shows not found', async () => {
    app = await mountFiles('/files/projects/nope', 9)
    expect(pageText()).toContain('找不到此專案')
  })

  it('the project file table stays reachable by URL', async () => {
    // 林冠宇（10）是「Q4 行銷活動」的成員
    app = await mountFiles('/files?area=project&project=q4-campaign', 10)
    expect(pageText()).toContain('共 24 筆')
  })
})
