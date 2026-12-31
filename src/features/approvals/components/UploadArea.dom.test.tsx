// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Attachment } from '../domain/types'
import { UploadArea } from './UploadArea'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let container: HTMLElement

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:test' }))
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

const attachments = (count: number): Attachment[] =>
  Array.from({ length: count }, (_, index) => ({ id: `a${index}`, name: `${index}.pdf`, mimeType: 'application/pdf', size: 1 }))

async function choose(files: File[]) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { configurable: true, value: files })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
}

const pdf = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' })

describe('Request fields and validation: adding attachments in the upload area', () => {
  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  it('with 9 attachments, choosing 2 files adds only the first and shows 每筆申請最多 10 個附件', async () => {
    const onChange = vi.fn()
    await act(async () => root.render(<UploadArea attachments={attachments(9)} onChange={onChange} />))
    await choose([pdf('x.pdf'), pdf('y.pdf')])
    expect(onChange).toHaveBeenCalledTimes(1)
    const next = onChange.mock.calls[0][0] as Attachment[]
    expect(next.map((attachment) => attachment.name).slice(9)).toEqual(['x.pdf'])
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('每筆申請最多 10 個附件')
  })

  it('with 10 attachments, nothing more is added', async () => {
    const onChange = vi.fn()
    await act(async () => root.render(<UploadArea attachments={attachments(10)} onChange={onChange} />))
    await choose([pdf('x.pdf')])
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('每筆申請最多 10 個附件')
  })
})
