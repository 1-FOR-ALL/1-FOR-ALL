export const messageMaxLength = 5000
export const groupNameMaxLength = 20

// 與送出時的 trim 一致，只計算實際儲存的 Unicode code points。
export function characterCount(value: string) {
  return Array.from(value.trim()).length
}

export function messageLengthError(value: string) {
  return characterCount(value) > messageMaxLength ? `訊息最多 ${messageMaxLength} 字` : undefined
}

export function groupNameLengthError(value: string) {
  return characterCount(value) > groupNameMaxLength ? `群組名稱最多 ${groupNameMaxLength} 字` : undefined
}
