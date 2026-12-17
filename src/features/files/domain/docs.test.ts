import { describe, expect, it } from 'vitest'
import { DEMO_MEETING_DOC } from './demoData'
import { bumpVersion, docPages, templateInfo, utf8Size } from './docs'

describe('Create a document from a template', () => {
  it('the meeting outline has the sections', () => {
    const outline = templateInfo('meeting').outline
    expect(outline.startsWith('會議時間：')).toBe(true)
    for (const part of ['出席人員：', '一、討論事項', '二、決議事項']) expect(outline).toContain(part)
  })

  it('blank starts empty and maps to 文件', () => {
    expect(templateInfo('blank')).toMatchObject({ outline: '', category: '文件' })
  })

  it('size is the UTF-8 byte count', () => {
    expect(utf8Size('會議')).toBe(6)
    expect(utf8Size('ab')).toBe(2)
  })
})

describe('Edit a document', () => {
  it.each([
    ['v1.0', 'v1.1'],
    ['v1.4', 'v1.5'],
    ['v2.9', 'v2.10'],
  ])('%s → %s', (from, to) => {
    expect(bumpVersion(from)).toBe(to)
  })
})

describe('Preview dialog', () => {
  it('45 lines make 3 pages of 20', () => {
    const body = Array.from({ length: 45 }, (_, index) => `line ${index + 1}`).join('\n')
    const pages = docPages({ template: 'blank', title: 't', date: '2026-12-06', body })
    expect(pages.map((page) => page.length)).toEqual([20, 20, 5])
  })

  it('an empty body is one page; the demo meeting is 3 pages', () => {
    expect(docPages({ template: 'blank', title: 't', date: '2026-12-06', body: '' })).toHaveLength(1)
    expect(docPages(DEMO_MEETING_DOC)).toHaveLength(3)
  })
})
