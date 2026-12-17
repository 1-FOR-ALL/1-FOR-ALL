import { afterEach, describe, expect, it, vi } from 'vitest'
import { ATTACHMENT_RULE_MESSAGE } from '../domain/attachments'
import { addAttachmentFile, getAttachmentUrl } from './attachmentFiles'

afterEach(() => vi.restoreAllMocks())

describe('attachment files', () => {
  it('keeps only metadata on the attachment and the file URL in memory', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-1')
    const file = new File(['%PDF'], '報價單.pdf', { type: 'application/pdf' })
    const result = addAttachmentFile(file, () => 'att-x')
    expect(result).toEqual({
      ok: true,
      attachment: { id: 'att-x', name: '報價單.pdf', mimeType: 'application/pdf', size: 4 },
    })
    expect(getAttachmentUrl('att-x')).toBe('blob:mock-1')
  })

  it('has no URL for demo or earlier-session attachments', () => {
    expect(getAttachmentUrl('att-01')).toBeUndefined()
  })

  it('rejects files outside the rule without creating a URL', () => {
    const spy = vi.spyOn(URL, 'createObjectURL')
    const file = new File(['x'], '說明.docx', { type: 'application/msword' })
    expect(addAttachmentFile(file)).toEqual({ ok: false, error: ATTACHMENT_RULE_MESSAGE })
    expect(spy).not.toHaveBeenCalled()
  })
})
