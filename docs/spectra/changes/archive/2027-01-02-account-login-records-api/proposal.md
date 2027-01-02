## Why

「密碼與隱私」頁的登入紀錄在後端模式（設定了 `VITE_API_BASE_URL`）下仍顯示固定的範例資料，看不到真正的登入（#188）。後端已在 1-FOR-ALL/F2E05_projectData#23 部署 `GET /api/auth/me/login-records`，現在可以接上。

## What Changes

- 後端模式的登入紀錄改讀 `GET /api/auth/me/login-records?limit=7`，顯示本人最近 7 筆（新的在前）。
- 後端回傳的 `user_agent` 原始字串整理成「作業系統 / 瀏覽器」（例如 `Windows / Chrome`），與示範資料和欄名「裝置 / 瀏覽器」的寫法一致；`user_agent` 或 `ip` 是 `null` 時顯示 `—`。
- `logged_in_at`（UTC）換成這台電腦的本地時間，格式同示範模式 `YYYY/MM/DD HH:mm`；狀態依 `success` 顯示成功或失敗。
- 後端模式不顯示「示範資料：以下為固定的範例紀錄，不會記錄實際登入。」。
- 後端模式處理讀取中、讀取失敗（可重新讀取）、沒有紀錄、尚未完成強制改密碼（403 `PASSWORD_CHANGE_REQUIRED`）幾種畫面；切回頁籤時重新取得，重新取得失敗時保留上一次的紀錄並提示可能不是最新的。
- 示範模式完全不變。

## Non-Goals (optional)

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `account-security`: 登入紀錄在後端模式下改讀後端 API，示範模式維持固定範例資料。

## Impact

- 受影響的規格：`account-security`
- 受影響的程式：src/features/account/pages/SecurityPage.tsx、src/features/account/data/（新增登入紀錄 API 與 hook、user agent 整理）、src/features/account/pages/ 下的測試
- API：`GET /api/auth/me/login-records?limit=7`（後端已部署）
- 不修改 AGENTS.md 列出的共用檔案
