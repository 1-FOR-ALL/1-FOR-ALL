import { beforeEach, describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { fileProjects } from '../domain/projects'
import { storageLocations } from '../domain/locations'
import { initialForm } from '../domain/upload'
import { loadBlob, setBlobBackend, type BlobBackend } from './blobStore'
import { createFileStore, createMemoryItemsBackend, setFileStore, type FileStore } from './fileStore'
import { uploadEntries, type UploadEntry } from './upload'

let store: FileStore
const failing = new Set<string>()
const data = new Map<string, Blob>()

/** 依檔名決定寫入失敗的假 blob 儲存 */
const backend: BlobBackend = {
  async put(key, blob) {
    if (blob instanceof File && failing.has(blob.name)) throw new Error('儲存空間不足')
    data.set(key, blob)
  },
  async get(key) {
    return data.get(key)
  },
  async delete(key) {
    data.delete(key)
  },
}

beforeEach(() => {
  failing.clear()
  data.clear()
  const memory = new Map<string, string>()
  store = createFileStore(
    { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) },
    createMemoryItemsBackend(),
  )
  setFileStore(store)
  setBlobBackend(backend)
})

const user = mockUsers.find((candidate) => candidate.id === 9)!
// 存放位置的專案來自專案管理；用管理員看得到的全部專案，才包含王小明不是成員的「Q4 行銷活動」
const admin = mockUsers.find((candidate) => candidate.role === 'admin')!

function entries(names: string[]): UploadEntry[] {
  const locations = storageLocations(user, store.getSnapshot(), fileProjects(admin), null)
  const q4 = locations.find((location) => location.label === '專案檔案區／Q4 行銷活動')!
  return names.map((name, index) => ({
    id: `sel-${index}`,
    file: new File([`content of ${name}`], name, { type: 'application/octet-stream' }),
    form: { ...initialForm(name, q4.key, '2026-12-06'), category: '報告' },
    location: q4,
  }))
}

const names = ['團隊預算追蹤.xlsx', ...Array.from({ length: 9 }, (_, index) => `上傳檔案_${index}.pdf`)]

describe('Upload result', () => {
  it('all 10 succeed and are listed in the project', async () => {
    const outcome = await uploadEntries(entries(names), 9)
    expect(outcome.failed).toEqual([])
    expect(outcome.succeeded).toHaveLength(10)
    const inProject = store.getSnapshot().filter((item) => item.area.type === 'project' && item.area.projectId === 'q4-campaign')
    expect(inProject.filter((item) => item.uploaderId === 9 && item.blobKey)).toHaveLength(10)
  })

  it('one failure: the other 9 are kept and retry uploads only the failed one', async () => {
    failing.add('團隊預算追蹤.xlsx')
    const first = await uploadEntries(entries(names), 9)
    expect(first.succeeded).toHaveLength(9)
    expect(first.failed.map((entry) => entry.file.name)).toEqual(['團隊預算追蹤.xlsx'])

    failing.clear()
    const retry = await uploadEntries(first.failed, 9)
    expect(retry.succeeded.map((item) => item.name + item.ext)).toEqual(['團隊預算追蹤.xlsx'])
    expect(store.getSnapshot().filter((item) => item.blobKey)).toHaveLength(10)
  })

  it('the stored content equals the uploaded bytes', async () => {
    const [entry] = entries(['報告.pdf'])
    const outcome = await uploadEntries([entry], 9)
    const loaded = await loadBlob(outcome.succeeded[0].blobKey!)
    expect(loaded.ok && (await loaded.value.text())).toBe('content of 報告.pdf')
  })
})

describe('Duplicate names at commit time', () => {
  it('two same-name uploads submitted together: only the first is saved, the other is a conflict', async () => {
    const [first] = entries(['重複.pdf'])
    const [second] = entries(['重複.pdf'])
    const outcomes = await Promise.all([uploadEntries([first], 9), uploadEntries([{ ...second, id: 'sel-other' }], 9)])

    expect(outcomes[0]).toMatchObject({ failed: [], conflicts: [] })
    expect(outcomes[0].succeeded).toHaveLength(1)
    expect(outcomes[1].succeeded).toEqual([])
    expect(outcomes[1].conflicts.map((entry) => entry.id)).toEqual(['sel-other'])
    expect(outcomes[1].failed.map((entry) => entry.id)).toEqual(['sel-other'])

    const saved = store.getSnapshot().filter((item) => item.name === '重複' && item.ext === '.pdf')
    expect(saved).toHaveLength(1)
    // 衝突檔案剛寫入的內容已刪除，只剩成功那筆
    expect(data.size).toBe(1)
  })

  it('a conflict does not block the other files in the same batch', async () => {
    await uploadEntries(entries(['已存在.pdf']), 9)
    const outcome = await uploadEntries(entries(['新檔案.pdf', '已存在.pdf']), 9)
    expect(outcome.succeeded.map((item) => item.name)).toEqual(['新檔案'])
    expect(outcome.conflicts.map((entry) => entry.file.name)).toEqual(['已存在.pdf'])
  })
})

it('same name twice in one batch: the second is a conflict', async () => {
  const outcome = await uploadEntries(entries(['同名.pdf', '同名.pdf']), 9)
  expect(outcome.succeeded).toHaveLength(1)
  expect(outcome.conflicts.map((entry) => entry.id)).toEqual(['sel-1'])
})
