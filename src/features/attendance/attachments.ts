import { authorizedRequest } from '../../auth/authApi'
import { readApiSession } from '../../auth/apiSession'
import { ApiError } from '../../lib/api/client'
import type { Proof } from './model'

export interface Attachment {
  id: string
  file_name: string
}

export function sameAttachments(previous: Attachment[], current: Attachment[]) {
  return (
    previous.length === current.length &&
    previous.every((file) => current.some((item) => item.id === file.id && item.file_name === file.file_name))
  )
}

const pathFor = (id: string) => '/api/leaves/' + encodeURIComponent(id) + '/attachments'

export function listAttachments(id: string) {
  return authorizedRequest<Attachment[]>(pathFor(id))
}

export async function downloadAttachment(id: string, attachmentId: string) {
  const { url } = await authorizedRequest<{ url: string }>(pathFor(id) + '/' + encodeURIComponent(attachmentId) + '/download')
  if (new URL(url).protocol !== 'https:') throw new Error('附件網址格式有誤。')
  return url
}

function checkOwner(employeeId: number) {
  if (readApiSession()?.user.id !== employeeId) throw new ApiError(401, '登入狀態已變更，請重新登入。')
}

export async function uploadProof(id: string, proof: Proof, employeeId: number) {
  checkOwner(employeeId)
  const bytes = Uint8Array.from(atob(proof.data), (char) => char.charCodeAt(0))
  const body = new FormData()
  body.append('file', new Blob([bytes], { type: proof.type }), proof.name)
  await authorizedRequest(pathFor(id), { method: 'POST', body })
}

export async function removeAttachment(id: string, attachmentId: string, employeeId: number) {
  checkOwner(employeeId)
  await authorizedRequest(pathFor(id) + '/' + encodeURIComponent(attachmentId), { method: 'DELETE' })
}
