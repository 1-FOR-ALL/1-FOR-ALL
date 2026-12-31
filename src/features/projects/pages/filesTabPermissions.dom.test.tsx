// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryBackend } from '../../files/store/blobStore'
import { getApiFileStore, setFileStore } from '../../files/store/fileStore'
import { byText, click, dialog, pageText, settle, visible } from '../../files/test/mountApp'
import { createRemoteProjectStore } from '../projectStore'
import { createBackend, rawProject, serve, type Backend } from '../test/fakeBackend'
import { mountProjects, unmountProjects, type MountedProjects } from '../test/mountProjects'

/*
 * 後端模式的「檔案」分頁：「＋ 新增文件」「上傳檔案」依檔案管理的權限（含後端回傳的 can_upload）停用（issue #153）。
 * 列選單的停用由檔案管理的 menuEntries 處理，測試在 files/pages/projectPermissions.dom.test.tsx。
 */

let backend: Backend
vi.mock('../../../auth/authApi', async (original) => ({
  ...(await original<typeof import('../../../auth/authApi')>()),
  authorizedRequest: (path: string, options?: object) => backend.handle(path, options),
}))

const ADMIN = 1 // 張雅婷，不是專案 4 的成員
const OWNER = 8 // 陳志豪，專案 4 的擁有者
const NOT_MEMBER = '只有專案成員可以使用這個專案的檔案'
const WRITE_BUTTONS = ['＋ 新增文件', '上傳檔案']

/** 專案 4 的檔案區：後端依登入者回傳權限 */
function listing(member: boolean) {
  return {
    can_upload: member,
    can_create_folder: member,
    items: [
      {
        id: '17',
        kind: 'file',
        parent_id: null,
        name: '報告',
        ext: '.pdf',
        category: '報告',
        version: 'v1.0',
        date: '2026-12-01',
        size: 10,
        mime_type: 'application/pdf',
        confidential: false,
        uploader_id: '8',
        uploader_name: '陳志豪',
        created_at: '2026-12-01T00:00:00Z',
        can_open: member,
        can_edit: member,
        can_dispatch: member,
      },
    ],
  }
}

const button = (label: string) => byText(label) as HTMLButtonElement
/** 停用按鈕外層 DisabledHint 的提示；沒有提示時為 null */
const hintOf = (element: Element) => element.closest('[title]')?.getAttribute('title') ?? null
const notes = () => visible<HTMLElement>('[role="note"]').map((note) => note.textContent)

/** 用後端模式的專案與檔案 store 打開專案 4 的檔案分頁（mountProjects 預設用示範模式的檔案 store，所以從 keep 換掉） */
async function openFilesTab(userId: number, member: boolean) {
  serve(backend, [
    rawProject('4', '官網改版', { people: [[8, '陳志豪', 'sales', 'owner']], my_role: member ? 'owner' : null, can_manage: member }),
  ])
  backend.on('GET', '/api/files?area=project&project_id=4', () => listing(member))
  const keep = {
    files: getApiFileStore()!,
    projects: createRemoteProjectStore(),
    blobs: createMemoryBackend(),
  } as unknown as MountedProjects
  await mountProjects('/projects/4/files', userId, { keep })
  await settle()
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'http://api.test')
  backend = createBackend()
  setFileStore(null)
})
afterEach(() => {
  unmountProjects()
  vi.unstubAllEnvs()
  setFileStore(null)
})

describe('後端模式的檔案分頁', () => {
  it('不是成員的管理員：看得到清單，新增文件與上傳檔案停用並說明原因', async () => {
    await openFilesTab(ADMIN, false)
    expect(pageText()).toContain('報告.pdf')
    for (const label of WRITE_BUTTONS) {
      expect(button(label).disabled).toBe(true)
      expect(hintOf(button(label))).toBe(NOT_MEMBER)
    }
    expect(button('在檔案管理開啟').disabled).toBe(false)

    for (const label of WRITE_BUTTONS) await click(button(label))
    expect(dialog()).toBeNull()
    expect(backend.calls.filter((call) => call.method !== 'GET')).toEqual([])
  })

  it('專案成員：兩個按鈕可以按，沒有提示', async () => {
    await openFilesTab(OWNER, true)
    expect(pageText()).toContain('報告.pdf')
    for (const label of WRITE_BUTTONS) {
      expect(button(label).disabled).toBe(false)
      expect(hintOf(button(label))).toBeNull()
    }
  })

  it('不再顯示「檔案資料尚未連接後端」', async () => {
    await openFilesTab(OWNER, true)
    expect(notes()).toEqual([])
    expect(pageText()).not.toContain('尚未連接後端')
  })
})
