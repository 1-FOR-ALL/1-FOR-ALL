## Context

側欄的通知鈴鐺（`NotificationBell`，位於 src/components/sidebar/）目前把 `src/mocks/notifications.ts` 的 3 則 mock 通知和各模組 `featureModule.useNotifications` 回報的通知合併，依時間取最新 30 筆（#37 決議），打開鈴鐺就把這 30 筆標成已讀；已讀狀態只存在記憶體，換登入者時以 `key={currentUser.id}` 重新掛載。

後端模式（`isApiEnabled()` 為真）時：

- 鈴鐺仍顯示 mock 通知，也不知道後端的已讀狀態。
- 留言板的 `ApiMessageBoardProvider` 自己讀 `GET /api/notifications?limit=100`，只取 `message_board_mentioned`，每 30 秒重讀。
- 檔案管理（`useFilesNotifications`）與行事曆（`RemoteCalendar` 的 `notices: []`）回傳空清單；文件簽核沒有通知。
- 出缺勤的通知由自己的申請資料算出，兩種模式都一樣；後端沒有出缺勤的通知類型。

後端（F2E05_projectData src/routes/notifications.ts、src/lib/notifications.ts）：

- `GET /api/notifications?unread=&type=&before=&limit=`：預設 30 筆、最多 100 筆，依 id 新到舊。每筆 `{ id, type, title, target_id, data, actor: { id, name, department, job_grade }, is_read, created_at }`。
- `PUT /api/notifications/read-all`：把目前使用者所有未讀標成已讀，回 204。
- `type` 目前有 9 種：`calendar_created`、`calendar_updated`、`calendar_added`、`calendar_removed`、`calendar_cancelled`、`approval_returned`、`approval_rejected`、`message_board_mentioned`、`file_dispatched`；新增模組只加種類，資料表不變。

本次修改的都是共用檔案（src/app/、src/components/sidebar/），依 AGENTS.md 另開只改共用檔案的 PR。

## Goals / Non-Goals

**Goals:**

- 後端模式由鈴鐺讀一次後端通知，所有模組共用同一份清單與已讀狀態。
- 模組可以依 `type` 自訂鈴鐺上的文字；沒有註冊的 `type` 也能顯示（用後端的 `title`）。
- 後端模式打開鈴鐺時把通知標成已讀並存回後端，重新整理或換裝置後狀態一致。
- 示範模式的行為與測試完全不變。

**Non-Goals:**

- 不改任何模組：留言板改用共用通知（移除 `fetchMentionNotifications` 與自己的通知重讀）、檔案管理／行事曆／文件簽核註冊 `notificationTypes`，都另開模組 PR。
- 不做點單則通知標已讀（`PUT /api/notifications/:id/read`）、「全部已讀」按鈕、點通知跳到對應頁面、往下載入更多（`before`）。
- 不用 `GET /api/notifications/unread-count`：紅點只看顯示的 30 筆，與 #37 的規則一致。
- 不做即時推播（SSE）；後端目前沒有通知的事件串流。

## Decisions

### 後端模式由鈴鐺共用讀取 GET /api/notifications

後端模式下，鈴鐺用 `authorizedRequest('/api/notifications?limit=30')` 讀取目前使用者最近 30 筆通知，轉成 `BackendNotification` 後交給各模組註冊的顯示方式。鈴鐺本身只顯示最近 30 筆，多讀沒有用處。

替代方案：每個模組各自讀 `/api/notifications?type=...`。會重複發請求，各模組的已讀狀態也不一致（issue #147 指出的問題），不採用。

### 模組以 notificationTypes 依 type 註冊顯示方式

`FeatureModule` 新增選用欄位 `notificationTypes?: Record<string, (notice: BackendNotification) => NotificationDisplay | null>`，key 是後端的 `type`。函式回傳 `{ title, detail?, message? }`；回傳 `null` 或拋錯時改用後端的 `title`，不讓一則資料擋掉整份清單。多個模組註冊同一個 `type` 時採用排序較後的模組，並在開發模式下警告（與 `mergeModuleRoutes` 的規則相同）。沒有任何模組註冊的 `type` 直接以後端 `title` 為標題。

替代方案：鈴鐺只顯示後端 `title`。後端的 `title` 是事件、檔案或留言的名稱，沒有「誰做了什麼」，不採用；但仍作為沒註冊時的預設。

### 打開鈴鐺時呼叫 read-all

後端模式打開鈴鐺時，若顯示的 30 筆裡有後端未讀通知，先把本頁的這些通知標成已讀（紅點立即熄滅），再呼叫 `PUT /api/notifications/read-all`。不論成功或失敗，結束後都重讀一次；失敗時重讀到的未讀會讓紅點重新出現，不另外顯示錯誤。送出 read-all 時取消進行中的讀取，避免較早送出、還沒讀到已讀結果的回應把紅點點回來。

替代方案：對顯示的每則未讀呼叫 `PUT /:id/read`（最多 30 個請求），可以避免標到沒看過的通知，但請求數多；使用者選擇以 read-all 讓操作與示範模式一致，不採用。

### 後端通知的重讀時機

登入後立即讀取；分頁可見時每 30 秒重讀（與留言板的 `TICK_MS` 相同）；分頁從背景切回可見時立即重讀；打開鈴鐺時重讀。分頁在背景時跳過定時重讀。同一時間只保留最新的一次讀取：開始新讀取時以 `AbortController` 取消舊的。換登入者時鈴鐺依 `key={currentUser.id}` 重新掛載，卸載時取消進行中的請求，前一位的回應不會寫進新登入者的畫面。

### 讀取失敗時保留上一次的清單

讀取失敗（網路、5xx、回應不是陣列）時保留上一次成功的清單；一次都沒讀成功時，通知清單顯示「目前讀不到通知，稍後會自動重試」。401 由共用的 `authorizedRequest` 通知登出，鈴鐺不另外處理。格式不正確的單筆項目（缺 `id`、`type`、`title`、`created_at`）略過。

### 後端模式不再顯示 mock 通知、仍合併模組通知

後端模式不顯示 `mockNotifications`。各模組 `useNotifications` 回報的通知在兩種模式都照常合併（出缺勤在後端模式仍由自己的資料產生通知），已讀狀態與現在一樣只存在記憶體。示範模式不讀取後端，行為與現在相同。

## Implementation Contract

**Behavior**

- 示範模式：鈴鐺內容、排序、30 筆上限、打開即標已讀，與修改前相同；現有 NotificationBell.test.tsx 不需改斷言即通過。
- 後端模式：鈴鐺顯示「後端通知＋模組 `useNotifications` 通知」依時間新到舊的前 30 筆，不含 mock。後端通知的已讀依 `is_read`；紅點在這 30 筆裡有任何未讀時顯示。
- 後端模式打開鈴鐺：顯示的後端通知有未讀時送出一次 `PUT /api/notifications/read-all`，沒有未讀時不送；兩種情況都重讀清單。

**Interface / data shape**（src/app/featureModules.ts）

```ts
export interface BackendNotification {
  id: string              // 後端 id 轉成字串
  type: string
  title: string
  targetId: string | null
  data: Record<string, unknown> // 不是物件時為 {}
  actor: { id: string; name: string; department: string | null; jobGrade: string | null } | null
  isRead: boolean
  createdAt: string       // ISO 時間
}
export type NotificationDisplay = Pick<FeatureNotification, 'title' | 'detail' | 'message'>
// FeatureModule 新增：
notificationTypes?: Record<string, (notice: BackendNotification) => NotificationDisplay | null>
```

鈴鐺內部的後端通知 id 為 `api:<id>`，與 `mock:`、`module:<模組>:` 不衝突。後端通知的 `time` 用 `createdAt`。

**Failure modes**

- 讀取失敗：保留上一次清單；從未成功時清單顯示「目前讀不到通知，稍後會自動重試」，紅點不顯示（除非模組通知有未讀）。
- read-all 失敗：不顯示錯誤，之後的重讀以後端狀態為準。
- 模組顯示函式回傳 `null` 或拋錯：改用後端 `title`。

**Acceptance criteria**

- 新增 src/components/sidebar/ 的後端通知測試（mock `isApiEnabled`、`authorizedRequest`，假計時器），涵蓋 notification-bell spec 的每個後端模式 scenario。
- `npm test`、`npm run lint`、`npm run build` 通過。
- 本機接真實後端（e016 收到一則 `file_dispatched` 或 `calendar_added`）確認鈴鐺顯示、打開後紅點熄滅、重新整理後仍是已讀。

**Scope boundaries**

- In scope：src/app/featureModules.ts 的型別與 `notificationTypes` 合併、src/components/sidebar/ 的鈴鐺與後端讀取、docs/conventions/module-guide.md 的說明、notification-bell spec。
- Out of scope：src/features/ 底下任何模組的修改、後端修改、單則已讀、跳頁、載入更多、unread-count、SSE。

## Risks / Trade-offs

- [read-all 會把上次讀取後才產生、使用者還沒看到的通知也標成已讀] → 影響範圍是最後一次讀取（最多 30 秒前）到打開鈴鐺之間新增的通知；打開時會重讀，但重讀和 read-all 同時發生，無法完全避免。記錄為已知限制，若之後有人在意再改成逐則 `PUT /:id/read`。
- [這個 PR 合併後、留言板模組 PR 合併前，後端模式的提及通知會出現兩次（留言板自己讀的一則、共用讀的一則）] → 這個 PR 合併後立刻開留言板模組 PR；兩者都合併進 dev 後才發布到 main。
- [read-all 也會標掉 30 筆以外的舊未讀] → 鈴鐺本來就看不到 30 筆以外的通知，與示範模式「只看 30 筆」的規則一致，接受。
- [每 30 秒一個請求] → 分頁在背景時暫停；與留言板目前的頻率相同，留言板改用共用通知後總請求數反而減少。
