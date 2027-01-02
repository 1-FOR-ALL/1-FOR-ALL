## Why

後端模式（設定了 `VITE_API_BASE_URL`）下，帳號資訊的員工編號、職稱、Email、電話仍來自前端的示範資料（`src/features/account/data/accountMock.ts`），員工編號依使用者 id 產生，可能和後端的人事資料不同；編輯頁修改的電話與頭像也只存在這台瀏覽器（#163，#160 發布審查時 ke 提出的第 5 項）。正式站即將接上後端，使用者會直接看到這些不正確的資料。

## What Changes

- 後端模式下，個人資訊頁（`/account/profile`）的員工編號、職稱、Email、電話改讀 `GET /api/auth/me` 的 `employee_no`、`job_title`、`email`、`phone`；姓名與部門沿用共用的登入者資料。讀取中、讀取失敗時顯示提示與重新載入，換帳號時不顯示前一位的資料。
- 後端模式下，編輯頁（`/account/profile/edit`）保留：唯讀欄位改顯示後端資料。後端目前沒有讓本人修改電話與頭像的 API，所以電話改為唯讀並說明需要修改請聯絡人資；頭像仍可上傳、裁切、移除，存在這台瀏覽器，並標示只存在這台瀏覽器、其他人與其他裝置看不到。
- 擬一份 issue 給後端 repo（1-FOR-ALL/F2E05_projectData），請後端提供本人修改電話、上傳與移除頭像的 API，並在 `GET /api/auth/me` 回傳頭像；草稿先給使用者確認。後端完成後再另開 change 改成存到後端。
- 示範模式（沒有設定 `VITE_API_BASE_URL`）的行為不變。

## Non-Goals

- 不在這個 change 串接本人修改電話、頭像的 API：後端還沒有。
- 不改共用檔案（`src/auth/`、`src/types.ts` 等）：`GET /api/auth/me` 由帳號資訊模組自己用 `authorizedRequest` 讀取，和變更密碼讀 `password_changed_at` 的做法相同（`src/features/account/data/passwordApi.ts`）。
- 不改人員帳號後臺：後臺的 `PATCH /api/employees/:id` 只給管理員、人資部主管修改他人資料，不拿來讓本人改電話。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `account-profile`: 新增後端模式下個人資訊頁與編輯頁的資料來源、讀取狀態、電話唯讀與頭像只存在本機的規則；示範模式的規則不變。

## Impact

- 程式：`src/features/account/`（個人資訊頁、編輯頁、帳號資料的讀取），不改共用檔案。
- API：讀取 `GET /api/auth/me`（後端已提供）。
- 規格：`docs/spectra/specs/account-profile/spec.md` 的 Profile page shows personal information、Edit page fields、Saving profile changes。
- 後端：另開 issue 到 1-FOR-ALL/F2E05_projectData（草稿先給使用者確認）。
