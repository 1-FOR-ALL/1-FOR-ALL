## MODIFIED Requirements

### Requirement: Disable, enable and reset password

On the 啟用中 tab each row SHALL offer 編輯, 重設密碼 and 停用; on the 已停用 tab each row SHALL offer 編輯 and 啟用 and SHALL show a `StatusTag` of type 暫停取消 with text 已停用 next to the name. 停用 SHALL open the dialog 停用帳號 with buttons 取消 and 停用; in demo mode its text SHALL be 停用後，<name> 在後臺會列為「已停用」。這只變更後臺的示範狀態，帳號仍可登入。 and in API mode its text SHALL be 停用後，<name> 將無法登入，在後臺會列為「已停用」。 Confirming SHALL set the status to `disabled` and, after the write succeeds, show the toast 已停用「<name>」. 啟用 SHALL set the status to `active` without a dialog and, after the write succeeds, show the toast 已啟用「<name>」, subject to the one-active-manager rule. In demo mode 重設密碼 is not available: it SHALL open the dialog 重設密碼（尚未開放） with text 重設密碼尚未開放：後端完成後，才會寄送重設密碼信至 <Email>。目前不會寄出任何信件，也不會變更資料。 and only the button 知道了, and SHALL NOT show a toast or change any data. Toasts SHALL disappear after 2 seconds, and a new toast SHALL replace the current one.

#### Scenario: Disable a person

- **WHEN** an administrator presses 停用 on 林冠宇 and confirms
- **THEN** the toast 已停用「林冠宇」 is shown and 林冠宇 moves to the 已停用 tab

#### Scenario: Cancel disabling

- **WHEN** an administrator presses 停用 on 林冠宇 and then 取消
- **THEN** the dialog closes and 林冠宇 stays in the 啟用中 tab

#### Scenario: Reset password

- **WHEN** an administrator presses 重設密碼 on 王小明 in demo mode
- **THEN** the dialog 重設密碼（尚未開放） explains that no mail is sent, there is no 寄送 button, and after 知道了 no toast is shown and the stored data is unchanged

#### Scenario: Disable dialog text in API mode

- **WHEN** an administrator presses 停用 on a backend employee 林小華 with the backend address set
- **THEN** the dialog text reads 停用後，林小華 將無法登入，在後臺會列為「已停用」。

### Requirement: Backend employee list in API mode

When the backend address (`VITE_API_BASE_URL`) is set, the person list SHALL be loaded from `GET /api/employees` with the signed-in user's token instead of the seed data and browser storage. Each backend employee SHALL be shown with its name, a role derived from its job grade (`admin` and `manager` map to those roles, any other grade maps to employee), a department derived from its department code (no department for administrators and for unknown codes), its job title, email and phone (each empty when null or absent), and a status that is disabled only when `status` (or `account_status` when `status` is absent) equals `disabled`. Filtering, search, paging, the active and disabled tabs and the "（你）" marker SHALL work on this list as they do in demo mode. When the backend address is not set, the console SHALL keep the seed data, browser storage and every existing behavior unchanged.

#### Scenario: List shows backend employees

- **WHEN** an administrator opens `/admin/users` with the backend address set and the backend returns employees
- **THEN** the list shows those employees with the mapped role, department, job title, email, phone and status, and none of the seed persons

##### Example: mapping one employee

- **GIVEN** the backend returns `{ id: "497", name: "林小華", job_grade: "manager", department: "sales", job_title: null, email: "e002@example.com", phone: "0912-345-678", account_status: "locked" }`
- **WHEN** the list is shown
- **THEN** the row reads 林小華, 主管 role, 業務部 department, "—" job title, e002@example.com, 0912-345-678, and the person is under the active tab

#### Scenario: Disabled employee

- **WHEN** the backend returns an employee whose `status` is `disabled`
- **THEN** that employee appears only under the disabled tab with the disabled tag

#### Scenario: Demo mode unchanged

- **WHEN** the backend address is not set
- **THEN** the console shows the seed persons from browser storage and sends no request to the backend

## REMOVED Requirements

### Requirement: Writes blocked at save in API mode

**Reason**: The backend write APIs are deployed (F2E05_projectData#5), so saving in API mode now writes to the backend instead of being blocked.
**Migration**: See the requirements "Writes saved to the backend in API mode", "Reset password in API mode" and "Backend write errors in API mode".

## ADDED Requirements

### Requirement: Writes saved to the backend in API mode

When the backend address is set, the console SHALL show no note under the title (the demo-data note appears only in demo mode), and saving SHALL first run the same field and rule checks as demo mode against the latest backend list and send nothing while any check fails. The add form SHALL additionally show 員工編號 (required, at most 20 characters) and 初始密碼 (required, 8 to 128 characters, with the hint 對方第一次登入時必須改密碼；切換頁籤或重新整理後需要重新輸入); the initial password SHALL NOT be written to sessionStorage or any other browser storage. The phone SHALL be empty, `09XX-XXX-XXX`, or ten digits starting with `09` (sent as `09XX-XXX-XXX`), otherwise the error 電話格式為 09XX-XXX-XXX SHALL be shown. A passing add SHALL send `POST /api/employees` with `employee_no`, `name`, `email`, `password`, `job_grade_id`, `department_id`, `job_title` and `phone`, using the ids from `GET /api/job-grades` and `GET /api/departments` and `null` for an empty job title, empty phone and an administrator's department. A passing edit SHALL send `PATCH /api/employees/:id` with only the fields whose values differ from the latest backend data, and SHALL send no request when nothing differs. On the edit form the Email field SHALL be read-only with the hint Email 是登入帳號，建立後不能修改, and Email SHALL never be sent in `PATCH`. Disable and enable SHALL send `PUT /api/employees/:id/account-status` with `{ status }`. After a successful write the console SHALL reload `GET /api/employees`, show the reloaded list, and show the same toasts and tab behavior as demo mode.

#### Scenario: Add a backend employee

- **WHEN** an administrator with the backend address set adds 周子涵 with 員工編號 E2001, Email `zihan.chou@company.com`, 初始密碼 `Start2026!`, role 員工, department 資訊部 and phone `0912345678`
- **THEN** `POST /api/employees` is sent with `employee_no` E2001, `job_grade_id` of `employee`, `department_id` of `it`, `phone` `0912-345-678` and `job_title` `null`, the add tab closes, the toast 已新增「周子涵」 is shown and the reloaded list contains 周子涵

#### Scenario: Edit sends only changed fields

- **WHEN** an administrator edits a backend employee, changes only 職稱 to 資深業務專員 and saves
- **THEN** `PATCH /api/employees/:id` is sent with body `{ job_title: "資深業務專員" }` only, and the toast 已儲存「<name>」的資料 is shown

#### Scenario: Email read-only on edit

- **WHEN** an administrator opens the edit tab of a backend employee
- **THEN** the Email field cannot be changed and shows Email 是登入帳號，建立後不能修改

#### Scenario: Initial password not stored

- **WHEN** an administrator types an initial password on the add form and switches to the person list tab
- **THEN** sessionStorage contains no copy of the typed password, and returning to the add tab shows the other fields kept and the initial password empty

#### Scenario: Enable a backend employee

- **WHEN** an administrator presses 啟用 on a disabled backend employee
- **THEN** `PUT /api/employees/:id/account-status` is sent with `{ status: "active" }`, the toast 已啟用「<name>」 is shown and the employee moves to the active tab

#### Scenario: Add form field rules

- **WHEN** an administrator with the backend address set saves the add form with one of the field inputs below
- **THEN** the matching error is shown below that field and no request is sent

##### Example: field rules added in API mode

| Field input | Error shown |
| --- | --- |
| 員工編號 empty | 請輸入員工編號 |
| 員工編號 of 21 characters | 員工編號最多 20 字 |
| 初始密碼 empty | 請輸入初始密碼 |
| 初始密碼 `abc1234` | 密碼至少 8 字 |
| 電話 `02-2345-6789` | 電話格式為 09XX-XXX-XXX |

### Requirement: Reset password in API mode

When the backend address is set, 重設密碼 SHALL open the dialog 重設密碼 with the text 設定新密碼後，<name> 下次登入時必須改密碼。, the fields 新密碼 and 確認新密碼, and the buttons 取消 and 重設密碼. Pressing 重設密碼 SHALL show 請輸入新密碼 when the new password is empty, 密碼至少 8 字 below 8 characters, 密碼最多 128 字 above 128 characters, and 兩次輸入的密碼不一致 when the two fields differ, sending nothing. A passing submit SHALL send `PUT /api/employees/:id/password` with `{ new_password }`, disable the dialog buttons while waiting, and on success close the dialog and show the toast 已重設「<name>」的密碼. On failure the dialog SHALL stay open and show the reason. The typed passwords SHALL NOT be written to any browser storage.

#### Scenario: Reset a password

- **WHEN** an administrator opens 重設密碼 on a backend employee 林小華, types `NewPass2026` twice and presses 重設密碼
- **THEN** `PUT /api/employees/<id>/password` is sent with `{ new_password: "NewPass2026" }`, the dialog closes and the toast 已重設「林小華」的密碼 is shown

#### Scenario: Passwords differ

- **WHEN** the two password fields differ and the administrator presses 重設密碼
- **THEN** 兩次輸入的密碼不一致 is shown and no request is sent

### Requirement: Backend write errors in API mode

When a backend write fails, the console SHALL keep the draft and the open tab (or the open dialog) and SHALL show the error as listed in the example; field errors appear under their field and other reasons appear where demo mode shows them (above the save button, in the 無法完成 toast for disable and enable, inside the reset password dialog). A rejected write SHALL NOT remove the list. When the request fails without a definite answer (no response, timeout or a 5xx status) the console SHALL NOT resend it, SHALL reload `GET /api/employees`, and SHALL show 無法確認這次的變更是否已儲存，名單已重新讀取，請確認後再操作. When the departments or job grades cannot be read, or the chosen department or role has no backend id, the console SHALL send no write and show 無法讀取後端的部門或角色資料，這次的變更沒有儲存，請稍後再試.

#### Scenario: Email already used

- **WHEN** the backend answers an add with 409 and code `EMAIL_TAKEN`
- **THEN** the Email field shows 這個 Email 已有人使用, the add tab stays open and the draft is kept

#### Scenario: No answer from the server

- **WHEN** an edit request gets no response
- **THEN** the request is not resent, the list is reloaded, and the reason 無法確認這次的變更是否已儲存，名單已重新讀取，請確認後再操作 is shown above the save button

##### Example: error mapping

| Backend answer | Shown |
| --- | --- |
| 409 `EMAIL_TAKEN` | Email field: 這個 Email 已有人使用 |
| 409 `EMPLOYEE_NO_TAKEN` | 員工編號 field: 這個員工編號已有人使用 |
| 409 `MANAGER_EXISTS` on save, reloaded list has active manager 陳志豪 in 業務部 | 部門 field: 業務部已有主管陳志豪 |
| 409 `MANAGER_EXISTS` on enable, no active manager found in the reloaded list | 業務部已有啟用中的主管，請先調整後再啟用 |
| 409 `LAST_ADMIN` | 這是最後一位啟用中的管理員，不能變更角色或停用 |
| 403 `SELF_CHANGE` | 不能變更自己的角色與部門 |
| 403 without a code | 你沒有權限變更這位人員 |
| 404 | 這位人員已不存在，或人員資料已被其他分頁重設，這次的變更沒有儲存 |
| 400 | 後端不接受這次的資料，這次的變更沒有儲存 |
| 401 | 登入已失效，請重新登入 |
