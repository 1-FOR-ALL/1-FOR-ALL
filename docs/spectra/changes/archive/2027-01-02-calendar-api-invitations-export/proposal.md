## Why

串接模式尚未顯示邀請未讀，依目前畫面匯出會漏掉其他日期。

## What Changes

開啟行程時逐筆核銷該行程未讀邀請與更新。用選定起訖重新查詢後提供 A4 預覽。

API 模式下，登入者切換行事曆日期區間或視窗重新取得焦點時更新紅點。公司行程及部門邀請依後端實際通知呈現，個人行程沿用既有權限。示範模式保留本機流程。

預覽保留開啟時的分類，日檢視使用全部可見行程。查詢失敗可重試，成功後透過瀏覽器列印或另存 PDF。

## Capabilities

### New Capabilities

- `calendar-inbox-export`: 登入者的通知狀態及區間列印。

### Modified Capabilities

- `calendar-api`: 開放完整查詢後的匯出。

## Impact

限 src/features/calendar，使用既有 /api/notifications 與 /api/calendar/events。


`CalendarProvider.tsx` 與 `useRemoteInvitations.ts` 管理登入者的未讀狀態，`CalendarPage.tsx` 負責開啟行程與分類篩選，`calendarApi.ts` 和 `components/CalendarExport.tsx` 負責區間查詢與預覽。
