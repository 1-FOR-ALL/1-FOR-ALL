import { describe, expect, it } from 'vitest'
import { editDocumentHref, projectFilesHref, projectFolderHref, projectStorageLocation } from './fileLinks'

describe('專案頁到檔案管理的連結', () => {
  // spectra-scenario: project-files / 在檔案管理開啟
  it('這個專案的檔案區', () => {
    expect(projectFilesHref('q4-campaign')).toBe('/files?area=project&project=q4-campaign')
  })

  // spectra-scenario: project-files / 點資料夾
  it('這個專案的某個資料夾', () => {
    expect(projectFolderHref('website-refresh', 'folder-1')).toBe('/files?area=project&project=website-refresh&folder=folder-1')
  })

  // spectra-scenario: project-files / 編輯文件到檔案管理
  it('文件編輯頁', () => {
    expect(editDocumentHref('doc-1')).toBe('/files/documents/doc-1/edit')
  })

  // spectra-scenario: project-files / 存放位置不能改
  it('上傳和新增文件的存放位置固定是這個專案的最上層', () => {
    expect(projectStorageLocation({ id: 'website-refresh', name: '官網改版' })).toEqual({
      key: 'project:website-refresh:',
      label: '專案檔案區／官網改版',
      area: { type: 'project', projectId: 'website-refresh' },
      parentId: null,
    })
  })
})
