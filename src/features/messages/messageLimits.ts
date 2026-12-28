export const messageMaxLength = 5000
export const groupNameMaxLength = 20

// Count Unicode code points so supplementary characters (such as emoji) count once.
export function characterCount(value: string) {
  return Array.from(value).length
}

export function messageLengthError(value: string) {
  return characterCount(value) > messageMaxLength ? `訊息最多 ${messageMaxLength} 字` : undefined
}

export function groupNameLengthError(value: string) {
  return characterCount(value) > groupNameMaxLength ? `群組名稱最多 ${groupNameMaxLength} 字` : undefined
}
