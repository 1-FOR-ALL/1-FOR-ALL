## Why

staging 已改用後端帳號登入（設定了 `VITE_API_BASE_URL`），但「人員帳號」頁仍顯示以 `mockUsers` 為基礎的 16 位示範人員，和登入者、後端實際的員工對不上。後端已有 `GET /api/employees`，先讓列表讀後端資料，才能用真實資料驗證角色、部門、狀態的對應；寫入功能的規格（草稿 Q1～Q7）還沒定，留到第二步。

## What Changes

- 設定了後端網址（`isApiEnabled()` 為 true）時，人員帳號列表改由 `GET /api/employees` 取得，帶目前登入者的 token（`authorizedRequest`）。
- 後端員工轉成模組的 `AdminUser`：職等 `job_grade` 轉角色、部門代碼 `department` 轉部門（沿用 `src/auth/authApi.ts` 的 `userOfEmployee`）、`job_title` 轉職稱、`email` 轉 Email、`status`（沒有時用 `account_status`）轉啟用或停用；後端還沒有電話欄位，電話一律空白。
- 後端模式下修改還不會存到後端：「新增人員」與每列的操作（編輯、重設密碼、停用、啟用）照示範模式顯示，新增與編輯照常開頁籤、保留草稿；按儲存、停用或啟用時，先以最新的後端名單檢查欄位與規則，通過後不送出任何寫入請求，顯示「後端尚未開放修改，這次的變更沒有儲存」並保留草稿。重設密碼照舊是「尚未開放」的說明，Email 是空的時不顯示空白地址。
- 後端模式下讀取失敗時，依原因顯示說明與「重試」：無法連線或逾時、沒有權限（403）、回應格式不正確；401 照共用登入流程登出。
- 列表標題下的說明在後端模式改為說明資料來自後端、修改還不會存到後端。
- 沒有設定後端網址（示範模式）時，行為完全不變：種子資料、IndexedDB、跨分頁同步、新增與編輯都照舊。

## Non-Goals (optional)

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `admin-user-accounts`: 新增「後端模式下列表讀取後端員工、修改在儲存時擋下」的需求；示範模式的既有需求不變。

## Impact

- 受影響程式：`src/features/admin/`（新增後端員工的讀取與轉換、`AdminLayout.tsx`、`adminContext.ts`、`pages/UserListPage.tsx`、`components/UserActionDialogs.tsx` 與對應測試）。
- 只匯入（不修改）共用的 `src/auth/authApi.ts`（`authorizedRequest`、`userOfEmployee`、`EmployeeDto`）與 `src/lib/api/client.ts`（`isApiEnabled`、`ApiError`）。
- 不修改任何共用檔案（`src/auth/`、`src/mocks/users.ts`、`src/types.ts`、`src/components/ui/` 等）。
- API：`GET /api/employees`（只有管理員與人資主管能讀取），規格見 docs/api-drafts/account-admin-files-approvals-api.yaml。
- 正式版與組員本機沒設定後端網址，不受影響；只有 staging 與設定了 `.env.local` 的本機會看到後端資料。
