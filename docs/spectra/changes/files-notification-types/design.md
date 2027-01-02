## Context

#191 讓後端模式的鈴鐺統一讀取 `GET /api/notifications`，模組以 `featureModule.notificationTypes` 依 `type` 決定顯示文字；沒註冊的 type 顯示後端 `title`。後端的 `file_dispatched`（F2E05_projectData src/routes/files.ts）每位收件人一筆：`title` 為第一個來源檔案的檔名加副檔名，`data.count` 為這次派發的檔案數，`target_id` 為收件人拿到的第一份副本 id，`actor` 為派發者。

示範模式的派發通知由 `dispatchNotifications`（src/features/files/store/notifications.ts）產生：標題「<派發者> 派發了 <N> 個檔案給你」、detail「檔案管理｜個人檔案區」、message 為全部檔名以「、」連接。

## Goals / Non-Goals

**Goals:**

- 後端模式的鈴鐺以和示範模式相同的格式顯示檔案派發通知。

**Non-Goals:**

- 不列出全部檔名：後端通知只有第一個檔名與數量，不另外查詢檔案。
- 不做點通知跳到檔案、不改共用鈴鐺、不改後端。

## Decisions

### 後端模式的鈴鐺顯示檔案派發通知

**Supersedes**: files-api / 鈴鐺在後端模式不顯示檔案派發通知

原本的決定是等 #147 決定共用做法後再顯示；#191 已提供共用讀取與 `notificationTypes`，因此改為顯示。後端模式的 `useFilesNotifications` 仍回傳空陣列（避免同一則出現兩次），顯示完全交給 `notificationTypes.file_dispatched`。

### file_dispatched 的顯示格式

`formatDispatchNotification(notice)`：

- title：`${notice.actor?.name ?? '有人'} 派發了 ${count} 個檔案給你`，`count` 取 `data.count`，不是正整數時用 1。
- detail：`檔案管理｜個人檔案區`。
- message：`count` 為 1 時是 `notice.title`；大於 1 時是 `${notice.title} 等 ${count} 個檔案`。

替代方案：message 另外呼叫檔案 API 取全部檔名。會在鈴鐺每次重讀時多發請求，不採用。

## Implementation Contract

- Behavior：後端模式下，`file_dispatched` 通知在鈴鐺顯示上述標題、detail、message；示範模式不變。
- Interface：`src/features/files/store/notifications.ts` 匯出 `formatDispatchNotification(notice: BackendNotification): NotificationDisplay`；`featureModule.notificationTypes = { file_dispatched: formatDispatchNotification }`。
- Failure modes：`actor` 為 null 時派發者顯示「有人」；`data.count` 缺少、非數字、非正整數時當成 1。
- Acceptance：單元測試涵蓋一個檔案、多個檔案、缺 actor、壞 count；module 註冊的測試確認 `featureModule.notificationTypes.file_dispatched` 是該函式；`npm test`、`npm run lint`、`npm run build` 通過。
- Scope：只改 src/features/files/ 與 file-backend 規格；不改共用檔案、後端。

## Risks / Trade-offs

- [多個檔案時只看得到第一個檔名] → 以「等 N 個檔案」標示，點進個人檔案區可看到全部。
