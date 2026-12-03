import { describe, expect, it } from 'vitest'
import { buildDemoRequests } from '../mocks/demoRequests'
import { statusTagContent, toneClasses } from './statusTagContent'

const requests = buildDemoRequests()
const demo = (id: string) => requests.find((request) => request.id === id)!

describe('Status tag rendering', () => {
  it.each([
    // [id, viewer, showStage, label, tone]
    ['demo-07', 9, false, '草稿', 'yellow'],
    ['demo-01', 8, false, '待簽核', 'yellow'], // 等待陳志豪簽核
    ['demo-01', 9, false, '簽核中', 'teal'],
    ['demo-02', 9, true, '簽核中・第 2 關', 'teal'],
    ['demo-03', 9, false, '已退回', 'warning'],
    ['demo-04', 9, false, '已核准', 'approved'],
    ['demo-05', 9, false, '已駁回', 'warning'],
    ['demo-06', 9, false, '已撤銷', 'withdrawn'],
  ] as const)('%s viewed by %i (showStage=%s) → %s', (id, viewer, showStage, label, tone) => {
    expect(statusTagContent(demo(id), viewer, showStage)).toEqual({ label, tone })
  })

  it('uses the fixed colors from the spec', () => {
    expect(toneClasses.yellow).toContain('bg-yellow-200')
    expect(toneClasses.teal).toContain('bg-teal-200')
    expect(toneClasses.warning).toBe('bg-warning-soft text-warning-strong')
    expect(toneClasses.approved).toContain('border-ink')
    expect(toneClasses.withdrawn).toContain('border-line')
  })

  it('same tag on every page: a returned request gives the same tag with or without the stage suffix', () => {
    const request = demo('demo-03')
    expect(statusTagContent(request, 9, true)).toEqual(statusTagContent(request, 9, false))
  })
})
