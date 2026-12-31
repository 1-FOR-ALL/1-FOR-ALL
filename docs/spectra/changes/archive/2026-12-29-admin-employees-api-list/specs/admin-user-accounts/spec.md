## ADDED Requirements

### Requirement: Backend employee list in API mode

When the backend address (`VITE_API_BASE_URL`) is set, the person list SHALL be loaded from `GET /api/employees` with the signed-in user's token instead of the seed data and browser storage. Each backend employee SHALL be shown with its name, a role derived from its job grade (`admin` and `manager` map to those roles, any other grade maps to employee), a department derived from its department code (no department for administrators and for unknown codes), its job title and email (empty when null), an empty phone, and a status that is disabled only when `status` (or `account_status` when `status` is absent) equals `disabled`. Filtering, search, paging, the active and disabled tabs and the "（你）" marker SHALL work on this list as they do in demo mode. When the backend address is not set, the console SHALL keep the seed data, browser storage and every existing behavior unchanged.

#### Scenario: List shows backend employees

- **WHEN** an administrator opens `/admin/users` with the backend address set and the backend returns employees
- **THEN** the list shows those employees with the mapped role, department, job title, email and status, and none of the seed persons

##### Example: mapping one employee

- **GIVEN** the backend returns `{ id: "497", name: "林小華", job_grade: "manager", department: "sales", job_title: null, email: "e002@example.com", account_status: "locked" }`
- **WHEN** the list is shown
- **THEN** the row reads 林小華, 主管 role, 業務部 department, "—" job title, e002@example.com, and the person is under the active tab

#### Scenario: Disabled employee

- **WHEN** the backend returns an employee whose `status` is `disabled`
- **THEN** that employee appears only under the disabled tab with the disabled tag

#### Scenario: Demo mode unchanged

- **WHEN** the backend address is not set
- **THEN** the console shows the seed persons from browser storage and sends no request to the backend

### Requirement: Writes blocked at save in API mode

When the backend address is set, the person accounts console SHALL show the add button and the row actions (edit, reset password, disable, enable) under the same permission rules as demo mode, SHALL open add and edit forms as closable tabs that keep their drafts, and SHALL show a note under the title saying the data comes from the backend and changes are not yet saved to the backend. Saving a form, confirming disable and enabling SHALL check fields and rules against the latest backend list and show field errors as in demo mode; when the check passes, the console SHALL NOT send any write request, SHALL show the reason "後端尚未開放修改，這次的變更沒有儲存", SHALL keep the draft and the open tab, and SHALL leave the list unchanged. Reset password SHALL keep showing the not-yet-available dialog without a request, and SHALL NOT show an empty address when the person has no email.

#### Scenario: Save blocked after validation passes

- **WHEN** an administrator opens the edit tab of a backend employee with the backend address set, changes the job title and presses save
- **THEN** the reason "後端尚未開放修改，這次的變更沒有儲存" appears above the save button, the tab stays open with the changed job title, and only `GET` requests were sent

##### Example: field error first

- **GIVEN** the add form with the name left empty
- **WHEN** the administrator presses save
- **THEN** the name field shows its required error and the not-yet-saved reason is not shown

#### Scenario: Disable blocked

- **WHEN** an administrator confirms disabling an active backend employee
- **THEN** the "無法完成" notice shows "後端尚未開放修改，這次的變更沒有儲存" and the employee stays under the active tab

#### Scenario: Reset password without email

- **WHEN** an administrator opens reset password for a backend employee whose email is null
- **THEN** the not-yet-available dialog appears without an empty address and no request is sent

### Requirement: Backend list load failure

When loading the backend list fails, the console SHALL show a reason with a retry button instead of the list: a connection failure or timeout SHALL say the server could not be reached and that a starting server can take close to a minute, a 403 response SHALL say the user has no permission to read person data, a malformed response (data not an array, or an employee that cannot be mapped) SHALL say the server response format is invalid and SHALL NOT show a partial list, and any other failure SHALL show a general load failure. Pressing retry SHALL load the list again. A 401 response SHALL follow the shared sign-in flow and sign the user out. When reloading fails after a list was shown, the console SHALL keep the list and say the list is not guaranteed to be current, without mentioning browser storage.

#### Scenario: Server unreachable then retry

- **WHEN** the first request fails to connect and the user presses retry after the server responds
- **THEN** the console first shows the unreachable reason with a retry button, then shows the backend employees

#### Scenario: No permission

- **WHEN** the backend answers the list request with 403
- **THEN** the console says the user has no permission to read person data

#### Scenario: Malformed response

- **WHEN** one employee in the response has an id that is not a positive integer
- **THEN** the console shows the invalid format reason and no employee rows
