export interface Proof {
  name: string
  type: 'application/pdf' | 'image/png' | 'image/jpeg'
  data: string
}

export const PROOF_LIMIT_MIB = { demo: 1, api: 5 } as const
export type ProofMode = keyof typeof PROOF_LIMIT_MIB

function proofLimitBytes(mode: ProofMode) {
  return PROOF_LIMIT_MIB[mode] * 1024 * 1024
}

export const PROOF_TYPES: readonly Proof['type'][] = ['application/pdf', 'image/png', 'image/jpeg']

function isProofType(value: unknown): value is Proof['type'] {
  return PROOF_TYPES.some((type) => type === value)
}

function detectType(bytes: Uint8Array): Proof['type'] | undefined {
  if ([37, 80, 68, 70, 45].every((byte, index) => bytes[index] === byte)) return 'application/pdf'
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return 'image/png'
  if ([255, 216, 255].every((byte, index) => bytes[index] === byte)) return 'image/jpeg'
}

function isCompletePdf(bytes: Uint8Array) {
  const text = new TextDecoder('latin1').decode(bytes)
  if (!/^%PDF-\d\.\d(?:\r\n|\r|\n)/.test(text)) return false
  const trailer = /(?:^|[\r\n])startxref[\t\n\f\r ]+(\d+)[\t\n\f\r ]+%%EOF[\t\n\f\r ]*$/.exec(text)
  if (!trailer) return false
  const offset = Number(trailer[1])
  if (offset <= 0 || offset >= trailer.index) return false
  const xref = text.slice(offset, trailer.index)
  return /^xref[\t\n\f\r ]+\d+[\t ]+\d+(?:[\t\n\f\r ]|$)/.test(xref) || /^\d+[\t ]+\d+[\t ]+obj\s*<<[\s\S]*?\/Type\s*\/XRef\b/.test(xref)
}

function isCompleteProof(bytes: Uint8Array, type: Proof['type']) {
  if (type === 'application/pdf') return isCompletePdf(bytes)
  if (type === 'image/png') {
    const endChunk = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]
    return endChunk.every((byte, index) => bytes[bytes.length - endChunk.length + index] === byte)
  }
  for (let index = bytes.length - 2; index > 2; index -= 1) {
    if (bytes[index] === 0xff && bytes[index + 1] === 0xd9) return true
  }
  return false
}

export function decodeProof(data: string) {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function hasPdfPages(bytes: Uint8Array) {
  try {
    const { PDFDocument } = await import('pdf-lib')
    const document = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: true, updateMetadata: false })
    return document.getPageCount() > 0
  } catch {
    return false
  }
}

export function isProof(value: unknown, mode: ProofMode = 'demo'): value is Proof {
  if (typeof value !== 'object' || value === null) return false
  const { name, type, data } = value as Partial<Proof>
  if (
    !isProofType(type) ||
    typeof name !== 'string' ||
    !name ||
    typeof data !== 'string' ||
    data.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
  )
    return false
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  if ((data.length / 4) * 3 - padding > proofLimitBytes(mode)) return false
  return detectType(Uint8Array.from(atob(data.slice(0, 12)), (byte) => byte.charCodeAt(0))) === type
}

export async function isSubmissionProof(value: unknown, mode: ProofMode = 'demo'): Promise<boolean> {
  if (!isProof(value, mode)) return false
  const bytes = decodeProof(value.data)
  if (!isCompleteProof(bytes, value.type)) return false
  return value.type !== 'application/pdf' || hasPdfPages(bytes)
}

export async function readProof(file: File, mode: ProofMode = 'demo'): Promise<Proof> {
  if (file.size > proofLimitBytes(mode)) throw new Error(`證明文件須為 ${PROOF_LIMIT_MIB[mode]} MiB 以下。`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = detectType(bytes)
  if (!type || (file.type && file.type !== type)) throw new Error('請選擇有效的 PDF、PNG 或 JPEG 檔案。')
  if (!isCompleteProof(bytes, type)) throw new Error('附件內容不完整，請選擇可正常開啟的檔案。')
  if (type === 'application/pdf') {
    if (!(await hasPdfPages(bytes))) throw new Error('無法讀取 PDF 頁面，請選擇可正常開啟的 PDF。')
  } else if (typeof createImageBitmap === 'function') {
    try {
      const image = await createImageBitmap(file)
      image.close()
    } catch {
      throw new Error('無法開啟圖片，請重新選擇附件。')
    }
  }
  let encoded = ''
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    encoded += String.fromCharCode(...bytes.subarray(offset, offset + 32768))
  }
  return { name: file.name, type, data: btoa(encoded) }
}

export function previewProof(proof: Proof, mode: ProofMode = 'demo') {
  if (!isProof(proof, mode)) return
  const bytes = decodeProof(proof.data)
  const url = URL.createObjectURL(new Blob([bytes], { type: proof.type }))
  window.open(url, '_blank', 'noopener,noreferrer')
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}
