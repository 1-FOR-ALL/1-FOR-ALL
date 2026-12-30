# 行事曆｜前端規格調整與 API 串接準備

## 調整範圍

- 基礎分支：`dev`（`c55326e`）
- 功能分支：`feature/calendar-api-preparation`
- 程式變更限於 `src/features/calendar/`，本次包含 C01–C07；仍使用前端 Mock，不涉及正式 API、通訊管理或共用版面。
- 對應程式 Commit：`ee815c5`。

## 功能變更

| 編號 | 項目 | 調整方式 |
| --- | --- | --- |
| C01 | 全天行程 | 以開始、結束日期表示，取消固定 09:00–17:00；選取全天時隱藏時間欄位。 |
| C02 | 今日全天行程 | 當天任何時間均可建立今天的全天行程；新行程仍不得選擇已過的日期。一般定時行程保留原本時間驗證。 |
| C03 | 全天顯示 | 月曆、週／日檢視、行程詳情及 PDF 預覽統一顯示「全天」；週／日檢視獨立全天區，不占用一般時段。跨日包含結束日期。 |
| C04 | 行程說明 | 最多 2000 字，超出時顯示欄位錯誤並禁止送出。 |
| C05 | 地點 | 最多 200 字，超出時顯示欄位錯誤並禁止送出。 |
| C06 | 會議連結 | 最多 2000 字，保留 HTTP／HTTPS 格式驗證；空白欄位可不填。 |
| C07 | 管理員權限 | 管理他人行程時停用「個人」選項，頁面與 reducer 同步拒絕不合法的範圍變更；保留原本可管理的編輯／刪除權限。 |

## 資料與相容性

- 全天行程以 `allDay`、`date`、`endDate` 表示日期範圍。為相容目前的 UI 型別，新增或編輯後的全天行程將 `time` 與 `endTime` 設為空字串。
- 既有 Mock 若仍有全天時間值，顯示及日期展開仍以全天語意處理，不顯示舊工時。
- 文字先去除前後空白，再以 JavaScript 字串 `.length`（UTF-16 code unit）驗證，與後端 Zod 的長度計算一致；超限阻止送出，修正後可以重送。Emoji 可能占兩個或更多 code unit。正式串接時全天時間與空會議連結應轉為 `null`。
- 本次權限檢查僅為前端 Mock；正式串接仍須由後端驗證存取與管理權限。

## 驗證結果

| 驗證項目 | 結果 |
| --- | --- |
| TypeScript 型別檢查 | 通過 |
| `npm run lint` | 通過 |
| `npm run build -- --configLoader native` | 通過 |
| 行事曆相關 Vitest | 19/19 通過 |
| 行事曆及首頁行程資料 Vitest | 21/21 通過（含上述 19 項） |
| Git diff --check | 通過 |

本次新增 8 項回歸測試，涵蓋深夜建立今日全天、切回定時、字數邊界、無效會議連結、管理員操作限制、跨日／時間軸／詳情、PDF 預覽與 reducer 權限。

Windows 環境使用預設 Vite config loader 時遇到原生套件載入錯誤，改用 native config loader 後建置與相關測試成功，未修改 Vite 共用設定。全站測試曾出現其他模組載入錯誤並中止，尚未確認所有錯誤原因；實際瀏覽器的視覺／手動驗收尚未完成。

## 審查與手動驗收建議

- [ ] 任意時間（尤其晚上或接近午夜）新增當天全天行程，並驗證切換回定時行程。
- [ ] 確認跨日全天行程在月、週、日檢視、詳情與 PDF 預覽一致，且不干擾同日一般行程。
- [ ] 檢查三個欄位在上限及超過上限時的表現、網址格式錯誤及修正後重送。
- [ ] 管理員編輯他人的部門／全公司行程時不可改為個人；原建立者仍可變更自己的行程範圍。
- [ ] 確認原有行程通知與首頁行程顯示未回歸。

## 後續工作

C08–C23 為第二階段，將另外處理正式 API、部門與員工資料、查詢與 CRUD、權限、通知、匯出、時區與錯誤處理。本 PR 不宣稱正式 API 已串接或後端權限已驗證。

## PR #125 審查修正（2026-12-28）

- 草稿建立時固定全天預設日期及定時起訖日期；未來檢視使用所選日期，今天或過去檢視使用開啟時的當日，不受後續行事曆導覽影響。
- 分開追蹤開始、結束日期的選擇，保留手選日期及開始日帶動的結束日；切換模式時如起訖日期交錯，結束日不得早於開始日。編輯既有行程時保留原日期。
- 將全天列的 856px 最小寬度限制縮小為週檢視，日檢視沿用時間軸可用寬度。
- 依團隊 Prettier 設定格式化本次修改的 TypeScript/TSX 檔案。

新增 6 項回歸測試：審查留言的三個日期案例、手選開始日連動、既有行程日期保留、全天列最小寬度選擇器僅匹配週檢視。修正前已重現三個日期案例的失敗，修正後皆通過；行事曆及首頁行程資料 Vitest 26/26 通過，另有 1 項 Node.js CSS 選擇器測試通過（共 27 項）。

組員在先前版本合入 dev（`5ce1f28`）後回報全專案 1502 項測試、Lint、Build 及 Chrome 基本操作皆通過；此結果屬於組員測試的先前版本。本次本機全站首輪因 Windows 隔離暫存路徑發生載入錯誤；改用工作區暫存路徑及 native config loader 後，113 個測試檔、1506/1506 項測試全部通過（Happy DOM 有 iframe 警告，未造成測試失敗）。Chrome 實際窄視窗操作尚未完成，CSS 修正已透過選擇器回歸測試驗證。字數上限已與後端原始碼核對，並修正 UTF-16 長度計算及空白處理。

## 後端契約核對

後端 `F2E05_projectData` 的 `main` 已確認版本 `6b6fb89`：

- [eventSchema（第 26–40 行）](https://github.com/1-FOR-ALL/F2E05_projectData/blob/6b6fb89c78f54eb3c662d83083dedec13675e0c1/src/routes/calendar.ts#L26-L40)：說明 2000、地點 200、會議連結 2000，連結僅接受 HTTP/HTTPS；說明及地點驗證前 trim。
- [新增（第 329–333 行）](https://github.com/1-FOR-ALL/F2E05_projectData/blob/6b6fb89c78f54eb3c662d83083dedec13675e0c1/src/routes/calendar.ts#L329-L333)及[編輯（第 361–365 行）](https://github.com/1-FOR-ALL/F2E05_projectData/blob/6b6fb89c78f54eb3c662d83083dedec13675e0c1/src/routes/calendar.ts#L361-L365)均呼叫 `eventSchema.parse(req.body)`。
- [全天欄位轉換](https://github.com/1-FOR-ALL/F2E05_projectData/blob/6b6fb89c78f54eb3c662d83083dedec13675e0c1/src/routes/calendar.ts#L52-L81)與[管理員不可將他人行程改成個人行程](https://github.com/1-FOR-ALL/F2E05_projectData/blob/6b6fb89c78f54eb3c662d83083dedec13675e0c1/src/routes/calendar.ts#L372-L380)也有原始碼依據。
- [Zod 驗證失敗回傳 HTTP 400](https://github.com/1-FOR-ALL/F2E05_projectData/blob/6b6fb89c78f54eb3c662d83083dedec13675e0c1/src/middleware/errorHandler.ts#L61-L71)。

已強化字數邊界測試，覆蓋 Emoji 超限及前後空白；此處為原始碼與 Mock 前端驗證的比對，尚未呼叫正式 API。

本次最終驗證：全站 Vitest 1506/1506、行事曆與首頁資料 Vitest 26/26、Node CSS 測試 1/1、Build（native config loader）、Lint、Prettier（本機 VS Code 擴充套件版本，針對本次四個程式／測試檔案）及 Git diff --check 皆通過。未修改共用設定或進行正式 API 串接。
