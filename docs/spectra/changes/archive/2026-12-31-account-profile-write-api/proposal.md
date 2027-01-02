## Why

#167 讓後端模式（設定了 `VITE_API_BASE_URL`）的個人資料改讀後端，但當時後端沒有讓本人修改電話與頭像的 API，所以電話先改成唯讀，頭像只存在這台瀏覽器（#163）。後端已在 1-FOR-ALL/F2E05_projectData#17 提供這些 API 並部署，現在可以讓員工自己改電話、換頭像，而且其他人與其他裝置都看得到。

## What Changes

- 後端模式下，編輯頁（`/account/profile/edit`）的電話改回可以編輯，預填 `GET /api/auth/me` 的 `phone`，按「儲存」時用 `PATCH /api/auth/me` 存到後端；清空表示清除電話（送 `null`）。格式改成和後端一致的 `09XX-XXX-XXX`，後端回 400 時顯示在電話欄位下方。
- 後端模式下，頭像改存後端：上傳用 `PUT /api/auth/me/avatar`（裁切後的 256 × 256 JPEG），移除用 `DELETE /api/auth/me/avatar`。帳號資訊首頁、個人資訊頁、編輯頁顯示 `GET /api/auth/me` 的 `avatar_url`，不再讀、也不再寫 `eip.account.v1` 的頭像；拿掉「頭像目前只存在這台瀏覽器，其他人與其他裝置看不到」的提示。
- `avatar_url` 是 5 分鐘後失效的短效網址（後端說明），不存起來；圖片載入失敗時先顯示姓名第一個字，並重新讀一次個人資料取得新網址。
- 儲存時電話、頭像分別送出；一項成功一項失敗時，說明哪一項已儲存、哪一項沒有，保留還沒存的修改，重試時不重送已成功的部分。送出期間不能再按「儲存」或「取消」。連線中斷、逾時等無法確認結果時，提示先重新載入確認，不說成功也不說沒有變動。
- 示範模式（沒有設定 `VITE_API_BASE_URL`）的行為不變：電話規則、存在 `eip.account.v1` 的電話與頭像都照舊。

## Non-Goals

（本 change 會寫 design.md，範圍與不採用的做法記在 design.md 的 Goals / Non-Goals。）

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `account-profile`: 後端模式下電話改為可編輯並存到後端、頭像改存後端並從後端顯示；取代 #167 的「電話唯讀」「頭像只存在這台瀏覽器」規則。示範模式的規則不變。

## Impact

- 程式：`src/features/account/`（`data/profileApi.ts`、`data/useProfile.ts`、`components/ui.tsx` 的頭像、`pages/ProfileEditPage.tsx`、`pages/ProfilePage.tsx`、`pages/AccountHomePage.tsx`、`validation.ts`），不改共用檔案。側欄個人區目前只顯示姓名第一個字，不受影響。
- API：`GET /api/auth/me`（多讀 `avatar_url`）、`PATCH /api/auth/me`、`PUT /api/auth/me/avatar`、`DELETE /api/auth/me/avatar`（後端已部署）。
- 規格：`docs/spectra/specs/account-profile/spec.md` 的 Profile page shows personal information、Edit page fields、Saving profile changes、Avatar removal、Profile data in backend mode、Edit page in backend mode。
- 既有資料：後端模式下，#167 之後存在 `eip.account.v1` 的頭像不再顯示（只在示範模式使用），使用者需要重新上傳一次。
