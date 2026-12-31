## MODIFIED Requirements

### Requirement: Profile page shows personal information

The profile page at `/account/profile` SHALL show the page title 個人資訊, a header with avatar, name, the department and job title subtitle and an 編輯資料 button, and a 基本資料 section listing 姓名, 員工編號, 部門, 職稱, Email and 電話. The page SHALL NOT show a hire date. Name and department SHALL come from the shared user data. In demo mode (no `VITE_API_BASE_URL`), employee number, job title and the initial Email and phone SHALL come from the account module mock for that user id, and phone and avatar SHALL show the saved value from localStorage key `eip.account.v1` when the user has saved one. In backend mode, employee number, job title, Email and phone SHALL follow Requirement: Profile data in backend mode. A missing department, job title, Email or phone SHALL be shown as `—`.

#### Scenario: View profile

- **WHEN** 王小明 opens `/account/profile` without any saved changes in demo mode
- **THEN** the page lists his name, employee number, 業務部, job title, mock Email and mock phone, and no 到職日 row

#### Scenario: Edit button

- **WHEN** the user clicks 編輯資料
- **THEN** the browser navigates to `/account/profile/edit`

### Requirement: Edit page fields

The edit page at `/account/profile/edit` SHALL show the page title 編輯資料, the avatar area, the note 以下資料由人資部門維護，如需修改請聯絡人資 above read-only 姓名, 員工編號, 部門, 職稱 and Email, and, in demo mode, an editable optional field 電話 prefilled with the current value. Email SHALL NOT be editable here, because it is the sign-in account and only the 人員帳號 admin console SHALL change it. Under the phone field it SHALL show the hint 選填，只能包含數字、空白與 - +. In backend mode the fields SHALL follow Requirement: Edit page in backend mode. 取消 SHALL discard all unsaved changes, including a selected or removed avatar, and navigate to `/account/profile`.

#### Scenario: Cancel editing

- **WHEN** the user changes the phone to `0987654321` in demo mode and clicks 取消
- **THEN** the browser navigates to `/account/profile` and the phone still shows the saved value

### Requirement: Saving profile changes

When the phone is valid, 儲存 SHALL store the phone (trimmed) and the avatar change for the current user in localStorage `eip.account.v1`, then open a result dialog; in backend mode only the avatar change SHALL be stored, as described in Requirement: Edit page in backend mode. If the avatar changed in this edit, the dialog SHALL be titled 頭像已更新 with the text 新頭像已套用至個人資訊與帳號資訊。; otherwise it SHALL be titled 資料已更新 with the text 您的個人資訊已成功儲存。. Both dialogs SHALL have a 返回個人資訊頁 button that navigates to `/account/profile`, where the saved values are shown. Saved data SHALL persist across reloads and SHALL be kept separately per user id.

#### Scenario: Save contact data

- **WHEN** the user enters phone `0987654321` in demo mode and clicks 儲存
- **THEN** the 資料已更新 dialog appears, and after 返回個人資訊頁 the profile page shows 電話 `0987654321`

#### Scenario: Data is per user

- **WHEN** 王小明 saves a new phone in demo mode and the current user is switched to 林冠宇
- **THEN** 林冠宇's profile shows his own mock phone

## ADDED Requirements

### Requirement: Profile data in backend mode

In backend mode (`VITE_API_BASE_URL` is set), the account module SHALL read the signed-in user's employee number, job title, Email and phone from `GET /api/auth/me` (`employee_no`, `job_title`, `email`, `phone`; null is shown as `—`), and SHALL NOT show the account module mock or a phone saved in `eip.account.v1`. Name and department SHALL still come from the shared user data, and the avatar SHALL still come from `eip.account.v1`. The account home page, the profile page and the edit page SHALL share one result per signed-in user and access token: switching between them SHALL NOT send another request, and 重新載入 SHALL read again.

While the data is loading, the 基本資料 section SHALL show 載入個人資料中… instead of the four fields, and the subtitle on the account home page and the profile page header SHALL show only the department. When the request fails with anything other than 401, the page SHALL show 無法讀取個人資料（<reason>） with a 重新載入 button; data already read for the same user SHALL stay shown. A 401 SHALL be left to the shared sign-in handling. A response whose `employee_no` is not a string, or whose `job_title`, `email` or `phone` is neither a string nor null, SHALL be treated as a failure with the reason 伺服器回應的格式不正確.

When the signed-in user or the access token changes, the previous data SHALL be dropped, the previous request SHALL be ignored even if it arrives later, and the data SHALL be read again.

#### Scenario: Profile from the backend

- **WHEN** 王小明 opens `/account/profile` in backend mode and `GET /api/auth/me` returns `employee_no` `E0009`, `job_title` `業務專員`, `email` `ming@company.test` and `phone` null
- **THEN** the page lists 員工編號 `E0009`, 職稱 業務專員, Email `ming@company.test` and 電話 `—`, and no mock value

#### Scenario: Loading and failure

- **WHEN** `GET /api/auth/me` is still pending, then fails because the server cannot be reached, and the user clicks 重新載入 and it succeeds
- **THEN** the page first shows 載入個人資料中…, then 無法讀取個人資料（無法連線到伺服器） with 重新載入, and finally the four fields from the backend

#### Scenario: Another user signs in

- **WHEN** 王小明's request is still pending and 林冠宇 signs in in the same tab
- **THEN** the page never shows 王小明's employee number or phone to 林冠宇, and shows 林冠宇's data once his request returns

### Requirement: Edit page in backend mode

In backend mode the edit page SHALL show 電話 as a read-only field together with 姓名, 員工編號, 部門, 職稱 and Email under the note 以下資料由人資部門維護，如需修改請聯絡人資, with the values from Requirement: Profile data in backend mode, and SHALL NOT show an editable phone field. The avatar SHALL stay editable (upload, crop, remove) and SHALL be stored in `eip.account.v1`; below the avatar hint the page SHALL show 頭像目前只存在這台瀏覽器，其他人與其他裝置看不到. 儲存 SHALL be disabled until the avatar is changed, and SHALL then store only the avatar and open the 頭像已更新 dialog. While the profile data is loading or has failed, the read-only section SHALL show the same message and 重新載入 as the profile page, and the avatar SHALL stay editable.

#### Scenario: Phone is read-only

- **WHEN** 王小明 opens `/account/profile/edit` in backend mode
- **THEN** 電話 is shown as text under 以下資料由人資部門維護，如需修改請聯絡人資, there is no phone input, and 儲存 is disabled

#### Scenario: Save an avatar in backend mode

- **WHEN** the user uploads and crops a new avatar in backend mode and clicks 儲存
- **THEN** the 頭像已更新 dialog appears, the avatar is stored in `eip.account.v1`, no request is sent to change the phone, and the page shows 頭像目前只存在這台瀏覽器，其他人與其他裝置看不到
