## Context

帳號資訊的個人資料目前只有示範模式：`useAccount(userId)` 讀 `src/features/account/data/accountStore.ts`，以 `accountMock.ts` 的種子資料（員工編號、職稱、Email、電話）為底，再用 localStorage `eip.account.v1` 覆蓋使用者改過的電話與頭像。這是 account-info 的決定「帳號資料儲存」（資料量小、放 localStorage 即可），示範模式維持不變。

後端已提供 `GET /api/auth/me`，回傳 `employee_no`、`name`、`job_title`、`phone`、`department`、`email`、`password_changed_at` 等欄位，但沒有頭像欄位，也沒有讓本人修改電話或頭像的 API（`PATCH /api/employees/:id` 只給管理員與人資部主管修改他人）。共用的登入者資料（`User`）只有 id、姓名、角色、部門。

使用這份資料的頁面有三個：帳號資訊首頁 `AccountHomePage`（頭像、職稱副標）、個人資訊頁 `ProfilePage`、編輯頁 `ProfileEditPage`。

## Goals / Non-Goals

**Goals:**

- 後端模式下，三個頁面的員工編號、職稱、Email、電話都來自 `GET /api/auth/me`，不再顯示示範資料。
- 讀取中、讀取失敗有明確提示與重新載入；換帳號時不顯示前一位的資料。
- 編輯頁保留；後端存不了的欄位不能讓使用者以為改到了公司資料。

**Non-Goals:**

- 串接本人修改電話、上傳頭像的 API（後端還沒有，另開 issue）。
- 修改共用檔案（`src/auth/`、`src/types.ts`）。
- 改變示範模式的任何行為。

## Decisions

### 帳號資訊模組自己讀 GET /api/auth/me

新增 `src/features/account/data/profileApi.ts`：`fetchProfile(signal)` 用 `authorizedRequest('/api/auth/me')` 讀取，轉成 `{ employeeNo, jobTitle, email, phone }`，欄位不是字串（或 null）時視為「伺服器回應的格式不正確」。和 `passwordApi.ts` 讀 `password_changed_at` 的做法相同。

替代方案：擴充共用的 `User` 或 `fetchCurrentUser`。要改 `src/auth/`、`src/types.ts`（共用檔案），而且其他模組用不到這些欄位，不採用。

### 後端模式的個人資料由 useProfile 提供

新增 `useProfile(userId)`：示範模式回傳 `useAccount` 的資料（`status: 'ready'`）；後端模式回傳 `{ status: 'loading' | 'ready' | 'failed', profile, error, retry }`，頭像仍讀 `useAccount` 的本機值。規則：

- 以登入者 id 與目前的登入憑證為鍵；換帳號或換憑證時丟掉前一份資料、取消舊請求，重新讀取，晚到的舊回應不採用。
- 同一個分頁內的三個頁面共用同一份讀取結果（模組層級的快取），切換頁籤不重複請求；重新載入（`retry`）時才重讀。
- 讀取失敗：401 交給共用登入流程；其他錯誤顯示「無法讀取個人資料（原因）」與重新載入按鈕，已讀到的同帳號資料不清掉。

替代方案：每個頁面各自讀取。三個頁面會各送一次請求，切換頁籤時資料可能不一致，不採用。

### 後端模式下電話改為唯讀

後端沒有讓本人修改電話的 API。若照舊存在本機，個人資訊頁會顯示和後端不同的電話，別人在後臺看到的又是另一個值，容易誤會。因此後端模式下編輯頁的電話和其他欄位一起放在「以下資料由人資部門維護，如需修改請聯絡人資」底下，以唯讀方式顯示後端的值；`eip.account.v1` 裡示範模式存下的電話在後端模式不讀取。

替代方案：電話照舊存在本機並標示「只存在這台瀏覽器」。和後端資料混在一起，不採用。

### 後端模式下頭像只存在這台瀏覽器

頭像是個人化的顯示，不影響公司資料，存在本機的風險低。後端模式下頭像照舊可上傳、裁切、移除並存在 `eip.account.v1`，在頭像區的提示下方加上「頭像目前只存在這台瀏覽器，其他人與其他裝置看不到」。儲存只套用頭像；沒有改頭像時「儲存」不可按。

替代方案：停用頭像。功能完整保留在示範模式，後端模式拿掉反而退步，不採用。

## Implementation Contract

**範圍內**（只改 `src/features/account/`）：

- `fetchProfile`：`GET /api/auth/me` → `{ employeeNo, jobTitle, email, phone }`；`job_title`、`email`、`phone` 為 null 時是空字串；`employee_no` 不是字串、其他欄位既不是字串也不是 null 時丟出「伺服器回應的格式不正確」。
- `useProfile(userId)`：如上一節的狀態與規則。
- 個人資訊頁：後端模式下員工編號、職稱、Email、電話用 `useProfile` 的值；讀取中在基本資料區顯示「載入個人資料中…」，四個欄位不顯示示範資料；讀取失敗顯示錯誤與「重新載入」。
- 帳號資訊首頁：職稱副標用 `useProfile` 的值；讀取中、失敗時副標只顯示部門。
- 編輯頁（後端模式）：唯讀區多一個電話欄位、沒有可編輯的電話輸入框、頭像區多一行只存在本機的提示；「儲存」只在頭像有變動時可按，成功後顯示「頭像已更新」對話框。讀取中、失敗時唯讀區顯示同樣的提示與重新載入，頭像仍可編輯。

**範圍外**：電話、頭像存到後端；共用檔案；後臺；示範模式。

**驗收**：`src/features/account/` 新增的 DOM 測試涵蓋後端資料顯示、讀取中、讀取失敗與重試、換帳號不顯示前一位、晚到的舊回應、編輯頁電話唯讀與頭像只存在本機；既有示範模式的帳號資訊測試不需修改仍通過；`npm test`、`npm run lint`、`npm run build` 通過。

## Risks / Trade-offs

- [後端模式下使用者無法自己改電話] → 編輯頁說明請聯絡人資；後端 issue 完成後再開 change 開放。
- [頭像只在這台瀏覽器] → 頁面上明確標示；後端提供頭像 API 後再改存後端。
- [`GET /api/auth/me` 比個人資訊頁多讀一次] → 三頁共用同一份快取，同一位登入者只讀一次，重新載入才重讀。

## Migration Plan

不需要資料移轉。後端模式下不讀 `eip.account.v1` 的電話，但不刪除它，切回示範模式時仍看得到。回退：拿掉 `VITE_API_BASE_URL` 即回到示範模式。

## Open Questions

（無）
