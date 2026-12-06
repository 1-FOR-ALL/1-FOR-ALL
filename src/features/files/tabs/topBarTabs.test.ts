import { describe, expect, it } from 'vitest'
import { buildFilesTabs } from './topBarTabs'

const summary = (pathname: string) => buildFilesTabs(pathname).map((tab) => `${tab.label}${tab.closable ? ' (closable)' : ''}`)

describe('Module registration and top-bar tabs', () => {
  it.each([
    ['/files', ['檔案管理']],
    ['/files/upload', ['檔案管理', '上傳檔案 (closable)']],
    ['/files/new-document', ['檔案管理', '新增文件 (closable)']],
    ['/files/documents/doc-1/edit', ['檔案管理', '編輯文件 (closable)']],
    ['/files/dispatch', ['檔案管理', '派發檔案 (closable)']],
  ])('%s', (pathname, expected) => {
    expect(summary(pathname)).toEqual(expected)
  })

  it('the sub-page tab is selected and the home tab keeps the last location', () => {
    const [home, upload] = buildFilesTabs('/files/upload', '?area=project&project=q4')
    expect(home).toMatchObject({ selected: false, path: '/files?area=project&project=q4' })
    expect(upload).toMatchObject({ selected: true, path: '/files/upload' })
  })
})
