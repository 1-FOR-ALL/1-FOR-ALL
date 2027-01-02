## Context

人員帳號後臺（`src/features/admin/`）有兩種存放方式，由 `openUsersBackend` 選擇：示範模式用瀏覽器的 IndexedDB（`indexedDbBackend`），後端模式（設定了 `VITE_API_BASE_URL`）用 `employeesApiBackend`。所有寫入都經過 `UsersBackend.transact(step)`：`addUserStep`、`updateUserStep`、`statusStep` 以最新名單檢查規則並算出新名單。第一步（change `admin-employees-api-list`）讓後端模式的 `transact` 在檢查通過後回傳 `blocked` 與 `READ_ONLY_TEXT`，不送寫入請求；重設密碼對話框只說明尚未開放。

後端（F2E05_projectData 的 `src/routes/employees.ts`，#5 已部署）提供：

- `POST /api/employees`：`{ employee_no (1–20), name (1–50), job_title?, phone? (09XX-XXX-XXX 或 null), department_id?, job_grade_id, email, password (8–128) }`，回 201 與新員工（同 GET 的欄位）。新帳號第一次登入必須改密碼。
- `PATCH /api/employees/:id`：上面除 `email`、`password` 以外的欄位，只送要改的，至少一個；回 200 與更新後的員工。不能改 Email。
- `PUT /api/employees/:id/account-status`：`{ status: 'active' | 'disabled' }`；不能改自己（400）。
- `PUT /api/employees/:id/password`：`{ new_password }`，回 204；不能重設自己（400），管理員的只有管理員能重設（403）。
- 錯誤：409 `MANAGER_EXISTS`、`EMAIL_TAKEN`、`EMPLOYEE_NO_TAKEN`、`LAST_ADMIN`；403 `SELF_CHANGE` 或只有管理員能變更管理員；404 不存在；400 欄位格式。
- `GET /api/departments`、`GET /api/job-grades`：`{ id, name }`，部門名稱是 `hr|finance|sales|marketing|it`，職等是 `admin|manager|employee`。
- `GET /api/employees` 每筆多了 `phone` 與 `employee_no`。

使用者 12/31 決定：新增表單加「員工編號」「初始密碼」兩欄；Email 是登入帳號，只能由人資或管理員在建立時分配，之後不能改；重設密碼由管理者輸入新密碼。

## Goals / Non-Goals

**Goals:**

- 後端模式的新增、編輯、停用、啟用、重設密碼真正寫入後端，成功後名單顯示後端的最新資料。
- 沿用既有的表單、頁籤、草稿、提示列與錯誤顯示方式；前端能先檢查的規則照舊先檢查，後端拒絕時對應到同樣的欄位或原因。
- 示範模式的行為與測試完全不變。

**Non-Goals:**

- 不做刪除員工（後端有 `DELETE`，後臺維持用停用取代刪除）。
- 不做修改 Email（後端不接受，使用者確認 Email 建立後不能改）。
- 不在列表或表單顯示、修改既有人員的員工編號（只在新增時填）。
- 不做登入紀錄（帳號資訊的登入紀錄仍是示範資料，後端沒有 API）。
- 不修改共用檔案（`src/auth/`、`src/lib/api/`、`src/components/ui/` 等）。
- 不做跨分頁即時通知；後端模式維持回到分頁時重讀。

## Decisions

### 後端寫入由 transact 比對新舊名單決定要送哪一個請求

**Supersedes**: admin-employees-api-list / 後端模式的寫入操作照常顯示，儲存時擋下

`employeesApiBackend().transact(step)` 先讀最新名單、執行 step（規則檢查與第一步相同），檢查通過且 `write !== false` 時，比對 step 回傳的新名單與最新名單：新名單多出的那位送 `POST`；同一位的 `status` 改變送 `PUT account-status`；其他欄位改變送 `PATCH`，只帶改過的欄位。現有的三個 step 一次只會產生其中一種差異。請求成功後重讀 `GET /api/employees` 當作 `latest`（重讀失敗時用最新名單套上後端回傳的員工）。`addUserStep` 的 value 改用後端回傳的員工（id 是後端的 id），表單和提示列沿用。

替代方案：在 AdminLayout 依操作種類直接呼叫 API，不經過 step。否決原因：要在兩處重寫一次規則檢查與 uid 目標確認，示範模式與後端模式的檢查會分岔。

### 初始密碼與重設密碼只放在表單元件的狀態裡，不進草稿

`UserDraft` 新增 `employeeNo`（字串，示範模式一律空字串，存在草稿裡沒關係）。初始密碼不放進 `UserDraft`：草稿會存進 sessionStorage，密碼不應寫進瀏覽器儲存。`addUser(draft, secret?)` 多一個選用參數 `{ password }`，`UsersBackend.transact(step, extras?)` 多一個選用的 `extras`，只有後端模式使用；示範模式的 backend 忽略它。切換頁籤或重新整理後初始密碼欄是空的，需要重填。

替代方案：把初始密碼存進草稿。否決原因：明文密碼會留在 sessionStorage。

### 部門與職等的 id 以名稱對應，每個 backend 讀一次

第一次寫入前讀 `GET /api/departments` 與 `GET /api/job-grades`，以名稱（轉小寫）對應 `Department` 與 `Role`，結果留在這個 backend 裡；讀取失敗時這次寫入回傳 `saveFailed`，下次寫入重讀。找不到對應的名稱時回傳 `saveFailed`「後端沒有這個部門或角色，這次的變更沒有儲存」。

替代方案：把 id 寫死成 1～5。否決原因：後端資料庫的 id 不保證固定。

### 後端模式的電話與員工編號規則

後端模式下 `validateUserDraft` 多檢查：電話空白可，否則要是 `09XX-XXX-XXX` 或 `09` 開頭的 10 位數字（送出前轉成 `09XX-XXX-XXX`），錯誤「電話格式為 09XX-XXX-XXX」；新增時員工編號必填、最多 20 字（「請輸入員工編號」「員工編號最多 20 字」）；初始密碼 8～128 字（「請輸入初始密碼」「密碼至少 8 字」「密碼最多 128 字」）。職稱空白、電話空白送 `null`。規則寫在 admin 模組內，不從 account 模組匯入。

### Email 在後端模式編輯時唯讀

編輯表單在後端模式把 Email 欄設為唯讀，欄位下方說明「Email 是登入帳號，建立後不能修改」；送出時 PATCH 不帶 email。新增時照常可填。

### 後端模式重設密碼由管理者輸入新密碼

**Supersedes**: admin-console / 重設密碼標示尚未開放

後端模式的「重設密碼」對話框標題「重設密碼」，說明「設定新密碼後，<name> 下次登入時必須改密碼。」，兩個密碼欄「新密碼」「確認新密碼」與按鈕「取消」「重設密碼」。檢查：必填、8～128 字、兩次相同（「兩次輸入的密碼不一致」）。送出中按鈕停用；成功關閉對話框並提示「已重設「<name>」的密碼」；失敗時錯誤顯示在對話框內，不關閉。只有後端模式的 backend 提供 `resetPassword`；示範模式沿用「重設密碼（尚未開放）」。不能對自己重設：自己那一列本來就沒有重設密碼（既有的 Self protection）。

### 後端錯誤對應

| 後端回應 | 表單／對話框顯示 |
| --- | --- |
| 409 `EMAIL_TAKEN` | Email 欄「這個 Email 已有人使用」 |
| 409 `EMPLOYEE_NO_TAKEN` | 員工編號欄「這個員工編號已有人使用」 |
| 409 `MANAGER_EXISTS` | 表單：部門欄「<部門>已有主管<name>」（重讀名單找得到時），否則「<部門>已有啟用中的主管」；啟用：同上加「，請先調整後再啟用」 |
| 409 `LAST_ADMIN` | 原因「這是最後一位啟用中的管理員，不能變更角色或停用」 |
| 403 `SELF_CHANGE` | 原因「不能變更自己的角色與部門」 |
| 其他 403 | 原因「你沒有權限變更這位人員」 |
| 404 | `GONE_TEXT` |
| 400 | 原因「後端不接受這次的資料，這次的變更沒有儲存」 |
| 401 | 由 `authorizedRequest` 走共用登出流程；表單原因「登入已失效，請重新登入」 |
| 狀態 0、5xx、其他 | 原因「無法確認這次的變更是否已儲存，名單已重新讀取，請確認後再操作」並重讀名單（請求可能已生效，不自動重送） |
| 重設密碼時狀態 0、5xx、其他 | 對話框內原因「無法確認密碼是否已重設，新密碼可能已經生效，請確認後再操作」（不重送） |
| 重設密碼前讀不到名單 | 對話框內原因「無法連線到伺服器，請稍後再按「重設密碼」。…」（對話框沒有「重試」；沒有權限時沿用列表的說明） |

重設密碼前重讀到的名單會隨結果回傳，版面用它更新列表（例如對話框開著時人員已被刪除，回報「已不存在」的同時移除那一列）。後端模式編輯時，Email 一律沿用後端的值：唯讀欄顯示後端的 Email，舊草稿裡改過的 Email 也不會採用。

寫入的 403 不發出 `forbidden` 事件（不移除名單），因為它只代表這一筆不能改。

## Implementation Contract

**行為**

- 後端模式：新增送出後 `POST /api/employees`，成功時頁籤關閉、提示「已新增「<name>」」、名單出現這位（後端 id）。編輯只送改過的欄位，沒有任何欄位改變時不送請求、照常提示已儲存。停用、啟用送 `PUT .../account-status`，提示沿用。重設密碼送 `PUT .../password`。
- 列表說明：後端模式的標題下不顯示說明（移除 `API_NOTE_TEXT`；示範模式仍顯示「示範資料：這裡的修改只在後臺生效」）。`READ_ONLY_TEXT` 與 `UsersBackend.readOnly` 移除，`AdminContextValue.readOnly` 改名為 `apiMode`（仍表示資料來自後端）。
- 停用確認的說明在後端模式改為「停用後，<name> 將無法登入，在後臺會列為「已停用」。」；示範模式不變。
- 後端名單的電話來自 `phone`（null 為空字串）。

**介面**

- `UserDraft.employeeNo: string`；`emptyDraft`、`draftFromUser`（既有人員為空字串）、`sameDraft`、草稿解析（舊草稿沒有時補空字串）跟著更新。
- `UsersBackend.transact<T>(step, extras?: { password?: string })`；`UsersBackend.resetPassword?: (target: { id: number; uid: string }, password: string) => Promise<{ ok: true } | { ok: false; reason: string; errors?: { password?: string } }>`。
- `AdminContextValue.addUser(draft, secret?: { password: string })`、`resetPassword?`、`apiMode`。
- `validateUserDraft(draft, users, editing?, options?: { apiMode?: boolean; password?: string })`，錯誤鍵多 `employeeNo`、`password`。

**驗收**

- `src/features/admin/data/employeesApi.test.ts`：POST／PATCH／PUT 的路徑、方法與 body（只送改過的欄位、空白送 null、電話轉格式、部門與職等 id），每一種錯誤碼的對應，結果不明時重讀。
- `src/features/admin/pages/apiList.dom.test.tsx`（或新的 API 寫入 dom 測試）：新增、編輯、停用、啟用、重設密碼的畫面流程與提示；Email 唯讀；初始密碼不寫進 sessionStorage。
- 既有示範模式測試全部通過、不改斷言。
- `npm run build`、`npm run lint`、`npx vitest run src/features/admin` 通過。
- 在 staging 用後端提供的測試帳號實測一次新增、編輯、停用、啟用、重設密碼，測完把測試人員停用。

**範圍**：只改 `src/features/admin/` 與這個 change 的 Spectra 檔案。刪除、改 Email、改員工編號、登入紀錄不在範圍內。

## Risks / Trade-offs

- [網路中斷時不知道請求是否生效] → 不自動重送，重讀名單並說明請使用者確認；新增若已生效，重送會得到 `EMAIL_TAKEN`，不會建立兩筆。
- [staging 與正式網址共用後端，測試會改到真實資料] → 只用後端提供的測試帳號，測完停用；dom 測試全部用假的 fetch。
- [初始密碼不進草稿，換頁籤後要重填] → 欄位下方說明「切換頁籤或重新整理後需要重新輸入」。
- [前端檢查用的是讀到的名單，與後端仍可能不同] → 後端錯誤一律對應回欄位或原因，並以回應後重讀的名單更新畫面。
