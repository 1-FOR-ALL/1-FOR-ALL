# admin-user-accounts Specification

## Purpose

The admin console module at `/admin` lets an administrator manage personnel accounts: list and filter people, add and edit people, disable or enable accounts, and show a notice that password reset is not yet available. Until the backend user API exists, the data lives only in the module's own IndexedDB database and does not change the shared mock users read by login, the sidebar or other modules.

## Requirements

### Requirement: Admin console routes

The admin module SHALL register `/admin` through `featureModule.routes` in `src/features/admin/module.tsx`, with child routes `users` (person list), `users/new` (add person) and `users/:id` (edit person). Opening `/admin` SHALL redirect to `/admin/users`. The module SHALL NOT modify shared files.

#### Scenario: Admin opens the console entry

- **WHEN** an administrator opens `/admin`
- **THEN** the URL becomes `/admin/users` and the person list with page title 人員帳號 is shown


<!-- @trace
source: admin-console
updated: 2026-12-19
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
### Requirement: Closable top bar tabs with drafts

The module SHALL provide its top bar tabs through `useTopBarTabs()`: a first tab 人員帳號 that is not closable and navigates to `/admin/users`, then closable tabs in the order they were opened. Visiting `/admin/users/new` SHALL open or activate the single tab 新增人員; visiting `/admin/users/:id` for an existing person SHALL open or activate the tab 編輯：<name>, with the name taken from the current person data; this SHALL also apply when the URL is opened directly. Visiting the edit path of a person that does not exist SHALL NOT open a tab. Exactly one tab SHALL be active: the tab of the current path, with 人員帳號 active on the person list; on the edit path of a person that does not exist no tab SHALL be active. Each closable tab SHALL keep its form draft and unsaved flag in sessionStorage key `eip.admin.tabs.v1`, so switching tabs, leaving the admin console or reloading the page SHALL NOT lose the draft; an invalid stored value SHALL be treated as no open tabs. The stored tabs SHALL record the user who opened them: when a different user is current (after signing out and another user signing in in the same browser tab, or after switching user), the console SHALL start with no closable tabs and overwrite the stored value, and stored tabs without a user SHALL be treated as belonging to no one. The save state of a form (saving, field errors and failure reason) SHALL also be kept per user. When the current user changes while the console is shown, the console SHALL drop the previous user's person list, tabs, drafts and dialogs and load the person list again; a save started by the previous user that finishes later SHALL NOT show a toast, close a tab, lock or unlock a form, or change the page for the new user. Closing a tab (its × button or the form 取消 button) with unsaved changes SHALL first show the dialog 放棄變更？ with buttons 繼續編輯 and 放棄; 放棄 SHALL close the tab and drop its draft, 繼續編輯 SHALL keep both. Closing the active tab SHALL navigate to the person list with its filters, search and page kept; closing another tab SHALL stay on the current page. A successful save SHALL close the tab of that form.

#### Scenario: Open tabs for add and edit

- **WHEN** an administrator presses 新增人員, returns to the list, and presses 編輯 on 王小明 and then on 林冠宇
- **THEN** the top bar shows 人員帳號, 新增人員, 編輯：王小明, 編輯：林冠宇 in that order, with only 編輯：林冠宇 active and every tab except 人員帳號 showing ×

##### Example: tab opening rules

| Action | Tabs after (active in bold) |
| --- | --- |
| open `/admin/users` | **人員帳號** |
| press 新增人員 | 人員帳號, **新增人員** |
| press 人員帳號, then 新增人員 again | 人員帳號, **新增人員** (no second 新增人員 tab) |
| open `/admin/users/9` directly | 人員帳號, 新增人員, **編輯：王小明** |
| open `/admin/users/999` | 人員帳號, 新增人員, 編輯：王小明 (none of them active; page shows 找不到這位人員) |

#### Scenario: Draft kept when switching tabs

- **WHEN** an administrator types 周子涵 into 姓名 on the 新增人員 tab, switches to 人員帳號, reloads the page and presses the 新增人員 tab
- **THEN** the 姓名 field still shows 周子涵

#### Scenario: Close a tab with unsaved changes

- **WHEN** an administrator changes 職稱 on the 編輯：王小明 tab and presses its ×
- **THEN** the dialog 放棄變更？ appears; 繼續編輯 keeps the tab and the changed 職稱; 放棄 closes the tab, shows the person list, and the stored data of 王小明 is unchanged

#### Scenario: Close an inactive tab without changes

- **WHEN** the tabs are 人員帳號, 編輯：王小明, 編輯：林冠宇 with 編輯：林冠宇 active and no unsaved changes on 編輯：王小明, and the administrator presses × on 編輯：王小明
- **THEN** the tab closes without a dialog and 編輯：林冠宇 stays active

#### Scenario: Another user signs in in the same browser tab

- **WHEN** an administrator changes 職稱 on the 編輯：王小明 tab, leaves without saving, and the HR manager then opens the person list in the same browser tab (and likewise from the HR manager to an administrator)
- **THEN** the top bar shows only 人員帳號, the stored tabs belong to the HR manager with no tabs, and opening 王小明 shows the stored 職稱 instead of the previous draft

#### Scenario: The user changes while the console is shown

- **WHEN** an administrator has changed 職稱 on the 編輯：王小明 tab and the current user becomes the HR manager without leaving the page
- **THEN** the console loads the person list again and shows 編輯：王小明 with the stored 職稱, not the previous draft

##### Example: a save of the previous user finishes later

- **GIVEN** the administrator pressed save on 編輯：王小明 and the write is still waiting
- **WHEN** the current user becomes the HR manager and the write then finishes
- **THEN** no toast is shown, the HR manager stays on 編輯：王小明 with the form unlocked, and the tab stays open


<!-- @trace
source: admin-console
updated: 2026-12-29
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/tabs/tabSaves.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/accountSwitch.dom.test.tsx
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
### Requirement: Person data seed and persistence

The module SHALL keep its person list in IndexedDB database `eip-admin`, object store `users`, key `list`, as `{ version: 1, users: AdminUser[] }`, where each person has id, a uid that is never reused, name, role, department, job title, Email, phone and status (`active` or `disabled`). When the record is missing, is not an object, has a version other than 1, or `users` is not an array of people, the module SHALL use the seed: the 16 people of the shared mock users with the same id, name, role and department, a job title, Email and phone for each, and status `active`. If IndexedDB is unavailable or the initial open is explicitly refused (for example, `SecurityError` or `InvalidStateError` in older Firefox private windows), the module SHALL use in-memory data and SHALL show the note 瀏覽器封鎖了本機儲存：這裡的修改沒有存起來，只保留到關閉或重新整理這個分頁。 If the initial open times out or fails for another reason (for example, `AbortError` or `UnknownError`), the module SHALL show a load failure with a 重試 button. Retrying SHALL attempt to open IndexedDB and read the stored list. Once a page has fallen back to in-memory data, it SHALL keep using it, and keep the note, until the page is reloaded, even if IndexedDB can be opened later. When the browser closes the IndexedDB connection (for example when site data is cleared), the module SHALL reopen the database, retrying while the browser is still clearing, and SHALL re-read the stored record; the next save SHALL NOT fail because of the closed connection, also when it is pressed while the reopening is still retrying, and it SHALL be written once. When the first open of a page succeeded, a later visit to the admin console in the same page SHALL keep using IndexedDB, retrying the open, even if opening fails for a while. A new person SHALL get the current largest id plus 1 and a new uid; seed people SHALL have the uid `seed-<id>`.

Adding, editing, disabling, enabling and writing the seed SHALL go through one update entry that, in one `readwrite` IndexedDB transaction, reads the latest stored record, checks the rules and that the target still has the same id and uid, and writes, so that updates from several browser tabs run one after another. When there is no stored record (for example after the site data was cleared), the update SHALL start from the seed instead of the tab's in-memory list. When the write fails, the module SHALL NOT report success, SHALL keep the stored data and SHALL show the reason (for a full storage: 瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次). While a save waits for its write, the form SHALL disable its fields, 取消 and 儲存, SHALL save the values present when 儲存 was pressed, and SHALL stay disabled when the user switches to another tab or leaves the admin console and comes back before the write finishes; closing that tab with × SHALL NOT discard it and SHALL show 正在儲存，請等儲存完成再關閉. When the write succeeds, the module SHALL close that tab and drop its draft; it SHALL go back to the list only when the user is still on that form, and SHALL leave the user where they are otherwise, including outside the admin console. After a successful write the module SHALL notify other tabs on BroadcastChannel `eip-admin-users`, also when the admin console was left while the write was still waiting; a notice that cannot be sent SHALL NOT change the result of the write; on that notice, and when the tab becomes visible again, the module SHALL re-read the stored record and SHALL NOT show a result older than the one on screen. Until the first read finishes, the module SHALL show 載入人員資料中… instead of the pages. Changes in the admin console SHALL NOT change the shared mock users, the current user, the sidebar or other modules.

#### Scenario: First visit uses the seed

- **WHEN** an administrator opens `/admin/users` with no record stored
- **THEN** the 啟用中 tab lists 16 people across 2 pages, starting with 張雅婷 (管理員, department —)

#### Scenario: Corrupt storage falls back to the seed

- **WHEN** the stored record is the text `not json`
- **THEN** the list shows the 16 seed people and the page does not crash

#### Scenario: Changes survive a reload

- **WHEN** an administrator disables 王小明 and reloads the page
- **THEN** 王小明 is listed in the 已停用 tab and not in the 啟用中 tab

#### Scenario: Two tabs submit at the same time

- **WHEN** two tabs add 周子涵 and 許文華 with different Emails at the same time
- **THEN** both are stored, with id 17 and 18

- **WHEN** two tabs add people with the same Email, or both add a manager for 業務部 after 陳志豪 was disabled, at the same time
- **THEN** only the first is stored, and the other tab shows 這個 Email 已有人使用 or 業務部已有主管<name> under the field

#### Scenario: Write fails

- **WHEN** writing the record fails with `QuotaExceededError` while an administrator saves the 新增人員 form
- **THEN** the form stays open with the draft and shows 瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次; after the storage works again, pressing 儲存 adds the person

- **WHEN** the write fails while disabling 林冠宇
- **THEN** no 已停用 toast is shown, the reason is shown, and 林冠宇 stays in the 啟用中 tab

#### Scenario: Save waits in the queue

- **WHEN** an administrator changes 王小明's 職稱 to 資深業務專員, presses 儲存 while another tab's transaction is still running, and tries to type 業務經理 before the write runs
- **THEN** the fields, 取消 and 儲存 are disabled until the write finishes, 王小明 is stored with 資深業務專員, and nothing typed after 儲存 is lost without notice

- **WHEN** an administrator presses 儲存 while the write waits, then goes to the home page before it runs
- **THEN** the person is stored, the other open tabs are notified and show the change, the save does not fail, the user stays on the home page, and the 編輯：王小明 tab and its draft are gone when the user comes back

- **WHEN** an administrator presses 儲存 while the write waits, goes back to the list and returns to the 編輯：王小明 tab
- **THEN** the fields are still disabled and the value saved is the one present when 儲存 was pressed

- **WHEN** an administrator presses 儲存 while the write waits and then presses × on that tab
- **THEN** no 放棄變更？ dialog opens, 正在儲存，請等儲存完成再關閉 is shown, and the person is saved and the tab closed when the write finishes

#### Scenario: Storage cleared in another tab

- **WHEN** another tab deletes the stored data after this tab disabled 林冠宇, and this tab then disables 王小明
- **THEN** the list shows the seed when this tab re-reads, and the stored data is the seed with only 王小明 disabled

#### Scenario: Site data cleared while the console is open

- **WHEN** an administrator disables 林冠宇 and the browser's site data for the app is then cleared while the admin console stays open
- **THEN** the list goes back to the seed without a reload (林冠宇 is 啟用中 again), and the next edit of 王小明 saves on the first try

- **WHEN** an administrator saves an edit of 王小明 while the browser is still clearing the site data
- **THEN** the save succeeds once the database can be opened again, without pressing 儲存 a second time

- **WHEN** an administrator leaves the admin console while the site data is being cleared and comes back before it finishes
- **THEN** the 瀏覽器封鎖了本機儲存 note is not shown, and changes made afterwards are still there after a reload

- **WHEN** an administrator comes back to the 已停用 tab, where 王小明 is stored as disabled, and the database still cannot be opened after all retries
- **THEN** a load failure with a 重試 button is shown instead of the list (目前沒有已停用的人員 and the seed are not shown); after the database can be opened, pressing 重試 shows 王小明 without a reload, and the stored data is not replaced by the seed

- **WHEN** the 已停用 tab shows 王小明 and the browser closes the database connection, and the database still cannot be opened after all retries
- **THEN** 王小明 stays on the list with a notice that the list may be out of date and a 重試 button; after the database can be opened, pressing 重試 re-reads the stored data and the notice disappears

- **WHEN** the browser has closed the database connection without a close event yet, an administrator presses 啟用 for 王小明, and the database still cannot be opened after all retries
- **THEN** besides the save failure, the notice that the list may be out of date and its 重試 button are shown; after the database can be opened, pressing 重試 re-reads the stored data

- **WHEN** a read started before the reconnect failed arrives after the notice is shown, while the database still cannot be opened
- **THEN** the notice stays

- **WHEN** the first open of a page times out or fails with an error other than a refusal (for example `AbortError` or `UnknownError`)
- **THEN** the load failure with a 重試 button is shown, the 瀏覽器封鎖了本機儲存 note is not shown, and after the database can be opened, pressing 重試 shows the stored list and changes are kept after a reload; a first open that is refused (`SecurityError`, or `InvalidStateError` in older Firefox private windows) still keeps changes in memory

- **WHEN** every open during a reconnect waits a long time before failing
- **THEN** the reconnect gives up within the reconnect time limit and the 重試 button is offered, instead of waiting for all retries

- **WHEN** an administrator comes back to the admin console while deleting the database is blocked by another tab's old connection
- **THEN** after the open time limit the load failure with a 重試 button is shown instead of 載入人員資料中 staying forever; after the database can be opened, pressing 重試 shows the stored list

- **WHEN** a page that has opened IndexedDB successfully comes back to the admin console and reading `indexedDB` throws `SecurityError` for a while
- **THEN** the page keeps using IndexedDB (no 瀏覽器封鎖了本機儲存 note), and reads the stored list once `indexedDB` can be read again

#### Scenario: Id reused after a reset

- **WHEN** an administrator has unsaved changes for 周子涵 (id 17) or the 停用帳號 dialog for her open, and another tab resets the data and adds 許文華, who gets id 17
- **THEN** nothing is written to 許文華; the edit page shows 找不到這位人員 and says the unsaved changes cannot be applied, and the dialog says 周子涵 no longer exists and offers only 關閉 (or, when confirmed before the change arrives, the toast 這位人員已不存在，或人員資料已被其他分頁重設，這次的變更沒有儲存 is shown)

#### Scenario: Storage blocked from the start

- **WHEN** the browser blocks IndexedDB and an administrator disables 林冠宇
- **THEN** the note about unsaved changes is shown and 林冠宇 moves to the 已停用 tab in this tab only

- **WHEN** the same administrator then goes to the home page and back to the admin console without reloading
- **THEN** 林冠宇 is still in the 已停用 tab

- **WHEN** the initial IndexedDB open was refused, the administrator disabled 王小明 in memory, and IndexedDB can be opened when the administrator comes back to the admin console without reloading
- **THEN** the note is still shown and 王小明 is still in the 已停用 tab


<!-- @trace
source: admin-console
updated: 2026-12-19
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
### Requirement: Person list filtering and search

The person list SHALL show content tabs 啟用中 and 已停用; the selected tab SHALL be kept in the URL query (`?status=disabled` for 已停用, no query for 啟用中). The list SHALL offer a role filter (全部角色, 管理員, 主管, 員工), a department filter (全部部門 and the 5 departments) and a search box applied by Enter or the 搜尋 button. Search SHALL match name, Email or job title, case-insensitively, after trimming spaces. Results SHALL be sorted by id ascending and shown in a table of 10 rows per page with columns 姓名, 角色, 部門, 職稱, Email and 操作, a total line 共 N 人 and pagination. A missing department or empty job title SHALL be shown as `—`. The row of the current user SHALL show （你） after the name. Changing a filter, the search or the tab SHALL return to page 1; switching tabs SHALL keep the role, department and search. Returning from the add or edit page SHALL keep the filters, search and page.

#### Scenario: Filter by role and department

- **WHEN** an administrator selects role 員工 and department 業務部 on the 啟用中 tab
- **THEN** the table shows exactly 王小明 and 林冠宇 and the total line reads 共 2 人

##### Example: search matches

| Search text | Rows shown (啟用中, all roles and departments) | Notes |
| --- | --- | --- |
| `xiaoming` | 王小明 | Email match |
| `業務` | 陳志豪, 王小明, 林冠宇 | job title match (業務經理, 業務專員) |
| `  張雅婷 ` | 張雅婷 | spaces trimmed |
| `XIAOMING` | 王小明 | case-insensitive |

#### Scenario: Search with no result

- **WHEN** an administrator searches `zzz`
- **THEN** the empty state 查無符合「zzz」的人員 is shown with a 清除搜尋 button
- **AND** pressing 清除搜尋 empties the search box and shows the unfiltered list

#### Scenario: Empty disabled tab

- **WHEN** no person is disabled and the administrator opens the 已停用 tab without search text
- **THEN** the empty state 目前沒有已停用的人員 is shown

#### Scenario: Filters with no result

- **WHEN** the selected role and department match nobody and the search box is empty
- **THEN** the empty state 沒有符合篩選條件的人員 is shown


<!-- @trace
source: admin-console
updated: 2026-12-19
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
### Requirement: Add and edit a person

The add page (`/admin/users/new`, title 新增人員) and the edit page (`/admin/users/:id`, title 編輯人員) SHALL show fields 姓名 (required), Email (required), 角色 (required), 部門, 職稱 and 電話, a 儲存 button, a 取消 button that closes the form's tab, and a 返回人員列表 link that switches to the person list without closing the tab or dropping the draft. When role is 管理員 the department field SHALL be disabled and show —, and the saved department SHALL be empty. Pressing 儲存 SHALL validate every field against the current person data and show each error under its field with `FieldError`, saving nothing while any error remains. After a successful save the form's tab SHALL close; the add page SHALL go to the 啟用中 list with the toast 已新增「<name>」, and the edit page SHALL go to the list tab of the person's status with the toast 已儲存「<name>」的資料. An edit page for an id that does not exist SHALL show the empty state 找不到這位人員 with a 返回人員列表 button.

#### Scenario: Validation errors

- **WHEN** an administrator saves the add form with the values in the example
- **THEN** the shown errors match the example and no person is added

##### Example: field rules

| Field input | Error shown |
| --- | --- |
| 姓名 `   ` | 請輸入姓名 |
| 姓名 of 21 characters | 姓名最多 20 字 |
| Email empty | 請輸入 Email |
| Email `abc@company` | Email 格式不正確 |
| Email `XiaoMing.Wang@company.com` | 這個 Email 已有人使用 |
| 角色 not chosen | 請選擇角色 |
| 角色 員工, 部門 not chosen | 請選擇部門 |
| 職稱 of 31 characters | 職稱最多 30 字 |
| 電話 `0912-abc` | 電話只能包含數字與 - + |
| 角色 主管, 部門 業務部 | 業務部已有主管陳志豪 |

#### Scenario: Add a person

- **WHEN** an administrator adds 周子涵, Email `zihan.chou@company.com`, role 員工, department 資訊部
- **THEN** the 啟用中 list shows the toast 已新增「周子涵」 and 周子涵 has id 17

#### Scenario: Edit keeps the same email

- **WHEN** an administrator edits 王小明, changes only 職稱 to 資深業務專員 and saves
- **THEN** no Email error is shown, the toast reads 已儲存「王小明」的資料 and the table shows 資深業務專員

#### Scenario: Back to list keeps the draft

- **WHEN** an administrator edits 姓名 on the edit page and presses 返回人員列表
- **THEN** the person list is shown without a dialog and the 編輯 tab is still open with the edited 姓名


<!-- @trace
source: admin-console
updated: 2026-12-19
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
### Requirement: One active manager per department

A department SHALL have at most one person with role 主管 and status `active`. Disabled managers SHALL NOT count. Saving a person as an active manager of a department that already has another active manager SHALL be refused with the error <department>已有主管<name> under the department field. Enabling a disabled manager whose department already has an active manager SHALL be refused with the toast <department>已有主管<name>，請先調整後再啟用, and the person SHALL stay disabled.

#### Scenario: Replace a manager after disabling the old one

- **WHEN** an administrator disables 陳志豪 and then edits 王小明 to role 主管 in 業務部
- **THEN** the save succeeds

#### Scenario: Enabling blocked by an active manager

- **WHEN** 陳志豪 is disabled, 王小明 is now the active manager of 業務部, and the administrator presses 啟用 on 陳志豪
- **THEN** the toast reads 業務部已有主管王小明，請先調整後再啟用 and 陳志豪 stays in the 已停用 tab


<!-- @trace
source: admin-console
updated: 2026-12-19
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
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


<!-- @trace
source: admin-employees-api-write
updated: 2026-12-31
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/employeesApi.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/types.ts
  - src/features/admin/data/usersStore.ts
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
tests:
  - src/features/admin/data/employeesApi.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/apiList.dom.test.tsx
  - src/features/admin/pages/apiWrite.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
-->

---
### Requirement: Self protection

The person matching the current user SHALL NOT be disabled from the admin console: their row SHALL NOT offer 停用. On the edit page of the current user the role field SHALL be disabled with the hint 不能變更自己的角色; when the current user is not an administrator the department field SHALL also be disabled with the hint 不能變更自己的部門, and saving SHALL keep their stored role and department.

#### Scenario: Own row

- **WHEN** 張雅婷 (the current user, 管理員) opens `/admin/users`
- **THEN** her row shows 張雅婷（你） with 編輯 and 重設密碼 but no 停用

#### Scenario: Own role locked

- **WHEN** 張雅婷 opens her own edit page
- **THEN** the role field is disabled and shows 不能變更自己的角色

#### Scenario: HR manager's own role and department locked

- **WHEN** 李美玲 (the current user, 人資部主管) opens her own edit page, changes 職稱 and presses 儲存
- **THEN** the role and department fields are disabled with 不能變更自己的角色 and 不能變更自己的部門, and the stored role stays 主管 and department stays 人資部


<!-- @trace
source: admin-console
updated: 2026-12-19
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
### Requirement: HR manager access

Besides administrators, the HR department manager (role 主管, department 人資部, as given by the shared `departmentRoles` of `/admin`) SHALL be able to use the admin console. The HR manager SHALL see every person, but SHALL NOT change an administrator account: an administrator's row SHALL show 僅限管理員操作 instead of 編輯, 重設密碼, 停用 or 啟用, and the edit page of an administrator SHALL show the empty state 沒有權限編輯這位人員 (description 管理員帳號只有管理員可以編輯。) with a 返回人員列表 button and SHALL NOT open a top bar tab. The role field of the add and edit pages SHALL offer only 主管 and 員工 to the HR manager. Every write SHALL re-check these rules against the latest stored data: when a person has just become an administrator in another browser tab, saving the edit form SHALL write nothing and show 沒有權限編輯這位人員, and disabling or enabling SHALL write nothing and show the blocked toast 只有管理員可以變更管理員帳號. Administrators SHALL keep full access.

#### Scenario: Administrator rows are read-only

- **WHEN** 李美玲 opens `/admin/users`
- **THEN** 張雅婷's row shows 僅限管理員操作 and no actions, while 王小明's row offers 編輯, 重設密碼 and 停用, and her own row offers 編輯 but no 停用

#### Scenario: Administrator edit page blocked

- **WHEN** 李美玲 opens `/admin/users/1`
- **THEN** the page shows 沒有權限編輯這位人員 and the top bar has only 人員帳號

#### Scenario: No administrator role option

- **WHEN** 李美玲 opens the add page or the edit page of 王小明 and opens the role field
- **THEN** the options are 主管 and 員工

#### Scenario: Person promoted in another tab

- **WHEN** 李美玲 is editing 王小明 or confirming to disable him, and another browser tab changes 王小明 to 管理員
- **THEN** nothing is written; the edit page shows 沒有權限編輯這位人員, or the toast 只有管理員可以變更管理員帳號 is shown and his row shows 僅限管理員操作

#### Scenario: Other managers have no access

- **WHEN** 劉建宏 (財務部主管) or 黃怡君 (人資部員工) opens `/admin/users`
- **THEN** the shared route guard shows the 沒有權限 page and the sidebar has no 系統管理 group

<!-- @trace
source: admin-console
updated: 2026-12-19
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/Toast.tsx
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/filter.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/seed.ts
  - src/features/admin/data/storage.ts
  - src/features/admin/data/types.ts
  - src/features/admin/module.tsx
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
  - src/features/admin/useToast.tsx
tests:
  - src/features/admin/data/filter.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/data/users.test.ts
  - src/features/admin/layout.dom.test.tsx
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/form.dom.test.tsx
  - src/features/admin/pages/list.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
  - src/features/admin/test/TestShell.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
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


<!-- @trace
source: admin-employees-api-write
updated: 2026-12-31
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/employeesApi.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/types.ts
  - src/features/admin/data/usersStore.ts
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
tests:
  - src/features/admin/data/employeesApi.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/apiList.dom.test.tsx
  - src/features/admin/pages/apiWrite.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
-->

---
### Requirement: Backend list load failure

When loading the backend list fails, the console SHALL show a reason with a retry button instead of the list: a connection failure or timeout SHALL say the server could not be reached and that a starting server can take close to a minute, a 403 response SHALL say the user has no permission to read person data, a malformed response (data not an array, an employee that cannot be mapped, an employee whose id is neither a string of decimal digits without a leading zero nor a positive integer number within the safe integer range, an employee whose name or job grade is not a string or whose department, job title, email or status is neither a string nor null, or two employees with the same id) SHALL say the server response format is invalid and SHALL NOT show a partial list, and any other failure SHALL show a general load failure. Pressing retry SHALL load the list again. A 401 response SHALL follow the shared sign-in flow and sign the user out. When reloading fails after a list was shown, the console SHALL keep the list and say the list is not guaranteed to be current, without mentioning browser storage. When a reload or the check before a save, disable or enable gets a 403 after a list was shown, the console SHALL instead remove the list, the open form and any dialog, show the no-permission reason with a retry button, stop reloading when the page becomes visible, and SHALL NOT show any list from a response that arrives later until a retry loads the list again; a response to a request sent before the 403, including the check before a save, SHALL NOT show the list even after a retry, and while the list is removed the top bar SHALL NOT show edit tabs or employee names.

#### Scenario: Server unreachable then retry

- **WHEN** the first request fails to connect and the user presses retry after the server responds
- **THEN** the console first shows the unreachable reason with a retry button, then shows the backend employees

#### Scenario: No permission

- **WHEN** the backend answers the list request with 403
- **THEN** the console says the user has no permission to read person data

#### Scenario: Malformed response

- **WHEN** one employee in the response has an id that is not a positive integer
- **THEN** the console shows the invalid format reason and no employee rows

##### Example: field of the wrong type

- **GIVEN** the backend returns an employee without a name, or with a numeric email
- **WHEN** the list is loaded
- **THEN** the console shows the invalid format reason and no employee rows, so searching cannot fail on that employee

##### Example: id that is not a decimal positive integer

- **GIVEN** the backend returns an employee whose id is `true`, `[5]`, `"0x10"`, `"1e3"`, `" 7 "` or `"07"`
- **WHEN** the list is loaded
- **THEN** the console shows the invalid format reason and no employee rows

#### Scenario: Access lost after the list was shown

- **WHEN** the list is shown and a reload answered with 403
- **THEN** the console removes the list, says the user has no permission to read person data with a retry button, and does not say the list may not be current

##### Example: at the save check

- **GIVEN** an edit tab of a backend employee is open with a changed job title
- **WHEN** the administrator presses save and the check before saving gets 403
- **THEN** the form and the list are removed and the no-permission reason is shown

##### Example: earlier response arrives late

- **GIVEN** a reload is still waiting when a later reload gets 403
- **WHEN** the earlier reload then succeeds
- **THEN** the list stays removed and the no-permission reason stays shown

##### Example: retry is still refused and an earlier save check arrives late

- **GIVEN** the check before saving a changed edit tab is still waiting when a reload gets 403, and pressing retry gets 403 again
- **WHEN** the earlier save check then succeeds
- **THEN** the list stays removed, the no-permission reason stays shown and the top bar shows only 人員帳號; a later retry that succeeds shows the list and the edit tab again

<!-- @trace
source: admin-employees-api-list
updated: 2026-12-29
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/employeesApi.ts
  - src/features/admin/data/usersStore.ts
  - src/features/admin/pages/UserListPage.tsx
tests:
  - src/features/admin/data/employeesApi.test.ts
  - src/features/admin/pages/apiList.dom.test.tsx
  - src/features/admin/test/mountAdmin.tsx
-->

---
### Requirement: Writes saved to the backend in API mode

When the backend address is set, the console SHALL show no note under the title (the demo-data note appears only in demo mode), and saving SHALL first run the same field and rule checks as demo mode against the latest backend list and send nothing while any check fails. The add form SHALL additionally show 員工編號 (required, at most 20 characters) and 初始密碼 (required, 8 to 128 characters, with the hint 對方第一次登入時必須改密碼；切換頁籤或重新整理後需要重新輸入); the initial password SHALL NOT be written to sessionStorage or any other browser storage. The phone SHALL be empty, `09XX-XXX-XXX`, or ten digits starting with `09` (sent as `09XX-XXX-XXX`), otherwise the error 電話格式為 09XX-XXX-XXX SHALL be shown. A passing add SHALL send `POST /api/employees` with `employee_no`, `name`, `email`, `password`, `job_grade_id`, `department_id`, `job_title` and `phone`, using the ids from `GET /api/job-grades` and `GET /api/departments` and `null` for an empty job title, empty phone and an administrator's department. A passing edit SHALL send `PATCH /api/employees/:id` with only the fields whose values differ from the latest backend data, and SHALL send no request when nothing differs. On the edit form the Email field SHALL be read-only with the hint Email 是登入帳號，建立後不能修改, SHALL NOT be checked, and SHALL never be sent in `PATCH`. An employee whose Email is `null` has no login account: the row SHALL show 尚未建立登入帳號 instead of 重設密碼, 停用 and 啟用 (the backend answers 404 for them), and the edit form SHALL show the hint 這位員工尚未建立登入帳號，其他欄位仍可修改 instead. Disable and enable SHALL send `PUT /api/employees/:id/account-status` with `{ status }`. After a successful write the console SHALL reload `GET /api/employees`, show the reloaded list, and show the same toasts and tab behavior as demo mode. Because backend responses can arrive in any order, a list read sent earlier (for example a background reload when the tab becomes visible during a write) SHALL NOT replace a list from a read sent later, including the reload after a write. When a write succeeds but the reload after it fails, the console SHALL apply only the change the backend confirmed (the added person from the response, the fields the edit sent with the values from the response, or the new status) to the list currently shown, keep every other row and every other field as shown (an edit never changes the status shown), mark the list as possibly out of date with 重試, and SHALL NOT show a list built from the read before the write; a list read sent before that reload SHALL NOT replace it either. While a disable or enable of a person has not finished (including the reload after the write), 啟用 and 停用 for that person SHALL be unavailable, also after leaving the person list and returning, the console SHALL NOT send a second status change for that person (it SHALL show the blocked toast 這位人員的帳號狀態正在更新，請等完成後再操作 instead of queueing one), and the actions for other people SHALL stay available. The 停用 button of the disable dialog SHALL be unavailable only while a status change of the person the dialog is for is pending, and the result of a status change SHALL close only the disable dialog of that same person: a dialog opened for another person in the meantime SHALL stay open and usable.

#### Scenario: Background reload during a write

- **WHEN** an administrator disables 林小華, the tab becomes visible again while the `PUT` is still waiting, and that background reload returns the list in which 林小華 is still active, either before the write finishes or after it
- **THEN** after the write finishes the toast 已停用「林小華」 is shown, 林小華 is listed under 已停用 and not in the active tab, and `PUT` is sent once

#### Scenario: Reload fails after a successful write

- **WHEN** an administrator disables 林小華, another administrator disables 王大明 while the `PUT` is still waiting, a background reload already shows 王大明 as disabled, the `PUT` succeeds and the reload after it fails
- **THEN** the toast 已停用「林小華」 is shown, both 林小華 and 王大明 are listed under 已停用, the list shows 無法讀取最新的人員資料，下面的名單不保證是最新的，請稍後按「重試」。, and `PUT` is sent once
- **AND** pressing 重試 sends only `GET /api/employees`

#### Scenario: Overlapping writes and a failed reload

- **WHEN** an edit of 林小華's job title is still waiting, a disable of 王大明 finishes and its reload succeeds, then the edit succeeds and the reload after it fails
- **THEN** the list shows 林小華's new job title and 王大明 under 已停用, and the list is marked as possibly out of date

#### Scenario: An earlier edit of the same person is applied after a later disable

- **WHEN** an edit of 林小華's job title succeeds while 林小華 is still active and the reload after it is still waiting, then 林小華 is disabled and the reload after the disable fails, and finally the reload after the edit fails too
- **THEN** 林小華 is listed only under 已停用 with the new job title, the list is marked as possibly out of date, and `PATCH` and `PUT` are each sent once
- **AND** pressing 重試 sends only `GET /api/employees` and removes the out-of-date notice

#### Scenario: One status change per person at a time

- **WHEN** an administrator enables 陳停用, the backend has already applied it but its response is still waiting, and a background reload shows 陳停用 as active
- **THEN** 停用 on 陳停用 is unavailable, also after opening an edit tab and returning to the person list, while 停用 on other people still works
- **AND** when the enable response finally arrives and the reload after it fails, the toast 已啟用「陳停用」 is shown, the list is marked as possibly out of date and 停用 on 陳停用 is available again; disabling 陳停用 then lists 陳停用 only under 已停用, and the status writes for 陳停用 are exactly `active` then `disabled`

#### Scenario: Disable dialogs of different people stay independent

- **WHEN** an administrator confirms disabling 林小華, closes the dialog with 取消 while the response is still waiting and opens the disable dialog of 王大明
- **THEN** 停用 in 王大明's dialog can be pressed, and when 林小華's response arrives (success or rejection) 王大明's dialog stays open and usable
- **AND** disabling 王大明 before or after 林小華's response arrives lists both people under 已停用 with exactly one `PUT` each

#### Scenario: Add a backend employee

- **WHEN** an administrator with the backend address set adds 周子涵 with 員工編號 E2001, Email `zihan.chou@company.com`, 初始密碼 `Start2026!`, role 員工, department 資訊部 and phone `0912345678`
- **THEN** `POST /api/employees` is sent with `employee_no` E2001, `job_grade_id` of `employee`, `department_id` of `it`, `phone` `0912-345-678` and `job_title` `null`, the add tab closes, the toast 已新增「周子涵」 is shown and the reloaded list contains 周子涵

#### Scenario: Edit sends only changed fields

- **WHEN** an administrator edits a backend employee, changes only 職稱 to 資深業務專員 and saves
- **THEN** `PATCH /api/employees/:id` is sent with body `{ job_title: "資深業務專員" }` only, and the toast 已儲存「<name>」的資料 is shown

#### Scenario: Email read-only on edit

- **WHEN** an administrator opens the edit tab of a backend employee
- **THEN** the Email field cannot be changed and shows Email 是登入帳號，建立後不能修改

#### Scenario: Employee without a login account

- **WHEN** the backend list contains an employee whose Email is `null` (no login account yet)
- **THEN** the row shows 尚未建立登入帳號 instead of 重設密碼, 停用 and 啟用, and 編輯 is still available
- **AND** the edit form shows an empty read-only Email with the hint 這位員工尚未建立登入帳號，其他欄位仍可修改, does not check Email, and changing only 職稱 sends `PATCH` with only `job_title`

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


<!-- @trace
source: admin-employees-api-write
updated: 2026-12-31
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/employeesApi.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/types.ts
  - src/features/admin/data/usersStore.ts
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
tests:
  - src/features/admin/data/employeesApi.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/apiList.dom.test.tsx
  - src/features/admin/pages/apiWrite.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
-->

---
### Requirement: Reset password in API mode

When the backend address is set, 重設密碼 SHALL open the dialog 重設密碼 with the text 設定新密碼後，<name> 下次登入時必須改密碼。, the fields 新密碼 and 確認新密碼, and the buttons 取消 and 重設密碼. Pressing 重設密碼 SHALL show 請輸入新密碼 when the new password is empty, 密碼至少 8 字 below 8 characters, 密碼最多 128 字 above 128 characters, and 兩次輸入的密碼不一致 when the two fields differ, sending nothing. A passing submit SHALL send `PUT /api/employees/:id/password` with `{ new_password }`, disable the dialog buttons while waiting, and on success close the dialog and show the toast 已重設「<name>」的密碼. On failure the dialog SHALL stay open and show the reason. The typed passwords SHALL NOT be written to any browser storage. The backend does not accept resetting one's own password through this API (`PUT /api/auth/password` is used instead), so on the signed-in user's own row 重設密碼 SHALL be replaced by 變更密碼, which opens `/account/security/password` and sends nothing.

#### Scenario: Reset a password

- **WHEN** an administrator opens 重設密碼 on a backend employee 林小華, types `NewPass2026` twice and presses 重設密碼
- **THEN** `PUT /api/employees/<id>/password` is sent with `{ new_password: "NewPass2026" }`, the dialog closes and the toast 已重設「林小華」的密碼 is shown

#### Scenario: Passwords differ

- **WHEN** the two password fields differ and the administrator presses 重設密碼
- **THEN** 兩次輸入的密碼不一致 is shown and no request is sent

#### Scenario: Own password in API mode

- **WHEN** an administrator with the backend address set looks at their own row in the person list
- **THEN** the row shows 變更密碼 instead of 重設密碼, pressing it opens `/account/security/password`, and no request is sent to the admin API


<!-- @trace
source: admin-employees-api-write
updated: 2026-12-31
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/employeesApi.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/types.ts
  - src/features/admin/data/usersStore.ts
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
tests:
  - src/features/admin/data/employeesApi.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/apiList.dom.test.tsx
  - src/features/admin/pages/apiWrite.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
-->

---
### Requirement: Backend write errors in API mode

When a backend write fails, the console SHALL keep the draft and the open tab (or the open dialog) and SHALL show the error as listed in the example; field errors appear under their field and other reasons appear where demo mode shows them (above the save button, in the 無法完成 toast for disable and enable, inside the reset password dialog). A rejected write SHALL NOT remove the list. When the request fails without a definite answer (no response, timeout or a 5xx status) the console SHALL NOT resend it, SHALL reload `GET /api/employees`, and SHALL show 無法確認這次的變更是否已儲存，名單已重新讀取，請確認後再操作. When that reload also fails, the console SHALL keep the list shown, mark it as possibly out of date with 重試 (which reloads the list only and never resends the write), and SHALL show 無法確認這次的變更是否已儲存，也無法重新讀取名單。請先重試讀取名單，再確認結果。 instead. When the backend answers 404 or 409 `MANAGER_EXISTS` and the reload after it fails, the console SHALL show the same error (for `MANAGER_EXISTS` the general reason without a manager name), keep the list currently shown without replacing it with the list read before the write, and mark it as possibly out of date. When the departments or job grades cannot be read, or the chosen department or role has no backend id, the console SHALL send no write and show 無法讀取後端的部門或角色資料，這次的變更沒有儲存，請稍後再試.

#### Scenario: Email already used

- **WHEN** the backend answers an add with 409 and code `EMAIL_TAKEN`
- **THEN** the Email field shows 這個 Email 已有人使用, the add tab stays open and the draft is kept

#### Scenario: No answer from the server

- **WHEN** an edit request gets no response
- **THEN** the request is not resent, the list is reloaded, and the reason 無法確認這次的變更是否已儲存，名單已重新讀取，請確認後再操作 is shown above the save button

#### Scenario: No answer and the list cannot be reloaded

- **WHEN** an edit request gets no response or a 5xx status and the reload of `GET /api/employees` after it also fails
- **THEN** the request is not resent, the draft and the edit tab are kept, the reason 無法確認這次的變更是否已儲存，也無法重新讀取名單。請先重試讀取名單，再確認結果。 is shown above the save button, and the list shows 無法讀取最新的人員資料，下面的名單不保證是最新的，請稍後按「重試」。
- **AND** pressing 重試 sends only `GET /api/employees`; when it succeeds the list is updated and the out-of-date notice disappears

#### Scenario: Rejected write and the list cannot be reloaded

- **WHEN** an administrator disables 林小華, a background reload already shows 王大明 as disabled, the backend answers the `PUT` with 404 and the reload after it also fails
- **THEN** the 無法完成 notice shows 這位人員已不存在，或人員資料已被其他分頁重設，這次的變更沒有儲存, 王大明 stays under 已停用, and the list is marked as possibly out of date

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

<!-- @trace
source: admin-employees-api-write
updated: 2026-12-31
code:
  - src/features/admin/AdminLayout.tsx
  - src/features/admin/adminContext.ts
  - src/features/admin/components/UserActionDialogs.tsx
  - src/features/admin/data/employeesApi.ts
  - src/features/admin/data/rules.ts
  - src/features/admin/data/types.ts
  - src/features/admin/data/usersStore.ts
  - src/features/admin/pages/UserFormPage.tsx
  - src/features/admin/pages/UserListPage.tsx
  - src/features/admin/tabs/openTabs.ts
tests:
  - src/features/admin/data/employeesApi.test.ts
  - src/features/admin/data/rules.test.ts
  - src/features/admin/pages/actions.dom.test.tsx
  - src/features/admin/pages/apiList.dom.test.tsx
  - src/features/admin/pages/apiWrite.dom.test.tsx
  - src/features/admin/tabs/openTabs.test.ts
-->