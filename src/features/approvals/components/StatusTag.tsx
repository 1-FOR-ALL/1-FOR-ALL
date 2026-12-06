import { StatusTag as SharedStatusTag } from '../../../components/ui/StatusTag'
import type { ApprovalRequest } from '../domain/types'
import { statusTagContent, toneToTagType, type TagContent } from './statusTagContent'

/** 以簽核色系顯示共用「狀態標籤」 */
export function Tag({ label, tone }: TagContent) {
  return <SharedStatusTag type={toneToTagType[tone]}>{label}</SharedStatusTag>
}

/** 全部簽核頁面共用的狀態標籤 */
export function StatusTag({
  request,
  viewerId,
  showStage,
}: {
  request: ApprovalRequest
  viewerId: number
  showStage?: boolean
}) {
  return <Tag {...statusTagContent(request, viewerId, showStage)} />
}
