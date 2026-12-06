import { describe, expect, it } from 'vitest'
import { createDemoItems } from '../domain/demoData'
import { EMPTY_TABS, closeTab, parseOpenTabs, visitTab, type FilesTabsState } from './openTabs'
import { buildFilesTabs } from './topBarTabs'

const items = createDemoItems()
const open = (...paths: string[]) =>
  paths.reduce<FilesTabsState>((state, path) => {
    const [pathname, search = ''] = path.split('?')
    return visitTab(state, pathname, search ? `?${search}` : '')
  }, EMPTY_TABS)
const summary = (state: FilesTabsState, activeKey: string | null) =>
  buildFilesTabs(state, activeKey, items).map((tab) => `${tab.label}${tab.closable ? ' (closable)' : ''}`)

describe('Module registration and top-bar tabs', () => {
  it.each([
    ['/files', ['檔案管理']],
    ['/files/upload', ['檔案管理', '上傳檔案 (closable)']],
    ['/files/new-document', ['檔案管理', '新增文件 (closable)']],
    ['/files/documents/doc-1/edit', ['檔案管理', '編輯文件 (closable)']],
    ['/files/dispatch', ['檔案管理', '派發檔案 (closable)']],
    ['/files/preview/demo-u9-2', ['檔案管理', '11/18 產品週會會議記錄.docx (closable)']],
    ['/files/projects/q4-campaign', ['檔案管理', 'Q4 行銷活動 (closable)']],
  ])('%s', (path, expected) => {
    expect(summary(open(path), path === '/files' ? null : path)).toEqual(expected)
  })

  it('several sub-page tabs stay open in opening order', () => {
    const state = open('/files/upload', '/files/documents/a/edit', '/files/documents/b/edit', '/files/upload')
    expect(state.tabs.map((tab) => tab.key)).toEqual(['/files/upload', '/files/documents/a/edit', '/files/documents/b/edit'])
  })

  it('the home tab keeps its last location and sub-pages keep their query', () => {
    const state = open('/files?area=project&project=q4', '/files/upload?area=project&project=q4')
    const [home, upload] = buildFilesTabs(state, '/files/upload', items)
    expect(home).toMatchObject({ selected: false, path: '/files?area=project&project=q4' })
    expect(upload).toMatchObject({ selected: true, path: '/files/upload?area=project&project=q4' })
  })

  it('closing the selected tab goes to the tab on its left; closing another stays', () => {
    const state = open('/files/upload', '/files/dispatch')
    expect(closeTab(state, '/files/dispatch', '/files/dispatch')).toMatchObject({ navigateTo: '/files/upload' })
    expect(closeTab(state, '/files/upload', '/files/upload')).toMatchObject({ navigateTo: '/files' })
    const other = closeTab(state, '/files/upload', '/files/dispatch')
    expect(other.navigateTo).toBeNull()
    expect(other.state.tabs.map((tab) => tab.key)).toEqual(['/files/dispatch'])
  })

  it('a closing tab is not added back before navigation finishes', () => {
    const state = open('/files/upload')
    const closed = closeTab(state, '/files/upload', '/files/upload').state
    expect(visitTab(closed, '/files/upload', '', '/files/upload')).toBe(closed)
  })

  it('corrupted storage is ignored', () => {
    expect(parseOpenTabs('nope')).toBeNull()
    expect(parseOpenTabs(JSON.stringify({ home: '/files', tabs: [{ key: 1 }] }))).toBeNull()
    expect(parseOpenTabs(JSON.stringify(open('/files/upload')))).toEqual(open('/files/upload'))
  })
})
