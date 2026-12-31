import { splitMentions } from './mentions'

/**
 * 顯示內文或回覆：names 裡的「@姓名」以醒目樣式標示，其餘照純文字（不解析 HTML）。
 * names 由資料層決定：示範模式是所有示範人員，後端模式是後端認定被提及的人。
 */
export function MentionText({ text, names }: { text: string; names: string[] }) {
  return (
    <>
      {splitMentions(text, names).map((part, index) =>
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
