## Why

串接模式尚未顯示邀請未讀，依目前畫面匯出會漏掉其他日期。

## What Changes

開啟行程時逐筆核銷該行程未讀邀請與更新。用選定起訖重新查詢後提供 A4 預覽。

## Capabilities

### New Capabilities

- `calendar-inbox-export`: 登入者的通知狀態及區間列印。

### Modified Capabilities

- `calendar-api`: 開放完整查詢後的匯出。

## Impact

限 src/features/calendar，使用既有 /api/notifications 與 /api/calendar/events。
