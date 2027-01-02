## Why

後端模式（設定了 `VITE_API_BASE_URL`）的通知鈴鐺仍然顯示 `src/mocks/notifications.ts` 寫死的 3 則通知，已讀狀態只存在記憶體；後端已經用一張表存所有模組的通知（`GET /api/notifications`），檔案派發、行事曆、文件簽核、留言板提及的通知送到後端後，鈴鐺卻看不到（issue #147）。如果每個模組各自讀、各自標已讀，會重複發請求，已讀狀態也會不一致，所以改由共用的鈴鐺讀一次。

## What Changes

- 後端模式下，鈴鐺由共用的地方讀取 `GET /api/notifications`（最近 30 筆），依後端的 `is_read` 顯示紅點與已讀狀態；不再顯示 mock 通知。
- `FeatureModule` 新增選用欄位 `notificationTypes`：模組依後端通知的 `type` 決定鈴鐺上的標題、detail、message；沒有模組註冊的 `type` 直接顯示後端的 `title`，認不得格式的項目略過。
- 後端模式打開鈴鐺時，若顯示的通知裡有未讀，呼叫 `PUT /api/notifications/read-all` 全部標成已讀（操作與示範模式「打開就把看得到的標成已讀」一致）。
- 後端模式的重讀時機：登入後立即、分頁可見時每 30 秒、切回分頁時立即、打開鈴鐺時；換登入者時重新開始，丟棄前一位的回應。
- 讀取失敗時保留上一次的清單；從未讀成功時，通知清單顯示讀不到的提示。
- 各模組的 `useNotifications` 在兩種模式都照常合併顯示（例如出缺勤在後端模式仍由自己的資料產生通知）；示範模式的行為完全不變。

## Non-Goals (optional)

（寫在 design.md 的 Goals / Non-Goals。）

## Capabilities

### New Capabilities

- `notification-bell`: 側欄通知鈴鐺的顯示、已讀與重讀規則，包含示範模式（模組 `useNotifications` 與 mock）與後端模式（`GET /api/notifications`、模組依 type 註冊顯示方式、`read-all`）。

### Modified Capabilities

（無）

## Impact

- 共用檔案（需另開共用 PR）：src/components/sidebar/NotificationBell.tsx、src/app/featureModules.ts，以及在 src/components/sidebar/ 新增後端通知的讀取程式與測試。
- 後端 API：`GET /api/notifications?limit=30`、`PUT /api/notifications/read-all`（F2E05_projectData src/routes/notifications.ts），不需要後端修改。
- 之後的模組 PR（不在本次範圍）：留言板改用共用通知並移除 src/features/message-board/api.ts 的 `fetchMentionNotifications`；檔案管理、行事曆、文件簽核註冊各自 type 的顯示方式。
- 文件：docs/conventions/module-guide.md 補上 `notificationTypes` 的說明。
