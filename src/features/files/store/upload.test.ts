import { beforeEach, describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { demoProjects } from '../domain/demoData'
import { storageLocations } from '../domain/locations'
import { initialForm } from '../domain/upload'
import { loadBlob, setBlobBackend, type BlobBackend } from './blobStore'
import { createFileStore, setFileStore, type FileStore } from './fileStore'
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
  store = createFileStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) })
  setFileStore(store)
  setBlobBackend(backend)
})

const user = mockUsers.find((candidate) => candidate.id === 9)!

function entries(names: string[]): UploadEntry[] {
  const locations = storageLocations(user, store.getSnapshot(), demoProjects, null)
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
