import type { BackendNotification, NotificationDisplay } from '../../app/featureModules'

/**
 * 後端模式的鈴鐺通知：審核者退回或駁回申請、並勾選通知申請人時，後端寫入 approval_returned／approval_rejected。
 * 共用鈴鐺讀取 GET /api/notifications，這裡只決定文字（由 featureModule.notificationTypes 註冊）。
 * 後端的 title 是申請主旨，data.number 是單號，data.comment 是退回意見或駁回原因。示範模式沒有簽核通知。
 */
function formatReviewNotification(notice: BackendNotification, verb: '退回' | '駁回', commentLabel: string): NotificationDisplay {
  const { number, comment } = notice.data
  const text = typeof comment === 'string' ? comment.trim() : ''
  return {
    title: `${notice.actor?.name ?? '有人'} ${verb}了你的申請「${notice.title}」`,
    detail: typeof number === 'string' && number !== '' ? `文件簽核｜${number}` : '文件簽核',
    ...(text !== '' && { message: `${commentLabel}：${text}` }),
  }
}

export const formatReturnedNotification = (notice: BackendNotification) => formatReviewNotification(notice, '退回', '退回意見')

export const formatRejectedNotification = (notice: BackendNotification) => formatReviewNotification(notice, '駁回', '駁回原因')
