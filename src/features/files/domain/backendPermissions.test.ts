import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { createRemoteProjectStore, setProjectStore } from '../../projects/projectStore'
import { createSeedProjects } from '../../projects/seed'
import type { ApiFileStore } from '../store/apiFileStore'
import { NOT_ALLOWED } from '../store/apiErrors'
import { setFileStore, type FileStore } from '../store/fileStore'
import { PROJECT_ACCESS_UNKNOWN, PROJECT_ARCHIVED } from './messages'
import { NOT_PROJECT_MEMBER, can } from './permissions'
import type { FileArea, FileItem } from './types'

/** 後端模式的專案檔案區：現有規則之外，也要後端回傳的旗標允許（Project area permissions from the backend） */

const user = (id: number) => mockUsers.find((candidate) => candidate.id === id)!
const admin = user(1)
const 陳志豪 = user(8) // 擁有者，上傳者
const 王小明 = user(9) // 成員
const area: FileArea = { type: 'project', projectId: '4' }

type Access = NonNullable<FileItem['access']>
const allow: Access = { open: true, edit: true, dispatch: true }
const none: Access = { open: false, edit: false, dispatch: false }

function file(access: Access | undefined, uploaderId = 8): FileItem {
  return {
    id: '17',
    kind: 'file',
    area,
    parentId: null,
    name: '報告',
    ext: '.pdf',
    category: '報告',
    version: 'v1.0',
    date: '2026-12-01',
    size: 10,
    uploaderId,
    confidential: false,
    remote: true,
    ...(access ? { access } : {}),
  }
}

let areaAccess: { upload: boolean; createFolder: boolean } | undefined
function project(archivedAt: string | null) {
  const store = createRemoteProjectStore()
  store.replaceAll(
    [
      {
        ...createSeedProjects()[0],
        id: '4',
        archivedAt,
        members: [
          { userId: 8, role: 'owner' },
          { userId: 9, role: 'member' },
        ],
      },
    ],
    'ready',
  )
  setProjectStore(store)
}

beforeEach(() => {
  areaAccess = { upload: true, createFolder: true }
  // 只需要 areaAccess：其他方法這裡用不到
  setFileStore({ setViewer() {}, areaAccess: () => areaAccess } as unknown as ApiFileStore as FileStore)
  project(null)
})
afterEach(() => {
  setFileStore(null)
  setProjectStore(undefined)
})

describe('Project area permissions from the backend', () => {
  // spectra-scenario: file-backend / Administrator who is not a project member
  it('an administrator who is not a member is denied everything the backend denies, with the member reason first', () => {
    areaAccess = { upload: false, createFolder: false }
    const denied = { allowed: false, reason: NOT_PROJECT_MEMBER }
    for (const action of ['open', 'rename', 'delete', 'edit', 'dispatch'] as const)
      expect(can(admin, action, area, file(none)), action).toEqual(denied)
    expect(can(admin, 'upload', area)).toEqual(denied)
    expect(can(admin, 'createFolder', area)).toEqual(denied)
  })

  it('a member: the existing rule’s reason comes before the backend', () => {
    // 王小明不是上傳者：現有規則就不允許
    expect(can(王小明, 'rename', area, file(none))).toEqual({ allowed: false, reason: '只有上傳者本人可以變更此檔案' })
  })

  it('a member the backend denies: archived project, otherwise no permission', () => {
    expect(can(陳志豪, 'rename', area, file({ ...allow, edit: false }))).toEqual({ allowed: false, reason: NOT_ALLOWED })
    project('2026-12-31T00:00:00Z')
    expect(can(陳志豪, 'rename', area, file({ ...allow, edit: false }))).toEqual({ allowed: false, reason: PROJECT_ARCHIVED })
    areaAccess = { upload: false, createFolder: false }
    expect(can(陳志豪, 'upload', area)).toEqual({ allowed: false, reason: PROJECT_ARCHIVED })
  })

  it('allowed when both the existing rule and the backend allow', () => {
    expect(can(陳志豪, 'open', area, file(allow)).allowed).toBe(true)
    expect(can(陳志豪, 'rename', area, file(allow)).allowed).toBe(true)
    expect(can(王小明, 'upload', area).allowed).toBe(true)
  })

  it('without item flags (demo data) the existing rules decide for item actions', () => {
    expect(can(admin, 'open', area, file(undefined)).allowed).toBe(true)
  })

  it('area actions are denied until the area access is read (not loaded yet, or the first read failed)', () => {
    areaAccess = undefined
    for (const user of [admin, 陳志豪]) {
      expect(can(user, 'upload', area)).toEqual({ allowed: false, reason: PROJECT_ACCESS_UNKNOWN })
      expect(can(user, 'createFolder', area)).toEqual({ allowed: false, reason: PROJECT_ACCESS_UNKNOWN })
    }
  })

  it('demo mode keeps the existing rules: an administrator may open project files', () => {
    setFileStore(null)
    setFileStore({ getSnapshot: () => [], subscribe: () => () => {} } as unknown as FileStore)
    expect(can(admin, 'open', area, file(none)).allowed).toBe(true)
    expect(can(admin, 'upload', area).allowed).toBe(true)
  })
})
