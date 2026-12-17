import { describe, expect, it } from 'vitest'
import type { ApprovalRequest } from '../domain/types'
import { buildDemoRequests } from '../mocks/demoRequests'
import { createApprovalStore, createMemoryRequestsBackend, requestVersion, STALE_MESSAGE } from './approvalStore'
import { nextSeenVersion } from './seenVersion'

const find = (store: { getSnapshot(): readonly ApprovalRequest[] }, id: string) => store.getSnapshot().find((request) => request.id === id)!

describe('Seen version of a request that loads after the page opened', () => {
  it('records the version the first time the request shows up and keeps it afterwards', () => {
    const [first, second] = buildDemoRequests()
    // 開頁時申請還沒載入：不記錄
    expect(nextSeenVersion(null, undefined)).toBeNull()
    // 第一次出現時記下當時的版本
    const seen = nextSeenVersion(null, first)
    expect(seen).toEqual({ id: first.id, version: requestVersion(first) })
    // 其他分頁更新後仍沿用原本記下的版本
    const updated = { ...first, updatedAt: '2099-01-01T00:00:00.000Z', status: 'returned' as const }
    expect(nextSeenVersion(seen, updated)).toBe(seen)
    // 申請暫時不見時維持原值
    expect(nextSeenVersion(seen, undefined)).toBe(seen)
    // 換成另一筆申請時重新記錄
    expect(nextSeenVersion(seen, second)).toEqual({ id: second.id, version: requestVersion(second) })
  })

  // andy 複查 09d683a 的 P1：沒有 localStorage 副本，申請在開頁後才從 IndexedDB 載入
  it('a reject dialog opened on a request loaded after the page opened cannot reject the resubmitted version', async () => {
    const backend = createMemoryRequestsBackend()
    const reviewer = createApprovalStore(null, buildDemoRequests, backend)
    const otherTab = createApprovalStore(null, buildDemoRequests, backend)

    // 開頁時還沒載入；載入後第一次渲染記下版本
    let seen = nextSeenVersion(null, undefined)
    await Promise.all([reviewer.ready, otherTab.ready])
    seen = nextSeenVersion(seen, find(reviewer, 'demo-10'))
    const original = find(reviewer, 'demo-10')

    expect((await otherTab.dispatch('demo-10', { type: 'return', comment: '請補報價單', notifyApplicant: true }, 8)).ok).toBe(true)
    const fields = {
      formType: 'purchase' as const,
      subject: original.subject,
      description: '已補報價單',
      attachments: original.attachments,
      stages: original.stages,
    }
    expect((await otherTab.dispatch('demo-10', { type: 'resubmit', fields }, 10)).ok).toBe(true)

    // 頁面同步到重送後的版本，已見版本仍是載入時那一版
    await reviewer.reload()
    seen = nextSeenVersion(seen, find(reviewer, 'demo-10'))
    const stale = await reviewer.dispatch('demo-10', { type: 'reject', comment: '舊理由', notifyApplicant: true }, 8, seen!.version)
    expect(stale).toMatchObject({ ok: false, error: { message: STALE_MESSAGE } })
    expect(find(reviewer, 'demo-10')).toMatchObject({ status: 'in_review', description: '已補報價單' })
  })
})
