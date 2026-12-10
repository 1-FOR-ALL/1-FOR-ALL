import { userNames } from './format'
import { splitMentions } from './mentions'

/** 顯示內文或回覆：「@姓名」以醒目樣式標示，其餘照純文字（不解析 HTML） */
export function MentionText({ text }: { text: string }) {
  return (
    <>
      {splitMentions(text, userNames).map((part, index) =>
        part.type === 'mention' ? (
          <span key={index} className="rounded bg-teal-50 px-0.5 font-bold text-teal-800">
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </>
  )
}
