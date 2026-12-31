## Context

人員帳號（`src/features/admin/`）目前的資料都經過 `data/usersStore.ts` 的 `UsersBackend` 介面：`AdminLayout` 呼叫 `usersBackendSource.open()` 取得 backend，先以 `transact(seedStep)` 讀取（沒有存檔時寫入種子資料），之後用 `read()` 重讀、`subscribe()` 接收其他分頁的變更通知，寫入都走 `transact(addUserStep / updateUserStep / statusStep)`。讀取失敗、名單可能不是最新、重試等畫面也都由 `AdminLayout` 依 backend 的結果決定。

這套設計記錄在 `admin-console` 的決策「人員資料存在後臺模組自己的 IndexedDB」與「寫入集中在 `usersStore`，每次更新是一筆 IndexedDB 交易」：示範模式下兩者仍然成立，本變更不推翻它們，只在後端模式另外提供一個 backend。

後端登入已完成（`src/auth/authApi.ts`）：`authorizedRequest` 會帶上目前登入者的 token，後端回 401 時由 `AuthProvider` 登出；`userOfEmployee` 已把後端員工的職等與部門代碼轉成共用的 `User`。後端 `GET /api/employees` 回傳 `data` 為員工陣列，只有管理員與人資主管能讀取。

## Goals / Non-Goals

**Goals:**

- 後端模式下，人員帳號列表顯示 `GET /api/employees` 的員工，篩選、搜尋、分頁、啟用狀態頁籤照舊運作。
- 後端模式下新增、編輯、停用、啟用照常能操作與檢查欄位，但儲存時擋下、不送出任何寫入請求。
- 讀取失敗時說明原因並可重試。
- 示範模式的行為、資料與既有測試完全不變。

**Non-Goals:**

- 新增、編輯、停用、啟用、重設密碼串接後端（第二步，規格待後端確認 Q1～Q7）。
- 電話欄位（後端還沒有，Q7）。
- 修改共用檔案：`src/auth/`、`src/mocks/users.ts`、`src/types.ts`、`src/components/ui/` 等。
- 其他模組改用後端員工資料。

## Decisions

### 後端模式另外提供唯讀的 employeesApiBackend，沿用 UsersBackend 介面

新增 `data/employeesApi.ts`，提供實作 `UsersBackend` 的唯讀 backend：

- `read()`：呼叫 `authorizedRequest<EmployeeDto[]>('/api/employees')`，逐筆轉成 `AdminUser`。
- `transact(step)`：先以 `read()` 取得最新名單；`step` 是 `seedStep` 時回傳 `{ ok: true, value: null, latest }`；其他 step 以最新名單執行（欄位錯誤、主管規則、權限、目標已不存在照常回傳），step 通過時不寫入，改回傳 `{ ok: false, kind: 'blocked', reason: READ_ONLY_TEXT, latest }`。`READ_ONLY_TEXT` 為「後端尚未開放修改，這次的變更沒有儲存」。讀取失敗時回傳 `{ ok: false, kind: 'saveFailed', reason: <讀取失敗的說明> }`，不帶 `latest`。
- `subscribe()`：沒有跨分頁通知，回傳空的取消函式；回到分頁時 `AdminLayout` 既有的 `visibilitychange` 重讀會再呼叫 `read()`。
- `persistent: true`（不顯示「瀏覽器封鎖了本機儲存」的說明），新增 `readOnly: true`。

`UsersBackend` 新增選填欄位 `readOnly?: boolean`（IndexedDB 與記憶體版不設定，視為 false）。`usersBackendSource.open` 改為：`isApiEnabled()` 時開啟 employeesApiBackend，否則照舊 `openBrowserBackend()`；測試替換 `usersBackendSource.open` 的方式不變。

替代方案：在 `AdminLayout` 另寫一套 `useEffect` 抓後端資料。否決原因：載入中、讀取失敗、重試、名單可能不是最新、回到分頁重讀這些狀態 `AdminLayout` 都已經依 `UsersBackend` 處理好，另寫一套會重複且容易不一致；第二步加入寫入時，也能在同一個 backend 裡把 `transact` 換成呼叫 API。

### 後端員工轉成 AdminUser 的對應

`employeeToAdminUser(employee: EmployeeDto & { status?: string | null })`：

- `id`、`name`、`role`、`department`：沿用 `userOfEmployee`（職等不是 admin、manager 視為一般員工；管理員或不認得的部門代碼視為沒有部門；id 不是正整數時丟出格式錯誤）。
- `uid`：`api-<id>`（後端 id 不會重複使用）。
- `jobTitle`：`job_title`，null 時空字串。
- `email`：`email`，null 時空字串。
- `phone`：一律空字串。
- `status`：優先讀 `status`，沒有時讀 `account_status`；去除空白、轉小寫後等於 `disabled` 時為 `disabled`，其他值（`active`、`locked`、null、不認得）都為 `active`。`locked` 是登入失敗次數過多的暫時鎖定，帳號仍是啟用中。

回應的 `data` 不是陣列、或任一筆轉換失敗時，整份視為「伺服器回應的格式不正確」，不顯示部分名單。

### 後端模式的寫入操作照常顯示，儲存時擋下

`AdminContextValue` 新增 `readOnly: boolean`（取自 backend 的 `readOnly`），只用來改列表標題下的說明：`API_NOTE_TEXT`「資料來自後端；這裡的修改還不會存到後端」。其他畫面不依 `readOnly` 分支：

- 列表照示範模式顯示「新增人員」與每列操作，`canManageUser`、`canDisable` 照舊決定誰的哪些操作會出現。
- 新增與編輯照常開可關閉頁籤，草稿照常存在 sessionStorage，網址照常開啟表單。
- 按儲存：`addUser`／`updateUser` 經 backend 的 `transact`，欄位錯誤照常顯示在欄位下方；檢查通過時拿到 `blocked` 與 `READ_ONLY_TEXT`，表單沿用既有流程把原因顯示在儲存按鈕上方、保留草稿、頁籤不關閉。
- 停用確認、啟用：`setUserStatus` 拿到 `blocked` 時沿用既有流程，以「無法完成」提示列顯示原因，名單不變。
- 重設密碼：照舊是「重設密碼（尚未開放）」對話框，不送出請求；`ResetPasswordDialog` 在 Email 為空字串時說明不帶地址（後端的 Email 可能是 null）。

替代方案一：隱藏「新增人員」與操作欄，新增或編輯網址導回列表（本變更最初的寫法）。否決原因：使用者希望在 staging 先看到並檢查表單畫面與欄位檢查，第二步只要把 backend 的 `transact` 改成呼叫 API。
替代方案二：後端模式仍把修改存在瀏覽器。否決原因：列表其他人是後端資料，會讓人誤以為已改到後端。

### 讀取失敗的說明依原因區分

`AdminLayout` 的讀取失敗狀態由布林改為說明文字：`readOnly` backend 的 `transact(seedStep)` 失敗時顯示 backend 給的原因，IndexedDB 照舊顯示原本的 `LOAD_FAILED_TEXT`。employeesApiBackend 依 `ApiError` 給原因：

| 情況 | 說明 |
|---|---|
| status 0（無法連線、逾時） | 無法連線到伺服器，請稍後按「重試」。伺服器剛啟動時可能需要將近一分鐘。 |
| 403 | 你沒有權限讀取人員資料。 |
| 回應格式不正確 | 伺服器回應的格式不正確，請稍後按「重試」。 |
| 401 | 照共用登入流程登出（`authorizedRequest` 已處理），頁面只顯示一般讀取失敗。 |
| 其他狀態碼 | 無法讀取人員資料，請稍後按「重試」。 |

已顯示名單後重讀失敗時，「名單可能不是最新」的提示在 `readOnly` 時改用不提瀏覽器資料庫的文字 `API_STALE_TEXT`。

## Implementation Contract

**行為**

- 設定了 `VITE_API_BASE_URL` 時，管理員或人資主管進入 `/admin/users`，先顯示「載入人員資料中…」，之後顯示後端員工；角色、部門、啟用狀態依上面的對應；啟用中與已停用頁籤、角色與部門篩選、搜尋、每頁 10 筆照常運作；登入者那一列照舊標示「（你）」。
- 「新增人員」與每列操作照示範模式顯示；新增、編輯表單能開啟、填寫並顯示欄位錯誤；檢查通過後按儲存、停用確認或啟用時顯示「後端尚未開放修改，這次的變更沒有儲存」，草稿保留，且沒有送出任何 `POST`、`PATCH`、`PUT` 請求。
- 讀取失敗時顯示對應說明與「重試」，按下後重新讀取。
- 沒有設定 `VITE_API_BASE_URL` 時，所有既有行為、文字與測試不變。

**介面與資料形狀**

- `src/features/admin/data/employeesApi.ts`：匯出 `employeeToAdminUser`、`employeesApiBackend()`（回傳 `UsersBackend`）、`READ_ONLY_TEXT`、`API_NOTE_TEXT`、`API_STALE_TEXT` 與讀取失敗的說明文字。
- `UsersBackend.readOnly?: boolean`；`AdminContextValue.readOnly: boolean`。
- 請求：`GET /api/employees`，經 `authorizedRequest`，不帶查詢參數。

**驗收**

- `src/features/admin/data/employeesApi.test.ts`：對應規則（角色、部門、狀態、null 欄位、格式錯誤）與 backend 的 `read`／`transact` 結果、各種讀取失敗的說明。
- `src/features/admin/pages/apiList.dom.test.tsx`：以 `vi.stubEnv('VITE_API_BASE_URL', ...)` 與替換的 `fetch` 測後端模式的列表、儲存時擋下（只有 `GET` 請求）、讀取失敗與重試。
- 既有的 admin 測試全部通過、不需改斷言。
- `npm run build`、`npm run lint` 通過；staging 用後端管理員帳號實測列表。

**範圍**

- 在範圍內：`src/features/admin/` 的讀取、轉換、儲存時擋下、標題說明、重設密碼說明與測試。
- 不在範圍內：任何寫入 API、電話、共用檔案、其他模組。

## Risks / Trade-offs

- [後端目前回傳 `account_status` 還是 `status` 未確認] → 兩個都讀，優先 `status`；都沒有時視為啟用中。
- [後端的職等或部門代碼和前端不同] → 沿用 `userOfEmployee` 的保守對應（視為一般員工、沒有部門），staging 實測時對照後端資料。
- [員工很多時一次讀全部] → 目前後端不分頁，前端照舊在本機篩選與分頁；員工數量是估計值（staging 預期數十位），若實測超過數百位再評估分頁。
- [沒有跨分頁通知，其他人改了後端資料不會即時出現] → 唯讀階段可接受；回到分頁或按重試時重讀。

## Open Questions

- 後端 `GET /api/employees` 實際回傳的是 `status` 還是 `account_status`、值有哪些（草稿 Q3）：12/29 實測為 `account_status`，目前只看到 `active`；對應規則同時處理兩者，不需修改。停用、鎖定時的實際值（`disabled`、`locked`）尚未見到，第二步串接停用時再確認。
