## Why

人員帳號後臺在後端模式下只讀取 `GET /api/employees`，新增、編輯、停用、啟用按儲存時都被擋下，重設密碼也只顯示「尚未開放」。後端已在 F2E05_projectData#5 完成並部署寫入 API（主管唯一、不能改自己的職等部門、重複 Email／員工編號的錯誤代碼、電話、管理者重設密碼），前端可以接上，讓管理員與人資部主管在 staging 和正式網址真正管理帳號。

## What Changes

- 後端模式的新增人員送 `POST /api/employees`；新增表單在後端模式多出「員工編號」與「初始密碼」兩欄（初始密碼 8～128 字，不存進草稿），對方第一次登入必須改密碼。
- 後端模式的編輯送 `PATCH /api/employees/:id`，只送改過的欄位（姓名、職稱、電話、部門、角色）；Email 是登入帳號，後端模式編輯時唯讀並說明不能修改。
- 後端模式的停用、啟用送 `PUT /api/employees/:id/account-status`；停用確認的說明改成停用後無法登入。
- 後端模式的重設密碼改成由管理者輸入新密碼與確認密碼，送 `PUT /api/employees/:id/password`，成功後提示對方下次登入要改密碼；示範模式維持「重設密碼（尚未開放）」。
- 角色、部門用 `GET /api/job-grades`、`GET /api/departments` 對應成後端的 id。
- 電話在後端模式改用後端格式 09XX-XXX-XXX（也接受 10 位數字並轉換），空白送 `null`；列表的電話改讀 `GET /api/employees` 的 `phone`。
- 後端的錯誤（`EMAIL_TAKEN`、`EMPLOYEE_NO_TAKEN`、`MANAGER_EXISTS`、`SELF_CHANGE`、`LAST_ADMIN`、403、404、400、連不上或 5xx）對應到欄位錯誤或表單上的原因；結果不明時說明可能已儲存並重讀名單。
- 後端模式的列表標題下不再顯示說明（示範模式仍顯示「示範資料」說明）；移除「後端尚未開放修改」的擋下行為。
- 示範模式（IndexedDB、跨分頁同步、種子資料）不變。

## Non-Goals

見 design.md 的 Goals / Non-Goals。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `admin-user-accounts`：後端模式的新增、編輯、停用、啟用、重設密碼改為寫入後端；「Writes blocked at save in API mode」改為寫入規則；後端列表的電話改讀 `phone`。

## Impact

- 程式：src/features/admin/data/employeesApi.ts、src/features/admin/data/usersStore.ts、src/features/admin/data/rules.ts、src/features/admin/data/types.ts、src/features/admin/AdminLayout.tsx、src/features/admin/adminContext.ts、src/features/admin/pages/UserFormPage.tsx、src/features/admin/pages/UserListPage.tsx、src/features/admin/components/UserActionDialogs.tsx 與對應測試。
- API：`POST /api/employees`、`PATCH /api/employees/:id`、`PUT /api/employees/:id/account-status`、`PUT /api/employees/:id/password`、`GET /api/departments`、`GET /api/job-grades`。
- 共用檔案：不修改（`src/auth/authApi.ts` 的 `authorizedRequest`、`EmployeeDto`、`src/lib/api/client.ts` 只匯入使用）。
- 後端資料：staging 與正式網址共用後端，實測要用後端提供的測試帳號，測完先停用。
