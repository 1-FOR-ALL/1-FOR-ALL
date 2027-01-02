# account-security Specification

## Purpose

Defines the password and privacy page: the password status with its three-month expiry, the recent login records, and changing the password with live rule checks, backed by front-end mock data, or by the backend API when `VITE_API_BASE_URL` is set.

## Requirements

### Requirement: Password status

The password and privacy page at `/account/security` SHALL show the page title 密碼與隱私 and a 密碼 section with 上次變更時間：`YYYY / MM / DD HH:mm`, the line 密碼每 3 個月須變更・下次到期日：`YYYY / MM / DD`, and a 變更密碼 button that navigates to `/account/security/password`. The last change time SHALL be the same one the login module uses to decide whether the password has expired: the time stored in localStorage `eip.login.v1` when the user has changed the password in this browser (on the change password page, the forced change page or by a reset link), otherwise the login module's default (one month before the page was opened; four months for user 16). When the password is changed in another browser tab, the page SHALL show the new last change time without a reload. The due date SHALL be the last change date plus 3 calendar months, clamped to the last day of the month when that day does not exist.

#### Scenario: Default status

- **WHEN** on 2026-12-15 10:00 user 9, who has not changed the password in this browser, opens `/account/security`
- **THEN** the page shows 上次變更時間：2026 / 11 / 15 10:00 and 下次到期日：2027 / 02 / 15

#### Scenario: Changed on the login pages

- **WHEN** user 9 reset the password by a reset link on 2026-12-10 09:30 and opens `/account/security`
- **THEN** the page shows 上次變更時間：2026 / 12 / 10 09:30

#### Scenario: Changed in another tab

- **WHEN** `/account/security` is open and another tab changes user 9's password on 2026-12-12 08:00
- **THEN** the page shows 上次變更時間：2026 / 12 / 12 08:00 without a reload

##### Example: due date calculation

| Last change | Due date   |
| ----------- | ---------- |
| 2026-09-15  | 2026-12-15 |
| 2026-11-30  | 2027-02-28 |
| 2027-11-30  | 2028-02-29 |
| 2026-12-31  | 2027-03-31 |

<!-- @trace
source: account-shared-password
updated: 2026-12-15
code:
  - .spectra/snapshots/2026-12-14-login-auth-integration/active/.openspec.yaml
  - .spectra/snapshots/2026-12-14-account-real-logout/specs/account-navigation/spec.md
  - .spectra/snapshots/2026-12-14-login-auth-integration/specs/login-password-reset/spec.md
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/created_specs.json
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/active/.openspec.yaml
  - .spectra/snapshots/2026-12-14-login-auth-integration/specs/login-password-expiry/spec.md
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/modified_specs.json
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/specs/login-password-reset/spec.md
  - .spectra/snapshots/2026-12-14-account-real-logout/modified_specs.json
  - .spectra/snapshots/2026-12-14-login-auth-integration/created_specs.json
  - .spectra/touched/account-shared-password.lock
  - .spectra/snapshots/2026-12-14-account-real-logout/active/.openspec.yaml
  - .spectra/snapshots/2026-12-14-account-real-logout/created_specs.json
  - .spectra/snapshots/2026-12-14-login-auth-integration/modified_specs.json
  - .spectra.yaml
  - .spectra/snapshots/2026-12-14-login-auth-integration/specs/login-signin/spec.md
-->

---
### Requirement: Login records

The page SHALL show a 登入紀錄 section labelled 顯示最近 7 筆 with a table of columns 登入時間, 裝置 / 瀏覽器, IP 位址 and 狀態. Without `VITE_API_BASE_URL` it SHALL list at most 7 records from the account module mock, newest first, with time shown as `YYYY/MM/DD HH:mm`. Status SHALL be shown as 成功 or 失敗, with 失敗 visually marked as an error. Because the demo records are fixed data shared by every account and actual sign-ins are not recorded, the section SHALL show the note 示範資料：以下為固定的範例紀錄，不會記錄實際登入。 in demo mode only.

#### Scenario: Marked as demo data

- **WHEN** `VITE_API_BASE_URL` is not set and any account opens the page
- **THEN** the 登入紀錄 section shows 示範資料：以下為固定的範例紀錄，不會記錄實際登入。

#### Scenario: Newest first

- **WHEN** the mock contains records at `2026-11-20 09:10`, `2026-11-24 09:12` and `2026-11-22 22:05`
- **THEN** the table lists them in the order 2026/11/24 09:12, 2026/11/22 22:05, 2026/11/20 09:10

#### Scenario: More than 7 records

- **WHEN** the mock contains 9 records for the user
- **THEN** only the 7 newest are shown


<!-- @trace
source: account-login-records-api
updated: 2027-01-02
code:
  - src/features/account/data/accountMock.ts
  - src/features/account/data/loginRecordsApi.ts
  - src/features/account/data/useApiLoginRecords.ts
  - src/features/account/data/userAgent.ts
  - src/features/account/dates.ts
  - src/features/account/pages/SecurityPage.tsx
tests:
  - src/features/account/data/userAgent.test.ts
  - src/features/account/pages/apiLoginRecords.dom.test.tsx
  - src/features/account/pages/apiPassword.dom.test.tsx
  - src/features/account/pages/security.dom.test.tsx
-->

---
### Requirement: Password rules checklist

The change password page at `/account/security/password` SHALL show the page title 變更密碼, required fields 舊密碼, 新密碼 and 確認新密碼 (masked), the hint 請再次輸入新密碼 under 確認新密碼, and a 密碼規則 panel listing: 至少 8 個字元, 包含大寫英文字母, 包含小寫英文字母, 包含數字, 包含特殊符號（如 ! @ # $）, 不可與目前密碼相同. While 新密碼 is empty every rule SHALL show a neutral bullet; once it is not empty each rule SHALL show ✓ when met or ✕ in red when not met, updating on every keystroke. A special symbol SHALL be any character that is not an English letter, a digit or whitespace. The last rule SHALL compare against the user's current password only, the same rule as the backend (which keeps no password history); an earlier password MAY be used again. While the password data cannot be read, the last rule SHALL show the neutral bullet even when 新密碼 is not empty, and SHALL be checked against the stored passwords, keeping the typed value, once the data can be read again; the other rules SHALL keep updating.

#### Scenario: Live checklist

- **WHEN** the user types `abc1234` in 新密碼
- **THEN** 至少 8 個字元, 包含大寫英文字母 and 包含特殊符號 show ✕ and the other three rules show ✓

##### Example: rule evaluation

| New password     | Unmet rules           |
| ---------------- | --------------------- |
| `Abcdef1!`       | none                  |
| `abcdef1!`       | 包含大寫英文字母      |
| `Abcdefg!`       | 包含數字              |
| `Abcdefg1`       | 包含特殊符號          |
| `Ab1!`           | 至少 8 個字元         |
| current password | 不可與目前密碼相同     |

<!-- @trace
source: account-info
updated: 2026-12-08
code:
  - src/features/account/dates.ts
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/tabs/useAccountTabs.ts
  - src/features/account/pages/SecurityPage.tsx
  - src/features/account/components/cropGeometry.ts
  - src/features/account/validation.ts
  - src/features/account/AccountLayout.tsx
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/tabs/openTabs.ts
  - src/features/account/profileText.ts
  - src/features/account/AccountTabsOutlet.tsx
  - src/features/account/components/ui.tsx
  - src/features/account/components/AvatarCropDialog.tsx
  - src/features/account/routes.ts
  - src/features/account/logout.tsx
  - src/features/account/data/accountStore.ts
  - package.json
  - src/features/account/tabs/topBarTabs.ts
  - src/features/account/pages/PasswordChangePage.tsx
  - src/features/account/data/useAccount.ts
  - src/features/account/childRoutes.tsx
  - src/features/account/data/accountMock.ts
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/tabs/activeTab.ts
  - src/features/account/module.tsx
tests:
  - src/features/account/test/memoryStorage.ts
  - src/features/account/tabs/openTabs.test.ts
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/components/cropGeometry.test.ts
  - src/features/account/pages/navigation.dom.test.tsx
  - src/features/account/pages/security.dom.test.tsx
  - src/features/account/validation.test.ts
  - src/features/account/data/accountStore.test.ts
  - src/features/account/dates.test.ts
  - src/features/account/test/mountApp.tsx
-->

---
### Requirement: Change password validation

On 送出 the system SHALL first check the form: each empty field SHALL show its own message (請輸入舊密碼, 請輸入新密碼, 請再次輸入新密碼); a new password failing any rule SHALL show 新密碼未符合密碼規則，請參考右側說明 under 新密碼 and a banner 新密碼不符合規則 with 尚未符合： followed by the unmet rule names joined by 、; a confirmation different from the new password SHALL show 兩次輸入的新密碼不一致 under 確認新密碼. Only when the form passes SHALL the system compare 舊密碼 with the current password; a mismatch SHALL show 舊密碼錯誤，請重新輸入 under 舊密碼 and a banner 舊密碼錯誤 with 請確認舊密碼後重新輸入. Nothing SHALL be saved while any error is shown. A field's message SHALL clear when the user edits that field.

#### Scenario: New password breaks rules

- **WHEN** the user submits 新密碼 `abcdef1` with matching confirmation
- **THEN** the banner shows 新密碼不符合規則 尚未符合：至少 8 個字元、包含大寫英文字母、包含特殊符號 and the password is unchanged

#### Scenario: Wrong old password

- **WHEN** the user submits a wrong 舊密碼 and a valid matching new password
- **THEN** 舊密碼 shows 舊密碼錯誤，請重新輸入, the banner shows 舊密碼錯誤, and the password is unchanged

#### Scenario: Confirmation mismatch

- **WHEN** 新密碼 is `Abcdef1!` and 確認新密碼 is `Abcdef1?`
- **THEN** 確認新密碼 shows 兩次輸入的新密碼不一致

<!-- @trace
source: account-info
updated: 2026-12-08
code:
  - src/features/account/dates.ts
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/tabs/useAccountTabs.ts
  - src/features/account/pages/SecurityPage.tsx
  - src/features/account/components/cropGeometry.ts
  - src/features/account/validation.ts
  - src/features/account/AccountLayout.tsx
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/tabs/openTabs.ts
  - src/features/account/profileText.ts
  - src/features/account/AccountTabsOutlet.tsx
  - src/features/account/components/ui.tsx
  - src/features/account/components/AvatarCropDialog.tsx
  - src/features/account/routes.ts
  - src/features/account/logout.tsx
  - src/features/account/data/accountStore.ts
  - package.json
  - src/features/account/tabs/topBarTabs.ts
  - src/features/account/pages/PasswordChangePage.tsx
  - src/features/account/data/useAccount.ts
  - src/features/account/childRoutes.tsx
  - src/features/account/data/accountMock.ts
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/tabs/activeTab.ts
  - src/features/account/module.tsx
tests:
  - src/features/account/test/memoryStorage.ts
  - src/features/account/tabs/openTabs.test.ts
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/components/cropGeometry.test.ts
  - src/features/account/pages/navigation.dom.test.tsx
  - src/features/account/pages/security.dom.test.tsx
  - src/features/account/validation.test.ts
  - src/features/account/data/accountStore.test.ts
  - src/features/account/dates.test.ts
  - src/features/account/test/mountApp.tsx
-->

---
### Requirement: Successful password change

When validation passes, the system SHALL compare 舊密碼 with the current password and, when it matches, store for the current user in localStorage `eip.login.v1` (the login module's password data) the new password as the only stored password and the change time as now, then open a dialog titled 密碼已變更 with the text 新密碼已生效，下次須變更日期為 `YYYY / MM / DD`。 and a single 確定 button. The new password SHALL be the one required by the sign-in page from then on, and the old password SHALL no longer sign in. The dialog SHALL NOT count down or log the user out; the user stays signed in. When the password was changed elsewhere (for example in another tab) after the form was filled, the system SHALL check 舊密碼 and 不可與目前密碼相同 against the latest saved data, and show the same errors as Change password validation instead of saving. When the save fails, the page SHALL show a banner 儲存失敗 with the storage failure message and nothing SHALL change. 確定 SHALL clear the form and navigate to `/account/security`, which shows the new last change time and due date. 取消 on the change password page SHALL clear the form and navigate to `/account/security` without saving. Passwords saved in `eip.account.v1` by earlier versions SHALL be ignored.

#### Scenario: Change password

- **WHEN** on 2026-12-08 14:00 the user submits the correct 舊密碼 and new password `Abcdef1!` twice
- **THEN** the 密碼已變更 dialog shows 下次須變更日期為 2027 / 03 / 08
- **AND** after 確定 the page `/account/security` shows 上次變更時間：2026 / 12 / 08 14:00

#### Scenario: Sign in with the new password

- **WHEN** user 9 changed the password from `Passw0rd!` to `Abcdef1!` on the change password page
- **THEN** signing in as `user009` with `Abcdef1!` succeeds and signing in with `Passw0rd!` fails

#### Scenario: Current password reused, earlier password allowed

- **WHEN** the user changed the password from `Passw0rd!` to `Abcdef1!` and then types `Abcdef1!`, then `Passw0rd!`, as the new password
- **THEN** the rule 不可與目前密碼相同 shows ✕ for `Abcdef1!` and ✓ for `Passw0rd!`, and changing back to `Passw0rd!` succeeds

#### Scenario: New password becomes the old password

- **WHEN** the user changed the password to `Abcdef1!` and opens 變更密碼 again
- **THEN** submitting `Abcdef1!` as 舊密碼 passes the old password check

#### Scenario: Password changed in another tab meanwhile

- **WHEN** the change password page is filled with 舊密碼 `Passw0rd!` and another tab changes the password to `Abcdef1!` before 送出
- **THEN** 送出 shows 舊密碼錯誤，請重新輸入 and the password stays `Abcdef1!`

#### Scenario: Save fails

- **WHEN** the browser storage is full and the user submits a valid change
- **THEN** the banner shows 儲存失敗 無法儲存，瀏覽器儲存空間不足, no dialog opens, and `Passw0rd!` is still the current password

#### Scenario: Earlier saved password ignored

- **WHEN** `eip.account.v1` holds `{"9":{"passwords":["Old1234!"]}}` from an earlier version and user 9 opens the change password page
- **THEN** submitting `Old1234!` as 舊密碼 shows 舊密碼錯誤，請重新輸入 and `Passw0rd!` passes the old password check

<!-- @trace
source: account-shared-password
updated: 2026-12-15
code:
  - .spectra/snapshots/2026-12-14-login-auth-integration/active/.openspec.yaml
  - .spectra/snapshots/2026-12-14-account-real-logout/specs/account-navigation/spec.md
  - .spectra/snapshots/2026-12-14-login-auth-integration/specs/login-password-reset/spec.md
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/created_specs.json
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/active/.openspec.yaml
  - .spectra/snapshots/2026-12-14-login-auth-integration/specs/login-password-expiry/spec.md
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/modified_specs.json
  - .spectra/snapshots/2026-12-14-login-sent-link-and-dialog-focus/specs/login-password-reset/spec.md
  - .spectra/snapshots/2026-12-14-account-real-logout/modified_specs.json
  - .spectra/snapshots/2026-12-14-login-auth-integration/created_specs.json
  - .spectra/touched/account-shared-password.lock
  - .spectra/snapshots/2026-12-14-account-real-logout/active/.openspec.yaml
  - .spectra/snapshots/2026-12-14-account-real-logout/created_specs.json
  - .spectra/snapshots/2026-12-14-login-auth-integration/modified_specs.json
  - .spectra.yaml
  - .spectra/snapshots/2026-12-14-login-auth-integration/specs/login-signin/spec.md
-->

---
### Requirement: Backend mode password status and change

When `VITE_API_BASE_URL` is set, the password status and the change password page SHALL use the backend instead of the login module's mock data in localStorage `eip.login.v1`. The backend has no three-month expiry rule (1-FOR-ALL/F2E05_projectData#1), so backend mode SHALL NOT show a due date or the line 密碼每 3 個月須變更.

- The last change time SHALL come from `password_changed_at` of `GET /api/auth/me`, shown in local time as 上次變更時間：`YYYY / MM / DD HH:mm`; `null` SHALL show 上次變更時間：尚未變更過密碼, and a missing or malformed field SHALL show 上次變更時間：—. While loading the page shows 正在讀取密碼資料…; when the request fails it shows 目前無法取得密碼資料，請稍後再試 with a 重新讀取 button. The time SHALL be fetched again after a password change in this tab and whenever the tab becomes active again. When fetching again fails after an earlier success, the page SHALL keep the earlier time and show 目前無法取得最新的密碼資料，上次變更時間可能不是最新的 with a 重新讀取 button; a later successful fetch SHALL remove the notice.
- The change password page SHALL send `PUT /api/auth/password` with `current_password` and `new_password` using the current sign-in token, and keep the user signed in on success. The rule 不可與目前密碼相同 SHALL be judged against the typed old password; the new password SHALL be at most 128 characters.
- A 400 response without field errors SHALL show 舊密碼錯誤，請重新輸入 with a banner that repeated wrong old passwords temporarily lock the account. A 400 response with field errors SHALL show 新密碼未符合密碼規則.
- Only an explicit success response SHALL count as success. When the request fails without a clear answer (connection lost, timeout or 5xx), the page SHALL show 無法確認密碼是否已變更 and disable the fields and the submit button. The lock SHALL stay for this user while the same sign-in token is in use — after leaving and opening the page again, after a reload, and in other tabs — and the status page SHALL show the same notice; it SHALL end only when the user signs in again (a different token), which confirms one of the passwords. The lock SHALL be kept in localStorage `eip.account.passwordOutcomeUnknown.v1` as a hash of the token per user (falling back to memory when localStorage cannot be written) and SHALL NOT store the typed passwords or the token. The page SHALL NOT use the last change time to decide the result: the backend cannot report the result of one request, another device may have changed the password, and the request may still be in progress.
- While a change request is pending, leaving the change password page and opening it again SHALL keep the submit button disabled and SHALL NOT send another request for the same user; when the pending request finishes, the page shows its result.
- When the request finishes after the user left the change password page, the status page SHALL show the result (密碼已變更 or 密碼尚未變更 with the reason) until the user chooses 知道了, and opening the change password page SHALL show it once. A result shown on either page SHALL NOT be shown again.
- A refresh of the last change time that was cancelled (a newer refresh started, or the page left) SHALL NOT overwrite the result of a newer refresh, whether it succeeds or fails.
- The success dialog SHALL read 新密碼已生效，下次登入請使用新密碼。 without a due date.

#### Scenario: Backend status

- **WHEN** `GET /api/auth/me` returns `password_changed_at` `2026-12-01T02:00:00.000Z` and the user opens `/account/security`
- **THEN** the page shows 上次變更時間 in local time and no due date

#### Scenario: Backend change

- **WHEN** the user submits a valid change and `PUT /api/auth/password` returns 204
- **THEN** the success dialog opens without a due date, localStorage `eip.login.v1` is untouched, and after 確定 the status page shows the new last change time

#### Scenario: Result unknown

- **WHEN** the connection is lost after sending the change, even if `GET /api/auth/me` now returns a different `password_changed_at`
- **THEN** the page shows 無法確認密碼是否已變更, the success dialog does not open, and the submit button stays disabled

#### Scenario: Result unknown is kept until signing in again

- **WHEN** the result was unknown, and the user goes back to the status page, opens the change password page again or reloads, with the same sign-in token
- **THEN** both pages show 無法確認密碼是否已變更 and the submit button stays disabled; after signing in again the change password page can be submitted

#### Scenario: Request finishes after leaving

- **WHEN** the user submits, chooses 取消 before the backend answers, and the backend then answers 204 or 400 (wrong old password)
- **THEN** the status page shows 密碼已變更 or 密碼尚未變更 with 舊密碼錯誤 until 知道了 is chosen; when the connection was lost instead, it shows 無法確認密碼是否已變更 and the change password page stays locked

#### Scenario: Leaving while the request is pending

- **WHEN** the user submits, chooses 取消 before the backend answers, and opens the change password page again
- **THEN** the submit button is disabled, no second `PUT /api/auth/password` is sent, and the success dialog opens when the first request returns 204

#### Scenario: Refresh fails after an earlier success

- **WHEN** the status page showed a last change time, and fetching it again fails after switching back to the tab
- **THEN** the page keeps the earlier time and shows that it may be outdated with a 重新讀取 button

---
### Requirement: Backend mode login records

When `VITE_API_BASE_URL` is set, the 登入紀錄 section SHALL come from `GET /api/auth/me/login-records?limit=7` (1-FOR-ALL/F2E05_projectData#23) sent with the current sign-in token, and SHALL NOT show the demo data note. The table SHALL keep the columns, the `YYYY/MM/DD HH:mm` time format and the 成功 / 失敗 marking of demo mode.

- Records SHALL be listed in the order the backend returns them (newest first), at most 7.
- `logged_in_at` (UTC) SHALL be shown in local time; a value that cannot be parsed SHALL show `—`.
- 裝置 / 瀏覽器 SHALL be `<OS> / <browser>` derived from `user_agent`. OS SHALL be one of iPhone, iPad, Android, Windows, ChromeOS, macOS, Linux, checked in that order, else Unknown. Browser SHALL be one of Edge, Opera, Samsung Internet, Firefox, Chrome, Safari, checked in that order, else Unknown. When both are Unknown the cell SHALL show Unknown. A `null` or empty `user_agent` SHALL show `—`.
- A `null` or empty `ip` SHALL show `—`.
- `success: true` SHALL show 成功; any other value SHALL show 失敗.
- While the first request is pending the section SHALL show 正在讀取登入紀錄…. When it fails (connection lost, timeout, 5xx, or a response whose `data` is not an array) the section SHALL show 目前無法取得登入紀錄，請稍後再試 with a 重新讀取 button. A 403 response with code `PASSWORD_CHANGE_REQUIRED` SHALL show 請先變更密碼後再查看登入紀錄 without a 重新讀取 button. An empty array SHALL show 目前沒有登入紀錄. A 401 response SHALL leave the section unchanged, because the shared sign-in flow signs the user out.
- The records SHALL be fetched again when the tab becomes active again, after a password change in this tab, and when 重新讀取 is chosen. When fetching again fails after an earlier success, the section SHALL keep the earlier records and show 目前無法取得最新的登入紀錄，以下可能不是最新的 with a 重新讀取 button; a later successful fetch SHALL remove the notice. A cancelled request (a newer fetch started, or the page left) SHALL NOT overwrite the result of a newer one.

#### Scenario: Backend records

- **WHEN** the backend returns a successful record at `2026-12-31T01:12:00.000Z` from `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36` with IP `203.0.113.24`, followed by a failed record with `null` user agent and `null` IP
- **THEN** the first row shows the time in local time, Windows / Chrome, 203.0.113.24 and 成功; the second row shows — for 裝置 / 瀏覽器 and IP 位址 and 失敗; the demo data note is not shown

#### Scenario: Device label

- **WHEN** `user_agent` is an iPad Safari, an Android Samsung Internet, a Windows Edge, a macOS Firefox or an unrecognised string
- **THEN** the cell shows iPad / Safari, Android / Samsung Internet, Windows / Edge, macOS / Firefox or Unknown respectively

#### Scenario: No records yet

- **WHEN** the backend returns an empty array
- **THEN** the section shows 目前沒有登入紀錄

#### Scenario: Loading and failure

- **WHEN** the request is pending, and then fails with a connection error
- **THEN** the section shows 正在讀取登入紀錄…, then 目前無法取得登入紀錄，請稍後再試; choosing 重新讀取 sends the request again and shows the records when it succeeds

#### Scenario: Password change required

- **WHEN** the backend answers 403 with code `PASSWORD_CHANGE_REQUIRED`
- **THEN** the section shows 請先變更密碼後再查看登入紀錄 without a 重新讀取 button

#### Scenario: Refresh when returning to the tab

- **WHEN** the records were shown, the user switches to another tab and back, and the new request fails
- **THEN** a second request is sent, the earlier records stay, and 目前無法取得最新的登入紀錄，以下可能不是最新的 is shown with a 重新讀取 button

#### Scenario: Refresh after changing the password

- **WHEN** the section shows 請先變更密碼後再查看登入紀錄 and the password is then changed successfully in this tab
- **THEN** the records are fetched again and shown without leaving the page

#### Scenario: Sign-in expired

- **WHEN** the records were shown and fetching them again answers 401
- **THEN** the table stays as it was and no failure notice is shown

#### Scenario: Demo mode unchanged

- **WHEN** `VITE_API_BASE_URL` is not set
- **THEN** no request to `/api/auth/me/login-records` is sent and the section shows the mock records with the demo data note

<!-- @trace
source: account-login-records-api
updated: 2027-01-02
code:
  - src/features/account/data/accountMock.ts
  - src/features/account/data/loginRecordsApi.ts
  - src/features/account/data/passwordApi.ts
  - src/features/account/data/useApiLoginRecords.ts
  - src/features/account/data/userAgent.ts
  - src/features/account/dates.ts
  - src/features/account/pages/SecurityPage.tsx
tests:
  - src/features/account/data/userAgent.test.ts
  - src/features/account/pages/apiLoginRecords.dom.test.tsx
  - src/features/account/pages/apiPassword.dom.test.tsx
  - src/features/account/pages/security.dom.test.tsx
-->