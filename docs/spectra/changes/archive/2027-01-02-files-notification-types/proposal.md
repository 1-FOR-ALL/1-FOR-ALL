## Why

#191（#147）之後，後端模式的鈴鐺統一讀取 `GET /api/notifications`，但檔案管理還沒註冊 `file_dispatched` 的顯示方式，鈴鐺只顯示後端的 `title`（第一個檔案的檔名），看不出是誰派發、派發了幾個檔案。示範模式則顯示「某某 派發了 N 個檔案給你」。

## What Changes

- 檔案管理在 `featureModule` 註冊 `notificationTypes.file_dispatched`：標題「<派發者> 派發了 <N> 個檔案給你」、detail「檔案管理｜個人檔案區」、message 為檔名（多個檔案時「<第一個檔名> 等 <N> 個檔案」），與示範模式一致。
- 修改 file-backend 規格：移除「後端模式鈴鐺不顯示檔案派發通知」，改為依上述格式顯示（由共用鈴鐺讀取，模組不自己讀）。
- 示範模式不變；後端模式的 `useFilesNotifications` 仍回傳空陣列，避免重複。

## Non-Goals (optional)

（寫在 design.md。）

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `file-backend`: 後端模式的鈴鐺改為顯示檔案派發通知，文字由檔案管理依 `file_dispatched` 產生。

## Impact

- 程式：src/features/files/module.tsx、src/features/files/store/notifications.ts（新增 `file_dispatched` 顯示函式）與測試。
- 不改共用檔案；依賴已合併的 #191 提供的 `notificationTypes`。
