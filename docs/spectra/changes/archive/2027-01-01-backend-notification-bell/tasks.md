## 1. 型別與模組註冊

- [x] 1.1 在 src/app/featureModules.ts 匯出 `BackendNotification`、`NotificationDisplay`，`FeatureModule` 新增選用欄位 `notificationTypes`，並匯出依模組排序合併後的「type → 顯示函式」對照（實作「模組以 notificationTypes 依 type 註冊顯示方式」；滿足 Modules register display text by notification type 的同 type 衝突規則：排序較後的模組勝出、開發模式警告）；verification: 新增 featureModules 合併函式的單元測試（兩個模組註冊同一 type 時採用後者並呼叫 console.warn），`npm test` 通過。

## 2. 後端通知讀取

- [x] 2.1 [after: 1.1] 在 src/components/sidebar/ 新增後端通知讀取：`authorizedRequest('/api/notifications?limit=30')` 轉成 `BackendNotification`（id 轉字串、`data` 非物件時為 `{}`、略過缺 `id`／`type`／`title`／有效 `created_at` 的項目，回應不是陣列視為失敗），再依 `notificationTypes` 產生鈴鐺項目（回傳 `null` 或拋錯時用後端 `title`）；實作「後端模式由鈴鐺共用讀取 GET /api/notifications」與 Backend mode reads notifications once for all modules 的轉換規則；verification: 轉換函式的單元測試涵蓋 spec 的 Malformed item is skipped、Registered type uses the module's text、Unregistered or failing type falls back to the backend title。
- [x] 2.2 [after: 2.1] 新增後端通知的 hook：掛載時讀取、分頁可見時每 30 秒重讀、背景時跳過、切回可見時立即重讀、提供給打開鈴鐺時呼叫的重讀；新讀取以 `AbortController` 取消舊讀取，卸載時取消（實作「後端通知的重讀時機」、Backend notifications refresh timing）；讀取失敗保留上一次清單，從未成功時回報讀不到（實作「讀取失敗時保留上一次的清單」、Backend read failure keeps the last list）；verification: hook 的 DOM 測試（假計時器、mock `authorizedRequest`）涵蓋 Timed refresh only while visible、Returning to the page refreshes、Failure after success keeps the list。
- [x] 2.3 [after: 2.2] 在同一個 hook 實作「打開鈴鐺時呼叫 read-all」：顯示的後端通知有未讀時先在本頁標成已讀、取消進行中的讀取、送出一次 `PUT /api/notifications/read-all`，結束後（成功或失敗）重讀；沒有未讀時只重讀（Backend read state and red dot）；verification: DOM 測試涵蓋 Opening the bell marks backend notifications read、Nothing unread sends no read-all、Failed read-all restores the backend state、Earlier read does not undo read-all。

## 3. 鈴鐺整合

- [x] 3.1 [after: 2.3] 修改 src/components/sidebar/NotificationBell.tsx：後端模式不顯示 mock、合併後端通知（id `api:<id>`、時間 `createdAt`、已讀依 `isRead`）與模組 `useNotifications` 通知，取最新 30 筆；紅點看這 30 筆；打開鈴鐺時呼叫 2.3 的動作；從未讀成功時清單顯示「目前讀不到通知，稍後會自動重試」（實作「後端模式不再顯示 mock 通知、仍合併模組通知」）；示範模式不送任何 `/api/notifications` 請求，維持 Demo mode bell content is unchanged；verification: 現有 NotificationBell.test.tsx 不改斷言即通過，新增後端模式的鈴鐺 DOM 測試涵蓋 Backend notifications replace the mock、Module notifications still appear in backend mode、Demo mode shows mock and module items without requests、First read fails、Switching user discards the previous user's response。
- [x] 3.2 [after: 3.1] 在 docs/conventions/module-guide.md 說明 `notificationTypes` 的用法（key 是後端 type、回傳 `{ title, detail?, message? }`、沒註冊時顯示後端 title、示範模式仍用 `useNotifications`）並附一個 `file_dispatched` 範例；verification: 文件內容檢查，範例的型別與 1.1 匯出的型別一致。
- [x] 3.3 [after: 3.2] 跑完整檢查：`npm test`、`npm run lint`、`npm run build`、`npx prettier --no-semi --single-quote --print-width 140 --check` 改動的檔案；verification: 四項都通過，結果記在 PR 說明。

## 4. 使用者驗收

- [x] 4.1 [after: 3.3] 使用者在本機接真實後端（例如 e014 派發檔案或邀請 e016 參加行程後，用 e016 登入）確認：鈴鐺顯示該則後端通知（後端 title）、沒有 mock 通知、紅點亮；打開鈴鐺後紅點熄滅，重新整理頁面仍是已讀；verification: 使用者回報上述四點都符合。
  - 驗收紀錄（2027-01-01，Edge 接真實後端，e016）：後端通知的四點都符合，打開時只送一次 read-all，後端未讀數變 0。出缺勤模組通知（已讀只存在記憶體）在較晚載入或重新整理後仍為未讀、會讓紅點重亮，與修改前相同、不在本次範圍，使用者接受並另行追蹤。
