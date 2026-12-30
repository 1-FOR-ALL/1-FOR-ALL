import { authorizedRequest, reportRejectedToken } from '../../auth/authApi'
import { readApiSession } from '../../auth/apiSession'
import { apiBaseUrl, ApiError, API_TIMEOUT_MS } from '../../lib/api/client'
import type { Proof } from './model'

export interface Attachment {
  id: string
  file_name: string
}

export function sameAttachments(previous: Attachment[], current: Attachment[]) {
  return previous.length === current.length && previous.every((file) =>
    current.some((item) => item.id === file.id && item.file_name === file.file_name),
  )
}

const pathFor = (id:string) => '/api/leaves/' + encodeURIComponent(id) + '/attachments'

export function listAttachments(id:string) {
  return authorizedRequest<Attachment[]>(pathFor(id))
}

export async function downloadAttachment(id:string, attachmentId:string) {
  const {url} = await authorizedRequest<{url:string}>(pathFor(id)+'/'+encodeURIComponent(attachmentId)+'/download')
  if (new URL(url).protocol !== 'https:') throw new Error('附件網址格式有誤。')
  return url
}

// 此端點接收 multipart。保留瀏覽器產生的分隔符，並沿用登入頁的記憶體憑證與 401 通知。
export async function uploadProof(id:string, proof:Proof, employeeId:number) {
  const base = apiBaseUrl()
  const session = readApiSession()
  if (!base || !session || session.user.id !== employeeId) throw new ApiError(401,'登入狀態已變更，請重新登入。')
  const bytes = Uint8Array.from(atob(proof.data), char=>char.charCodeAt(0))
  const body = new FormData()
  body.append('file',new Blob([bytes],{type:proof.type}),proof.name)
  const response = await fetch(base+pathFor(id),{
    method:'POST',body, headers:{Authorization:'Bearer '+session.token}, signal:AbortSignal.timeout(API_TIMEOUT_MS),
  })
  if (response.status===401) reportRejectedToken(session.token)
  if(!response.ok) {
    const result=await response.json().catch(()=>null)
    throw new ApiError(response.status,result?.message ?? '無法上傳附件。')
  }
}
