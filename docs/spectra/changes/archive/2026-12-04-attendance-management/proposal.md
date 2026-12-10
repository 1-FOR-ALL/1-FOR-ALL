## Why

目前從 EIP 側欄開啟出缺勤管理只會看到佔位頁，員工無法試用線框中的申請與審核流程。可操作的前端原型能讓團隊確認，送出申請或完成審核後，員工與主管畫面顯示的結果一致。

## What Changes

- 在現有的 `/attendance` 入口新增員工出缺勤首頁，提供每月摘要、分頁紀錄與待審核申請清單。
- 支援填寫請假起訖時間並選擇是否附上證明。缺上班或下班打卡時，可從符合條件的出勤紀錄開啟補登表單。
- 讓主管查看待審核清單、申請詳情與審核紀錄，並在核准或駁回前確認操作。核准後更新員工的出勤紀錄，並讓申請人看到審核結果。
- 將示範申請與審核結果保存在同一個瀏覽器，切換角色或重新整理後仍可查看。

## Capabilities

### New Capabilities

- `attendance-management`: 員工出勤紀錄與申請、主管審核，以及前端原型中的審核結果同步。

### Modified Capabilities

## Impact

- `src/router.tsx` 將現有選單路徑接到 `src/features/attendance/` 下的出缺勤功能。
- 原型沿用現有共用版面、模擬使用者與開發用角色切換工具，示範資料儲存在瀏覽器本機。
- [Penpot「出缺勤管理 Wireframe V2」](https://design.penpot.app/?screen=workspace&team-id=51f2d744-23b9-8138-8008-eee2cadf0426&project-id=51f2d744-23b9-8138-8008-eee2cadffec5&file-id=5b5434ad-cdfe-80c3-8009-09ddfdafa172&page-id=cf924903-cff3-81f4-8008-fc00ef0e127a) 提供驗收用的參考畫面、視覺樣式與互動流程。
