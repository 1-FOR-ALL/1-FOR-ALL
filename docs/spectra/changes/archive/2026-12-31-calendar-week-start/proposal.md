## Why

月曆週日開頭，週檢視週一開頭，切換時同一天換欄。

紐約進入夏令時間時，本機時鐘會跳過凌晨兩點。若以本機日期重建台北時間，示範模式會把可用時段推遲一小時，並誤擋尚未開始的行程。

## What Changes

統一週一起始，驗證台北跨日與日期標籤。

新增行程以台北時間預填下一個半小時，送出時依台北時區判定是否已過期。

## Capabilities

### New Capabilities

- `calendar-week-start`: 月週格線與台北日期一致性。

### Modified Capabilities

無。

## Impact

行事曆的 calendarDates.ts、CalendarEventForm.tsx、CalendarPage.tsx 和 CalendarProvider.tsx 共用台北時鐘。calendarRules.dom.test.tsx 與 weekStart.test.ts 驗證跳時和跨日。首頁 entryPoints.dom.test.tsx 固定三地同日的測試時間，沿用後端查詢契約。
