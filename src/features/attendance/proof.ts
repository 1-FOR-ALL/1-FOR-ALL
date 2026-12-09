import { PROOF_LIMIT, PROOF_LIMIT_KIB, isProofType, type Proof } from './model.ts'

// Previously stored proofs can be larger than the limit for new requests.
const STORED_PROOF_LIMIT = 1024 * 1024

function detectType(bytes: Uint8Array): Proof['type'] | undefined {
  if ([37, 80, 68, 70, 45].every((byte, index) => bytes[index] === byte)) return 'application/pdf'
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return 'image/png'
  if ([255, 216, 255].every((byte, index) => bytes[index] === byte)) return 'image/jpeg'
}

export function isProof(value: unknown, limit = STORED_PROOF_LIMIT): value is Proof {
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
  if ((data.length / 4) * 3 - padding > limit) return false
  return detectType(Uint8Array.from(atob(data.slice(0, 12)), (byte) => byte.charCodeAt(0))) === type
}

export async function readProof(file: File): Promise<Proof> {
  if (file.size > PROOF_LIMIT) throw new Error(`證明文件須為 ${PROOF_LIMIT_KIB} KiB 以下。`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = detectType(bytes)
  if (!type || (file.type && file.type !== type)) throw new Error('請選擇有效的 PDF、PNG 或 JPEG 檔案。')

  try {
    if (type === 'application/pdf') {
      const { validatePdfProof } = await import('./proofPdf.ts')
      await validatePdfProof(bytes)
    } else {
      const image = await createImageBitmap(file)
      image.close()
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('請選擇無密碼保護的 PDF。', { cause: error })
    throw new Error('無法開啟此證明文件，請重新選擇可正常開啟的檔案。', { cause: error })
  }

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
