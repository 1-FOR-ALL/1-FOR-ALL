## Context

#167（change `account-profile-api`）讓後端模式下的帳號資訊改讀 `GET /api/auth/me`：`data/profileApi.ts` 的 `fetchProfile()` 轉成 `{ employeeNo, jobTitle, email, phone }`，`data/useProfile.ts` 以「登入者 id＋登入憑證」為鍵在模組層級快取一份結果，三個頁面共用。當時後端沒有本人修改的 API，所以後端模式下編輯頁的電話只顯示不能改，頭像照舊存在 `eip.account.v1`（`data/accountStore.ts`），並標示只存在這台瀏覽器。

後端已部署（1-FOR-ALL/F2E05_projectData#17，`src/routes/me.ts`）：

| API | 內容 |
| --- | --- |
| `PATCH /api/auth/me` | body `{ "phone": "09XX-XXX-XXX" \| null }`；格式不符或空字串回 400（`errors[].field` 為 `phone`）；成功回 200，`data` 和 `GET /api/auth/me` 相同 |
| `PUT /api/auth/me/avatar` | multipart/form-data，欄位 `file`；JPEG、PNG，上限 2 MB；400 `FILE_REQUIRED`／`INVALID_UPLOAD`、413 `FILE_TOO_LARGE`、415 `UNSUPPORTED_FILE_TYPE`；成功回 200 `data.avatar_url`；重新上傳會換掉舊的 |
| `DELETE /api/auth/me/avatar` | 回 204；本來就沒有頭像也是 204 |
| `GET /api/auth/me` | 多了 `avatar_url`（沒有時為 null）；是 5 分鐘後失效的短效網址，每次讀取都不同 |
| 共通 | 還沒完成強制改密碼的帳號，寫入會回 403 `PASSWORD_CHANGE_REQUIRED` |

共用的 `authorizedRequest()`（`src/auth/authApi.ts`）已支援 `FormData` body（以 multipart 原樣送出），逾時與連不上時丟出 `ApiError` status 0。頭像裁切對話框（`components/AvatarCropDialog.tsx`）輸出 256 × 256 的 JPEG data URL（品質 0.9）。側欄個人區（共用檔案 `src/components/sidebar/ProfileArea.tsx`）只顯示姓名第一個字，不讀頭像。

## Goals / Non-Goals

**Goals:**

- 後端模式下，本人可以在編輯頁修改或清除電話，存到後端。
- 後端模式下，頭像上傳、移除存到後端，帳號資訊的三個頁面都顯示後端的頭像，換裝置也看得到。
- 寫入的結果（成功、部分成功、失敗、無法確認）都有明確的提示，不遺失使用者還沒存的修改。
- 示範模式完全不變。

**Non-Goals:**

- 不改共用檔案：側欄個人區的頭像同步仍不做（沿用 change `account-info` 的 Non-Goals：需要修改 `src/components/sidebar/ProfileArea.tsx`）。
- 不改示範模式的電話規則（只能包含數字、空白與 `-` `+`）與 `eip.account.v1` 的格式。
- 不把 #167 之後存在 `eip.account.v1` 的頭像搬到後端：只有少數人在後端模式試用過，搬移要在使用者不知情時上傳圖片，不採用；使用者重新上傳即可。
- 不改人員帳號後臺、登入紀錄（仍是示範資料）。

## Decisions

### 後端模式下電話可編輯並存到後端

**Supersedes**: account-profile-api / 後端模式下電話改為唯讀

當初唯讀的理由是後端沒有本人修改電話的 API；後端已提供 `PATCH /api/auth/me`，理由不再成立。後端模式下，編輯頁把電話從「以下資料由人資部門維護」區塊移出，改成和示範模式同一個位置的可編輯欄位，在個人資料讀到之後才顯示，預填後端的 `phone`（null 為空白）。

格式和後端一致：去掉前後空白後，空字串表示清除（送 `null`）；`09XX-XXX-XXX` 或 10 位數字 `09XXXXXXXX` 都接受，送出前統一成 `09XX-XXX-XXX`；其他輸入在欄位下方顯示「電話格式為 09XX-XXX-XXX」，不送出。提示文字改為「選填，格式為 09XX-XXX-XXX」。和開啟時（或上次儲存成功時）的值相同就不送電話。

替代方案：示範模式也改成 `09XX-XXX-XXX`。會改變示範模式現有的規則與測試，和這次串接無關，不採用。

### 後端模式下頭像存到後端

**Supersedes**: account-profile-api / 後端模式下頭像只存在這台瀏覽器

當初存在本機的理由是後端沒有頭像 API；後端已提供。後端模式下：

- 上傳：把裁切後的 data URL 解碼成 `image/jpeg` 的 Blob，以 `FormData` 欄位 `file`（檔名 `avatar.jpg`）送 `PUT /api/auth/me/avatar`。
- 移除：送 `DELETE /api/auth/me/avatar`。
- 顯示：帳號資訊首頁、個人資訊頁、編輯頁的頭像都用個人資料裡的 `avatarUrl`（`GET /api/auth/me` 的 `avatar_url`）；不讀、不寫 `eip.account.v1` 的頭像；拿掉「頭像目前只存在這台瀏覽器，其他人與其他裝置看不到」。
- 個人資料讀取中或失敗時沒有 `avatarUrl`，頭像先顯示姓名第一個字；編輯頁的頭像仍可以選圖、移除，但「儲存」要等個人資料讀到之後才能按（才知道目前有沒有頭像、電話是什麼）。

替代方案：把 `avatar_url` 存進 `eip.account.v1`。網址 5 分鐘後失效，存起來沒有用，不採用。

### 頭像網址過期時重新讀取個人資料

`avatar_url` 5 分鐘後失效。`Avatar` 元件加上載入失敗的處理：圖片載入失敗時改顯示姓名第一個字，並請 `useProfile` 在背景重新讀一次 `GET /api/auth/me`（保留畫面上的資料，不切回「載入中」）。同一個網址只觸發一次重新讀取，新網址立即失敗就停在姓名第一個字，不會一直重試。新網址成功載入後（`Avatar` 的 `onLoad` 通知 `useProfile`）解除這個限制，之後它也過期時可以再重讀一次（PR #176 審查補上）。

替代方案：每 4 分鐘定時重讀。多數時候圖片已經載入、不會再用到網址，定時重讀是多餘的請求，不採用。

### 電話與頭像分開送出，部分失敗時保留未儲存的修改

按「儲存」時先送電話（有改才送），成功後再送頭像（有改才送）；送出期間「儲存」「取消」「更換頭像」「移除」與電話欄位都停用，避免連按或中途改內容。

- 全部成功：照現有規則開結果對話框（頭像有改是「頭像已更新」，否則「資料已更新」）。
- 電話失敗：頭像不送；電話 400 顯示在電話欄位下方，其他錯誤顯示在「儲存失敗」橫幅。
- 電話成功、頭像失敗：橫幅顯示「電話已儲存，頭像沒有儲存：<原因>」；頭像的結果不明（連不上、逾時）時改為「電話已儲存，頭像無法確認是否已儲存，請重新載入確認，或再按一次「儲存」」，不說「沒有儲存」。電話的基準值更新成剛存的值，保留還沒存的頭像；再按「儲存」只會送頭像。
- 換人或換憑證時中止：頭像 API 送出時用的是當下的憑證，存電話途中另一個分頁登入別人時，接著送出的頭像請求會改到別人的頭像。按下儲存時記住登入者與憑證（取自登入憑證本身，不用畫面上的使用者），送出頭像前、顯示結果前再核對；換人、換憑證、登出或讀不到登入狀態時中止，不送頭像、不顯示結果（PR #176 審查補上）。
- 三支 API 重複送出結果相同（PATCH 同一個值、PUT 換成同一張圖、DELETE 沒有頭像也回 204），所以無法確認結果時，提示「無法確認是否已儲存，請重新載入確認，或再按一次「儲存」」，不另外核對。

替代方案：電話與頭像同時送出。部分失敗時順序不固定，提示比較難寫清楚，而且兩個請求都很小，不採用。

### 寫入成功後更新共用的個人資料

`useProfile` 增加一個寫入後更新快取的函式（同時取消還在等的背景重讀：它是寫入前送出的，回應可能是舊資料）：`PATCH /api/auth/me` 成功時，用回應（和 `GET /api/auth/me` 同格式，以 `fetchProfile` 相同的規則解析）取代快取；頭像上傳成功時把 `avatarUrl` 換成回應的 `avatar_url`；移除成功時設成 null。只更新目前登入者與憑證的那一份；換人或換憑證後才回來的寫入回應不套用。這樣返回個人資訊頁時，不用重新讀取就能看到新的電話與頭像。

替代方案：寫入後重新讀 `GET /api/auth/me`。多一次請求，而且回應已經有完整資料，不採用。

### 後端錯誤對應成中文提示

`profileApi.ts` 新增 `updatePhone(phone)`、`uploadAvatar(dataUrl)`、`removeAvatar()`，失敗時丟出 `ApiError`，由編輯頁轉成提示：

| 情況 | 提示 |
| --- | --- |
| 電話 400 | 電話欄位下方：電話格式為 09XX-XXX-XXX |
| 頭像 413 `FILE_TOO_LARGE` | 頭像檔案超過 2MB |
| 頭像 415 `UNSUPPORTED_FILE_TYPE` | 頭像只支援 JPG / PNG |
| 頭像其他 400 | 頭像檔案無法上傳，請重新選擇 |
| 403 `PASSWORD_CHANGE_REQUIRED` | 請先變更密碼後再修改資料 |
| 401 | 交給共用登入流程，不顯示提示 |
| status 0（連不上、逾時、回應格式不正確） | 無法確認是否已儲存，請重新載入確認，或再按一次「儲存」 |
| 其他（含 5xx） | 伺服器暫時無法儲存，請稍後再試 |

## Implementation Contract

**Behavior（後端模式）：**

- 編輯頁：個人資料讀到後，電話是可編輯的欄位（預填後端值）；頭像區顯示後端頭像，沒有「只存在這台瀏覽器」的提示；「儲存」在電話或頭像有變動、且個人資料已讀到時才能按。
- 儲存成功後，返回個人資訊頁、帳號資訊首頁都顯示新的電話與頭像，不另外送 `GET /api/auth/me`。
- 圖片載入失敗時顯示姓名第一個字，並在背景重讀一次個人資料。
- `eip.account.v1` 在後端模式不寫入電話與頭像。

**Interface / data shape：**

- `ApiProfile` 多一個 `avatarUrl: string | null`；`avatar_url` 不是字串也不是 null（包含沒有這個欄位）時視為「伺服器回應的格式不正確」。
- `profileApi.ts`：`updatePhone(phone: string | null): Promise<ApiProfile>`、`uploadAvatar(dataUrl: string): Promise<string>`（回傳新的 `avatar_url`）、`removeAvatar(): Promise<void>`。
- `useProfile.ts`：寫入後更新快取的函式（依登入者 id＋憑證鍵）與背景重讀的函式。
- `validation.ts`：後端模式的電話檢查，回傳 `09XX-XXX-XXX`、`null`（清除）或錯誤訊息。
- `components/ui.tsx` 的 `Avatar`：可選的載入失敗回呼，失敗後改顯示姓名第一個字。

**Failure modes：** 依 Decision「後端錯誤對應成中文提示」；部分失敗依 Decision「電話與頭像分開送出，部分失敗時保留未儲存的修改」。

**Acceptance criteria：**

- `src/features/account/data/profileApi.test.ts`：三支寫入 API 的請求方法、路徑、body（電話 JSON、頭像 `FormData` 欄位 `file` 為 JPEG Blob）、回應解析與錯誤原樣丟出；`avatar_url` 的格式檢查。
- `src/features/account/data/useProfile.dom.test.tsx`：寫入後更新快取、換人後的寫入回應不套用、背景重讀不切回載入中。
- `src/features/account/pages/apiProfile.dom.test.tsx`：編輯頁改電話與清除、格式錯誤不送出、後端 400、上傳與移除頭像、部分失敗與重試只送未成功的部分、各錯誤提示、送出中停用、圖片載入失敗後重讀；個人資訊頁與首頁顯示後端頭像。
- `src/features/account/pages/profile.dom.test.tsx`（示範模式）不需要改內容且全部通過。
- `npm run build`、`npm run lint`、`npm test`、Prettier 通過；`spectra validate account-profile-write-api` 通過。

**Scope：** 只改 `src/features/account/` 與 `account-profile` 規格。側欄、共用檔案、示範模式、人員帳號後臺都不在範圍內。

## Risks / Trade-offs

- [#167 之後存在本機的頭像在後端模式不再顯示] → PR 說明寫清楚，使用者重新上傳一次即可；示範模式仍讀得到。
- [圖片網址失效後，第一次載入失敗會短暫顯示姓名第一個字] → 背景重讀後換成新網址；只在頁面停留超過 5 分鐘後重新掛載圖片時才會發生。
- [後端 `detectType` 只檢查是不是圖片，前端裁切一律送 JPEG] → 前端選檔時已限制 JPG / PNG、2 MB，裁切後的檔案通常在數十 KB 以內，不會碰到 413（估計值，依 change `account-info` 記錄的 256px JPEG 約 10～30 KB）。
