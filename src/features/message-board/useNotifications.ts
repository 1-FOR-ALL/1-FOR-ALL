import { useMemo } from 'react'
import type { FeatureNotification } from '../../app/featureModules'
import { useCurrentUser } from '../../auth/currentUserContext'
import { scopeLabel, userName } from './format'
import { useLegacyMessageBoard } from './messageBoardContext'
import { canSeePost, mentionEvents } from './selectors'

/** 通知內文預覽最多幾個字 */
const PREVIEW_LENGTH = 60

function preview(text: string): string {
  const chars = [...text.replace(/\s+/g, ' ').trim()]
  return chars.length > PREVIEW_LENGTH ? `${chars.slice(0, PREVIEW_LENGTH).join('')}…` : chars.join('')
}

/**
 * 鈴鐺通知：別人在目前使用者看得到的留言內文或回覆中「@姓名」提及他時，各一則。
 * id＝留言 id＋回覆 id（內文用 body），同一次提及的 id 固定；刪掉留言、回覆或提及文字後通知跟著消失。
 */
export function useMessageBoardNotifications(): readonly FeatureNotification[] {
  const { currentUser } = useCurrentUser()
  const { posts } = useLegacyMessageBoard()
  return useMemo(
    () =>
      posts
        .filter((post) => canSeePost(currentUser, post))
        .flatMap((post) =>
          mentionEvents(post, currentUser).map((event) => {
            const reply = event.replyId ? post.replies.find((item) => item.id === event.replyId) : undefined
            return {
              id: `${post.id}:${event.replyId ?? 'body'}`,
              title: `${userName(event.by)} 在${reply ? '回覆' : '留言'}中提及了你`,
              detail: `${scopeLabel(post.scope)}｜${post.title}`,
              message: preview(reply ? reply.body : post.body),
              time: event.at,
            }
          }),
        ),
    [posts, currentUser],
  )
}
