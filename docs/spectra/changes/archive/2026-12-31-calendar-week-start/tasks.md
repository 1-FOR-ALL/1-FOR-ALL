## 1. 行事曆日期

- [x] 1.1 Monday-first calendar grids：共用週一起日並驗證跨月、跨年、台北午夜及欄位標題。
- [x] 1.2 [after: 1.1] 驗證行事曆、首頁測試、建置及 lint。
- [x] 1.3 [after: 1.2] #175 台北時間預填與驗證須通過紐約夏令時間跳時、台北與 UTC 測試。
驗收紀錄（1.3）：cc6980c 修正前紐約預填 03:30，修正後台北 02:10 預填 02:30 至 03:00。02:00 被擋，03:00 可送出。America/New_York、Asia/Taipei、UTC 行事曆及首頁實測各 94 項通過，包含 23:45 跨日與全天切換。建置與 lint 通過。

## 2. 合併後驗收

- [x] 2.1 [after: 1.3] Taipei event time（台北日期與時間）：#175 合併後於 dev 以 America/New_York 跑 calendarRules.dom.test.tsx，記錄提交及結果，確認台北 02:10 預填 02:30、拒絕 02:00 並接受 03:00。

驗收紀錄（2.1）：dev 8a6a342 包含 #175 合併提交 9d45d59。America/New_York 執行 npx vitest run src/features/calendar/calendarRules.dom.test.tsx，15 項全數通過。台北 02:10 預填 02:30，02:00 被拒絕，03:00 可送出。

### 2.1 複驗方式

在前端專案根目錄開啟新的 PowerShell 視窗，先執行前兩行，確認 Node 顯示 `America/New_York` 後再執行第三行。測完關閉該視窗即可。

```powershell
$env:TZ = 'America/New_York'
node -p "Intl.DateTimeFormat().resolvedOptions().timeZone"
npx vitest run src/features/calendar/calendarRules.dom.test.tsx
```
