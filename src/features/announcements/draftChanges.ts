import { departmentLabels } from '../../types'
import type { AnnouncementFormValues } from './validation'

export interface DraftChange {
  label: string
  text: string
}

const time = (value: string) => value.replace('T', ' ') || '（未填）'

/** 草稿裡使用者自己改過的欄位（和當初根據的原始值不同的）；沒改過的欄位是後端的原文，不列出 */
export function draftChanges(values: AnnouncementFormValues, base: AnnouncementFormValues): DraftChange[] {
  const changes: DraftChange[] = []
  if (values.title !== base.title) changes.push({ label: '標題', text: values.title })
  if (values.scope !== base.scope || (values.scope === 'department' && values.department_id !== base.department_id)) {
    const text = values.scope === 'company' ? '全公司' : values.department_id ? departmentLabels[values.department_id] : '部門（未選）'
    changes.push({ label: '公告範圍', text })
  }
  if (values.publish_mode !== base.publish_mode || values.publish_at !== base.publish_at) {
    changes.push({ label: '發布時間', text: values.publish_mode === 'now' ? '立即發布' : time(values.publish_at) })
  }
  if (values.expire_at !== base.expire_at) changes.push({ label: '下架時間', text: time(values.expire_at) })
  if (values.is_pinned !== base.is_pinned) changes.push({ label: '置頂', text: values.is_pinned ? '是' : '否' })
  if (values.content !== base.content) changes.push({ label: '內文', text: values.content })
  return changes
}
