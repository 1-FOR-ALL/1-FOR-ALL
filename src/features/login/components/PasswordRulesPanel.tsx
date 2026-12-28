import { passwordRuleList, passwordRules } from '../validation'

/**
 * 密碼規則：未輸入顯示 •，輸入後符合 ✓、不符合紅色 ✕。
 * historyUnknown 為 true 時讀不到密碼紀錄，「不可與前 3 次密碼相同」先顯示 •；只看目前輸入的規則照常更新。
 * historyLabel：取代「不可與前 3 次密碼相同」的文字（改用後端 API 時只比對目前密碼）
 */
export function PasswordRulesPanel({
  password,
  history,
  historyUnknown = false,
  historyLabel,
}: {
  password: string
  history: string[]
  historyUnknown?: boolean
  historyLabel?: string
}) {
  const result = passwordRules(password, history)
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-paper-soft p-4">
      <h2 className="text-[12px] leading-4 font-bold text-ink">密碼規則</h2>
      <ul className="flex flex-col text-[13px] leading-7 text-ink-2">
        {passwordRuleList(historyLabel).map((rule) => {
          const state = password === '' || (historyUnknown && rule.id === 'history') ? 'neutral' : result[rule.id] ? 'met' : 'unmet'
          return (
            <li
              key={rule.id}
              data-rule={rule.id}
              data-state={state}
              className={`flex items-center gap-2 ${state === 'unmet' ? 'font-bold text-warning' : ''}`}
            >
              <span aria-hidden="true" className="w-3 text-center">
                {state === 'neutral' ? '•' : state === 'met' ? '✓' : '✕'}
              </span>
              {rule.label}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
