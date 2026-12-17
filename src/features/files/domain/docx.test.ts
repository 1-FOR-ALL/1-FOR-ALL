import { describe, expect, it } from 'vitest'
import { availability, CANNOT_PRINT, DEMO_NO_CONTENT } from './availability'
import { createDemoItems, DEMO_MEETING_DOC } from './demoData'
import { buildDocx, crc32, documentXml } from './docx'
import type { FileItem } from './types'

/** 讀取不壓縮 ZIP 的中央目錄，回傳 檔名 → 內容 */
function readZip(zip: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const endOffset = zip.length - 22
  expect(view.getUint32(endOffset, true)).toBe(0x06054b50)
  const count = view.getUint16(endOffset + 10, true)
  let position = view.getUint32(endOffset + 16, true)
  const decoder = new TextDecoder()
  const files = new Map<string, Uint8Array>()
  for (let index = 0; index < count; index++) {
    expect(view.getUint32(position, true)).toBe(0x02014b50)
    const crc = view.getUint32(position + 16, true)
    const size = view.getUint32(position + 20, true)
    const nameLength = view.getUint16(position + 28, true)
    const localOffset = view.getUint32(position + 42, true)
    const name = decoder.decode(zip.subarray(position + 46, position + 46 + nameLength))
    const localNameLength = view.getUint16(localOffset + 26, true)
    const data = zip.subarray(localOffset + 30 + localNameLength, localOffset + 30 + localNameLength + size)
    expect(crc32(data)).toBe(crc)
    files.set(name, data)
    position += 46 + nameLength
  }
  return files
}

describe('Download', () => {
  it('CRC-32 matches the known value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })

  it('the Word package holds the three parts and the title', () => {
    const files = readZip(buildDocx(DEMO_MEETING_DOC))
    expect([...files.keys()]).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/document.xml'])
    const xml = new TextDecoder().decode(files.get('word/document.xml'))
    expect(xml).toContain('11/18 產品週會會議記錄')
    expect(xml).toContain('2026/11/18')
    expect(xml).toContain('三、待辦事項')
  })

  it('escapes XML special characters', () => {
    const files = readZip(buildDocx({ template: 'blank', title: 'A & B <C>', date: '2026-12-06', body: '' }))
    expect(new TextDecoder().decode(files.get('word/document.xml'))).toContain('A &amp; B &lt;C&gt;')
  })
})

describe('Browser print availability', () => {
  const base = createDemoItems().find((item) => item.id === 'demo-u9-1')!
  const uploaded = (ext: string): FileItem => ({ ...base, ext, blobKey: 'blob-x' })
  const doc = createDemoItems().find((item) => item.id === 'demo-u9-2')!

  it.each<[string, FileItem, string | null]>([
    ['DOCS', doc, null],
    ['uploaded .png', uploaded('.png'), null],
    ['uploaded .jpg', uploaded('.jpg'), null],
    ['uploaded .pdf', uploaded('.pdf'), null],
    ['uploaded .xlsx', uploaded('.xlsx'), CANNOT_PRINT],
    ['demo item', base, DEMO_NO_CONTENT],
  ])('%s', (_, item, expected) => {
    expect(availability(item, 'print')).toBe(expected)
  })

  it('demo files cannot be downloaded', () => {
    expect(availability(base, 'download')).toBe(DEMO_NO_CONTENT)
    expect(availability(uploaded('.xlsx'), 'download')).toBeNull()
  })
})

describe('Word XML stays well-formed', () => {
  const allowed = (code: number) =>
    code === 0x9 ||
    code === 0xa ||
    code === 0xd ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    code >= 0x10000

  it('turns Shift+Enter into a line break and drops characters XML does not allow', () => {
    const body = [
      '第一行',
      String.fromCharCode(0x0b),
      '同段第二行',
      String.fromCharCode(0x01),
      String.fromCharCode(0xd800),
      '😀 & <b>',
    ].join('')
    const xml = documentXml({ template: 'blank', title: '標題' + String.fromCharCode(0x0c) + '續', date: '2026-12-07', body })
    expect(xml).toContain('第一行</w:t><w:br/><w:t xml:space="preserve">同段第二行')
    expect(xml).toContain('標題</w:t><w:br/><w:t xml:space="preserve">續')
    expect(xml).toContain('😀 &amp; &lt;b&gt;')
    expect([...xml].every((char) => allowed(char.codePointAt(0)!))).toBe(true)
  })
})
