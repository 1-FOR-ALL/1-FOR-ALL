const timeZone = 'Asia/Taipei'

export const messageDay = new Intl.DateTimeFormat('zh-TW', { dateStyle: 'short', timeZone })
export const messageMonthDay = new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric', timeZone })
export const messageTime = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone })
