export interface Proof {
  name: string
  type: 'application/pdf' | 'image/png' | 'image/jpeg'
  data: string
}

const PROOF_LIMIT = 1024 * 1024
export const PROOF_TYPES: readonly Proof['type'][] = ['application/pdf', 'image/png', 'image/jpeg']

function isProofType(value: unknown): value is Proof['type'] {
  return PROOF_TYPES.some((type) => type === value)
}

function detectType(bytes: Uint8Array): Proof['type'] | undefined {
  if ([37, 80, 68, 70, 45].every((byte, index) => bytes[index] === byte)) return 'application/pdf'
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return 'image/png'
  if ([255, 216, 255].every((byte, index) => bytes[index] === byte)) return 'image/jpeg'
}

export function isProof(value: unknown): value is Proof {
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
  if ((data.length / 4) * 3 - padding > PROOF_LIMIT) return false
  return detectType(Uint8Array.from(atob(data.slice(0, 12)), (byte) => byte.charCodeAt(0))) === type
}

export async function readProof(file: File): Promise<Proof> {
  if (file.size > PROOF_LIMIT) throw new Error('證明文件須為 1 MiB 以下。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = detectType(bytes)
  if (!type || (file.type && file.type !== type)) throw new Error('請選擇有效的 PDF、PNG 或 JPEG 檔案。')
  let encoded = ''
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    encoded += String.fromCharCode(...bytes.subarray(offset, offset + 32768))
  }
  return { name: file.name, type, data: btoa(encoded) }
}

export function previewProof(proof: Proof) {
  if (!isProof(proof)) return
  const bytes = Uint8Array.from(atob(proof.data), (byte) => byte.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: proof.type }))
  window.open(url, '_blank', 'noopener,noreferrer')
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}
