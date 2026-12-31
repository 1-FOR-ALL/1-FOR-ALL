// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../lib/api/client'
import type { FileItem } from '../domain/types'

/** 後端模式的下載、預覽、列印（Download, preview and print in backend mode） */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const calls: string[] = []
let routes: Record<string, unknown> = {}
let urlCount = 0

vi.mock('../../../auth/authApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../auth/authApi')>()
  return {
    ...original,
    authorizedRequest: vi.fn(async (path: string) => {
      calls.push(path)
      if (path.includes('/download?')) {
        const value = routes['download']
        if (value instanceof Error) throw value
        urlCount += 1
        return { url: `https://b2.test/signed-${urlCount}?${path.split('?')[1]}`, expires_in: 300 }
      }
      if (!(path in routes)) throw new ApiError(404, 'not found')
      const value = routes[path]
      if (value instanceof Error) throw value
      return value
    }),
  }
})

const { downloadItem } = await import('./download')
const { printItem } = await import('./print')
const { resetDocContent } = await import('./docContent')
const { availability } = await import('../domain/availability')
const { PreviewContent } = await import('../components/PreviewDialog')

const remote = (extra: Partial<FileItem> = {}): FileItem => ({
  id: '12',
  kind: 'file',
  area: { type: 'personal', ownerId: 3 },
  parentId: null,
  name: '季報',
  ext: '.pdf',
  category: '報告',
  version: 'v1.0',
  date: '2026-12-30',
  size: 2048,
  uploaderId: 3,
  confidential: false,
  mimeType: 'application/pdf',
  remote: true,
  ...extra,
})

let clicked: string[] = []
let root: Root | null = null

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test')
  calls.length = 0
  routes = {}
  urlCount = 0
  clicked = []
  resetDocContent()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this.href)
  })
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

async function renderPreview(item: FileItem) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<PreviewContent item={item} />))
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

describe('下載', () => {
  it('每次下載都重新取得 inline=false 的網址並開啟', async () => {
    const result = await downloadItem(remote(), 'original')
    expect(result).toEqual({ ok: true, name: '季報.pdf', size: 2048 })
    expect(calls).toEqual(['/api/files/12/download?inline=false'])
    expect(clicked).toEqual(['https://b2.test/signed-1?inline=false'])
  })

  // spectra-scenario: file-backend / Download after the URL expired
  it('預覽後過一段時間再下載：重新取得網址', async () => {
    await renderPreview(remote())
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe('https://b2.test/signed-1?inline=true')
    await downloadItem(remote(), 'original')
    expect(calls).toEqual(['/api/files/12/download?inline=true', '/api/files/12/download?inline=false'])
    expect(clicked).toEqual(['https://b2.test/signed-2?inline=false'])
  })

  it.each([
    ['網路錯誤', new ApiError(0, '無法連線')],
    ['檔案已被刪除', new ApiError(404, 'File not found')],
    ['伺服器錯誤', new ApiError(500, 'boom')],
  ])('取得網址失敗（%s）時顯示無法下載檔案', async (_label, error) => {
    routes['download'] = error
    expect(await downloadItem(remote(), 'original')).toEqual({ ok: false, error: '無法下載檔案，請稍後再試' })
    expect(clicked).toEqual([])
  })

  it('文件的 Word 用讀到的內文在瀏覽器產生', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:word')
    routes['/api/files/40'] = { id: '40', kind: 'doc', name: '週會', template: 'meeting', date: '2026-12-30', body: '內容' }
    const result = await downloadItem(remote({ id: '40', kind: 'doc', name: '週會', ext: '.docx', mimeType: undefined }), 'word')
    expect(result).toMatchObject({ ok: true, name: '週會.docx' })
    expect(calls).toEqual(['/api/files/40'])
  })
})

describe('預覽', () => {
  it('圖片用 inline=true 的網址顯示', async () => {
    await renderPreview(remote({ ext: '.png', mimeType: 'image/png' }))
    expect(document.querySelector('img')?.getAttribute('src')).toBe('https://b2.test/signed-1?inline=true')
  })

  it('取得網址失敗時顯示無法載入預覽', async () => {
    routes['download'] = new ApiError(0, '無法連線')
    await renderPreview(remote())
    expect(document.body.textContent).toContain('無法載入預覽')
  })

  it('其他格式不取得網址，提示下載後開啟', async () => {
    await renderPreview(remote({ ext: '.zip', mimeType: 'application/zip' }))
    expect(calls).toEqual([])
    expect(document.body.textContent).toContain('此格式無法預覽')
  })

  it('文件讀取內文後顯示', async () => {
    routes['/api/files/40'] = { id: '40', kind: 'doc', name: '週會', template: 'meeting', date: '2026-12-30', body: '討論事項' }
    await renderPreview(remote({ id: '40', kind: 'doc', name: '週會', ext: '.docx', mimeType: undefined }))
    expect(document.body.textContent).toContain('討論事項')
  })
})

describe('列印', () => {
  it('PDF 不能直接列印（B2 不允許跨網域讀取）', async () => {
    expect(availability(remote(), 'print')).toBe('無法直接列印，請下載後列印')
    expect(await printItem(remote())).toEqual({ ok: false, error: '無法直接列印，請下載後列印' })
    expect(calls).toEqual([])
  })

  it('圖片用 inline=true 的網址列印', async () => {
    const print = vi.fn()
    window.print = print
    const printing = printItem(remote({ ext: '.png', mimeType: 'image/png' }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    const image = document.querySelector('#files-print-root img') as HTMLImageElement
    expect(image.getAttribute('src')).toBe('https://b2.test/signed-1?inline=true')
    image.dispatchEvent(new Event('load'))
    expect(await printing).toEqual({ ok: true })
    expect(print).toHaveBeenCalled()
  })

  it('圖片取得網址失敗時顯示無法下載檔案', async () => {
    routes['download'] = new ApiError(0, '無法連線')
    expect(await printItem(remote({ ext: '.png', mimeType: 'image/png' }))).toEqual({ ok: false, error: '無法下載檔案，請稍後再試' })
  })

  it('文件用讀到的內文列印', async () => {
    window.print = vi.fn()
    routes['/api/files/40'] = { id: '40', kind: 'doc', name: '週會', template: 'meeting', date: '2026-12-30', body: '討論事項' }
    expect(await printItem(remote({ id: '40', kind: 'doc', name: '週會', ext: '.docx', mimeType: undefined }))).toEqual({ ok: true })
    expect(document.getElementById('files-print-root')?.textContent).toContain('討論事項')
  })
})
