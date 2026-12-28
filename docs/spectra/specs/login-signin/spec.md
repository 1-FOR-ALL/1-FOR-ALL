# login-signin Specification

## Purpose

Defines the sign-in page, failed-attempt counting with a one-minute lockout, and how the login module keeps and clears the signed-in state, using front-end mock data until a backend exists.

## Requirements

### Requirement: Sign-in page

The login module SHALL provide a sign-in page at `/login` showing the brand title 1 FOR ALL, the subtitle 企業資訊入口, a 帳號 field, a 密碼 field (masked), a 忘記密碼？ text button that navigates to `/forgot-password`, and a full-width 登入 button. Pressing Enter in either field SHALL submit like the 登入 button. The username SHALL be matched case-insensitively after trimming surrounding spaces; usernames are `user` followed by the shared mock user id padded to three digits (`user001` to `user016`), and every account's initial password is `Passw0rd!`. A successful sign-in with a password that is not expired SHALL call `useAuth().signIn(userId)` and navigate with history replace to the location state `from` when it is a path starting with `/` and not starting with `//`, and to `/` otherwise.

#### Scenario: Successful sign-in

- **WHEN** a user enters `user009` and `Passw0rd!` and presses 登入, and the password is not expired
- **THEN** `useAuth().userId` is 9 and the app navigates to `/`

#### Scenario: Return to the original page

- **WHEN** a signed-out visitor opens `/approvals`, is redirected to `/login`, and signs in as `user009` with `Passw0rd!`
- **THEN** `useAuth().userId` is 9 and the location is `/approvals`

#### Scenario: Empty fields

- **WHEN** the user presses 登入 with an empty 帳號 or 密碼
- **THEN** the empty field shows 請輸入帳號 or 請輸入密碼, no attempt is counted, and the page stays on `/login`

##### Example: username matching

| Input | Signs in as |
| ----- | ----------- |
| `user009` | user 9 |
| ` USER009 ` | user 9 |
| `user9` | no account (invalid) |
| `user017` | no account (invalid) |


<!-- @trace
source: login-auth-integration
updated: 2026-12-14
code:
  - src/features/login/components/NewPasswordForm.tsx
  - src/features/login/data/accounts.ts
  - src/features/login/data/loginService.ts
  - src/features/login/data/loginServiceContext.ts
  - src/features/login/module.tsx
  - src/features/login/pages/ForceChangePasswordPage.tsx
  - src/features/login/pages/ResetMailPage.tsx
  - src/features/login/pages/ResetPasswordPage.tsx
  - src/features/login/pages/SignInPage.tsx
  - src/features/login/paths.ts
  - src/features/login/routes.tsx
tests:
  - src/features/login/data/accounts.test.ts
  - src/features/login/data/loginService.test.ts
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/pages/signIn.dom.test.tsx
  - src/features/login/pages/site.dom.test.tsx
  - src/features/login/test/AuthProbe.tsx
  - src/features/login/test/memoryStorage.ts
  - src/features/login/test/mountLogin.tsx
-->

---
### Requirement: Failed attempts and lockout

The login service SHALL count consecutive failed attempts per entered username, including usernames that do not exist, and show the same message for both. After a failed attempt with fewer than 5 consecutive failures, the page SHALL show an error banner with the title 帳號或密碼錯誤 and the message 剩餘嘗試次數 N 次，連續錯誤 5 次將暫時鎖定 1 分鐘。, show 帳號或密碼錯誤，請重新輸入 under the password field, and clear the password field. The 5th consecutive failure SHALL lock that username for 1 minute. While locked, the page SHALL show the banner 帳號已暫時鎖定 with 連續輸入錯誤 5 次，請於 1 分鐘後再試。, disable both fields and the 登入 button, and replace 忘記密碼？ with a secondary button 改用 Email 重設密碼 that navigates to `/forgot-password`. When the lock expires, or another tab of the same browser clears it by a successful password reset, the page SHALL become usable again without reloading (it checks the stored lock every second), and the count SHALL restart from zero. A successful sign-in or a successful password reset SHALL clear the count and any lock for that username. The lock SHALL survive a page reload. When a username is locked on the sign-in page, the page SHALL record it in its location state (keeping `from` and any notice); reloading the page while that lock is active SHALL show the locked state at once, with the username filled in, without waiting for another submission. Failure records whose lock has expired, including those of usernames that do not exist, SHALL be removed on the next sign-in attempt.

#### Scenario: Remaining attempts

- **WHEN** the user enters a wrong password for `user009` for the first time
- **THEN** the banner shows 剩餘嘗試次數 4 次，連續錯誤 5 次將暫時鎖定 1 分鐘。 and the password field is empty

#### Scenario: Lockout and recovery

- **WHEN** the 5th consecutive wrong password for `user009` is submitted at 10:00:00
- **THEN** the page shows 帳號已暫時鎖定, the fields and 登入 are disabled, and at 10:01:00 the fields are enabled again without a reload

#### Scenario: Reload during lockout

- **WHEN** a visitor sent to `/login` from `/approvals` locks `user009` at 10:00:00 and reloads the sign-in page at 10:00:30
- **THEN** the page shows 帳號已暫時鎖定 with `user009` filled in and the fields and 登入 disabled; after reloading at 10:01:00 the form is usable, and signing in navigates to `/approvals`

#### Scenario: Another tab resets the password during lockout

- **WHEN** a visitor sent to `/login` from `/approvals` locks `user009` at 10:00:00, and another tab of the same browser resets user 9's password to `Abcdef1!` at 10:00:09
- **THEN** within a second the banner disappears and the fields are enabled with `user009` kept, and signing in with `Abcdef1!` navigates to `/approvals`

##### Example: attempt counting

| Consecutive failures | Result |
| -------------------- | ------ |
| 1 | invalid, remaining 4 |
| 4 | invalid, remaining 1 |
| 5 | locked until +1 minute |
| 2 then correct password | signed in, count reset to 0 |


<!-- @trace
source: login-pages
updated: 2026-12-08
code:
  - src/features/login/routes.tsx
  - src/features/login/data/LoginServiceProvider.tsx
  - src/features/login/paths.ts
  - src/features/login/pages/ForceChangePasswordPage.tsx
  - src/features/login/components/LinkExpired.tsx
  - src/features/login/pages/ForgotPasswordPage.tsx
  - src/features/login/pages/ResetMailPage.tsx
  - src/features/login/components/PasswordRulesPanel.tsx
  - src/features/login/data/loginService.ts
  - src/features/login/data/accounts.ts
  - src/features/login/pages/SignInPage.tsx
  - src/features/login/validation.ts
  - src/features/login/components/NewPasswordForm.tsx
  - src/features/login/data/loginServiceContext.ts
  - src/features/login/pages/ResetPasswordPage.tsx
  - src/features/login/dates.ts
  - src/features/login/pages/ResetSentPage.tsx
  - package.json
  - src/features/login/components/ui.tsx
tests:
  - src/features/login/test/memoryStorage.ts
  - src/features/login/data/accounts.test.ts
  - src/features/login/test/mountLogin.tsx
  - src/features/login/pages/signIn.dom.test.tsx
  - src/features/login/validation.test.ts
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/dates.test.ts
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/data/loginService.test.ts
-->

---
### Requirement: Sign-in state

The login module SHALL NOT keep its own signed-in state: the shared shell's `useAuth()` SHALL be the only record of who is signed in, and the login service SHALL NOT provide `signedInUserId()` or `signOut()`. A `session` field left in localStorage `eip.login.v1` by an earlier version SHALL be ignored. When localStorage holds no data or malformed data, the service SHALL start from the mock defaults. Nothing in the login module SHALL sign out a user who is signed in through `useAuth()`.

#### Scenario: Old session data is ignored

- **WHEN** `eip.login.v1` holds `{"session":{"userId":9}}` and `eip.auth.v1` is missing
- **THEN** the visitor is signed out and opening `/approvals` redirects to `/login`


<!-- @trace
source: login-auth-integration
updated: 2026-12-14
code:
  - src/features/login/components/NewPasswordForm.tsx
  - src/features/login/data/accounts.ts
  - src/features/login/data/loginService.ts
  - src/features/login/data/loginServiceContext.ts
  - src/features/login/module.tsx
  - src/features/login/pages/ForceChangePasswordPage.tsx
  - src/features/login/pages/ResetMailPage.tsx
  - src/features/login/pages/ResetPasswordPage.tsx
  - src/features/login/pages/SignInPage.tsx
  - src/features/login/paths.ts
  - src/features/login/routes.tsx
tests:
  - src/features/login/data/accounts.test.ts
  - src/features/login/data/loginService.test.ts
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/pages/signIn.dom.test.tsx
  - src/features/login/pages/site.dom.test.tsx
  - src/features/login/test/AuthProbe.tsx
  - src/features/login/test/memoryStorage.ts
  - src/features/login/test/mountLogin.tsx
-->

---
### Requirement: Login pages are registered as public pages

The login module SHALL register its pages through `featureModule.publicRoutes` in `src/features/login/module.tsx`, with no entries in `routes`: `/login` (index: sign-in page; child `change-password`), `/forgot-password` (index: forgot password page; children `sent` and `mail`), and `/reset-password`. These pages SHALL render through the site's real routes without the shared layout, and the fallback sign-in page SHALL NOT render.

#### Scenario: Site route shows the module sign-in page

- **WHEN** a signed-out visitor opens `/login` through the site routes built by `buildRootRoutes` with the login module registered
- **THEN** the page shows 1 FOR ALL with the 帳號 and 密碼 fields, the fallback heading is not shown, and no sidebar or top bar is rendered

##### Example: registered paths

| Path | Page |
| ---- | ---- |
| `/login` | sign-in page |
| `/login/change-password` | forced password change |
| `/forgot-password` | forgot password |
| `/forgot-password/sent` | link sent page |
| `/forgot-password/mail` | reset mail preview |
| `/reset-password` | set a new password |


<!-- @trace
source: login-auth-integration
updated: 2026-12-14
code:
  - src/features/login/components/NewPasswordForm.tsx
  - src/features/login/data/accounts.ts
  - src/features/login/data/loginService.ts
  - src/features/login/data/loginServiceContext.ts
  - src/features/login/module.tsx
  - src/features/login/pages/ForceChangePasswordPage.tsx
  - src/features/login/pages/ResetMailPage.tsx
  - src/features/login/pages/ResetPasswordPage.tsx
  - src/features/login/pages/SignInPage.tsx
  - src/features/login/paths.ts
  - src/features/login/routes.tsx
tests:
  - src/features/login/data/accounts.test.ts
  - src/features/login/data/loginService.test.ts
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/pages/signIn.dom.test.tsx
  - src/features/login/pages/site.dom.test.tsx
  - src/features/login/test/AuthProbe.tsx
  - src/features/login/test/memoryStorage.ts
  - src/features/login/test/mountLogin.tsx
-->

---
### Requirement: Signed-in visitor opening the sign-in page

When `useAuth().userId` is not null, opening `/login` SHALL NOT show the sign-in form; it SHALL navigate with history replace to the location state `from` when it is a path starting with `/` and not starting with `//`, and to `/` otherwise. This SHALL apply to `/login` only; `/login/change-password`, `/forgot-password` and `/reset-password` SHALL stay reachable for signed-in visitors.

#### Scenario: Signed-in visitor is sent onward

- **WHEN** a visitor signed in as user 9 opens `/login`
- **THEN** the sign-in form is not shown and the location becomes `/`

##### Example: redirect targets

| Location state `from` | Destination |
| --------------------- | ----------- |
| (none) | `/` |
| `/files?folder=3#top` | `/files?folder=3#top` |
| `//evil.example` | `/` |


<!-- @trace
source: login-auth-integration
updated: 2026-12-14
code:
  - src/features/login/components/NewPasswordForm.tsx
  - src/features/login/data/accounts.ts
  - src/features/login/data/loginService.ts
  - src/features/login/data/loginServiceContext.ts
  - src/features/login/module.tsx
  - src/features/login/pages/ForceChangePasswordPage.tsx
  - src/features/login/pages/ResetMailPage.tsx
  - src/features/login/pages/ResetPasswordPage.tsx
  - src/features/login/pages/SignInPage.tsx
  - src/features/login/paths.ts
  - src/features/login/routes.tsx
tests:
  - src/features/login/data/accounts.test.ts
  - src/features/login/data/loginService.test.ts
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/pages/signIn.dom.test.tsx
  - src/features/login/pages/site.dom.test.tsx
  - src/features/login/test/AuthProbe.tsx
  - src/features/login/test/memoryStorage.ts
  - src/features/login/test/mountLogin.tsx
-->

---
### Requirement: Storage failures

The login service SHALL save each change with a single localStorage write, so a failed write changes nothing. A write that fails with `QuotaExceededError` or `NS_ERROR_DOM_QUOTA_REACHED` SHALL be reported as 無法儲存，瀏覽器儲存空間不足; any other write failure SHALL be reported as 無法儲存，瀏覽器已封鎖本機儲存. When localStorage is unavailable (the browser blocks it), the service SHALL keep sign-in checks, failed attempts, locks, password change tickets and reset links in memory for the current page only, and every password change (forced change and reset) SHALL fail with 無法儲存，瀏覽器已封鎖本機儲存 without changing the password. When localStorage exists but a read throws, only that read SHALL fall back to memory and the next read SHALL try localStorage again; data written to memory meanwhile SHALL NOT overwrite the stored data. Each run of failing reads SHALL start from empty memory: once a read succeeds, data kept in memory during that run SHALL be dropped, so failed attempts counted during an earlier run do not return in a later one (without localStorage the memory lasts for the whole page). While a read throws, the reset link pages (the sent notice, the mail preview and 設定新密碼) SHALL NOT treat the link as invalid: they SHALL show 讀取失敗 with 目前讀不到瀏覽器裡的登入資料，讀取恢復後會自動更新。 and, after the login data can be read again, show the link's actual state on the same page without a reload. When 設定新密碼 has already shown its form for a valid link and a later read throws (for example the re-check on `pageshow`), the page SHALL keep the form and what the user typed, show the same 讀取失敗 notice above it, disable 確認重設 and show 不可與前 3 次密碼相同 as neutral; once the login data can be read again it SHALL re-enable 確認重設 with the input kept if the link is still valid, or show 連結已失效 and discard the input if it is not. The full-page 讀取失敗 SHALL only be shown when the page cannot read the link before showing the form. Once 設定新密碼 has confirmed that the link is no longer valid (expired or replaced), a later read that throws SHALL keep showing 連結已失效 and SHALL NOT bring the form back. When the link can be read but the password history read throws, 設定新密碼 SHALL treat it the same way: show the 讀取失敗 notice, disable 確認重設 and show 不可與前 3 次密碼相同 as neutral until the history can be read again. When the read throws only when 確認重設 is pressed, 設定新密碼 SHALL show the same 讀取失敗 notice instead of a save error, keep the input and disable 確認重設, and SHALL clear the notice on its own once the login data can be read again. An operation whose result must be saved (password change, forced change, reset, and a reset link request) SHALL fail with 無法儲存，目前讀不到瀏覽器裡的登入資料，請稍後再試 before comparing passwords or creating a link when its read throws, so a correct current password is never reported as wrong and no link is reported as sent that cannot be found later. A sign-in whose read throws while localStorage exists SHALL NOT compare the password, count a failed attempt, lock the account or issue a password change ticket, because the memory holds only the default password: the sign-in page SHALL show 讀取失敗 with 目前讀不到瀏覽器裡的登入資料，請稍後再試。, keep the typed username and password without a field error, and clear the banner on the next submit like a storage failure. While the lock cannot be read, a locked sign-in page SHALL stay locked, also when it is reloaded, until the lock is read as expired. Once the lock is read as expired, either by the every-second check or when the page opens, the page SHALL also remove the locked username from its location state, based on that same read rather than reading again (keeping `from` and the notice), so a later reload that cannot read the lock does not show the lockout again. Each page SHALL show the reported message as an error banner and stay on the current page. A message from an earlier failed attempt SHALL be cleared when the user submits again, before field validation runs, and SHALL NOT appear after a later successful save. A sign-in with the correct password for an account whose password is not expired SHALL succeed even when the write that clears its failed attempts fails, because that write only tidies stored data; the service SHALL then treat the account as having no failed attempts for the rest of the page and SHALL save that with its next successful write, keeping failed attempts recorded afterwards. The pending clear SHALL apply only to the failed-attempt record read when that sign-in succeeded (nothing is pending when there was none); a record written afterwards, by another tab or by this page, SHALL be kept even when its count and lock time equal the old record's. A pending clear SHALL survive reads that throw and writes that only reach memory, and SHALL be compared with the stored record once it can be read again. Each written failed-attempt record SHALL carry a new identifier for this; records saved without one by an earlier version SHALL still be read and cleared.

#### Scenario: Storage banner clears on the next submit

- **WHEN** signing in fails with 無法儲存，瀏覽器儲存空間不足 and the user submits again with an empty password
- **THEN** the password field shows 請輸入密碼 and no 無法儲存 banner is shown

#### Scenario: Full storage does not block a correct password

- **WHEN** user 9 has one failed attempt, `setItem` then throws `QuotaExceededError`, and user 9 signs in with `Passw0rd!`
- **THEN** sign-in succeeds and no 無法儲存 banner is shown; after storage recovers, the next wrong password leaves 4 remaining attempts

#### Scenario: Another tab's new failed attempt is kept

- **WHEN** user 9 has one failed attempt, tab A's `setItem` throws `QuotaExceededError` while user 9 signs in with `Passw0rd!`, storage recovers, tab B signs in user 9 with `Passw0rd!` and then with a wrong password, and tab A then saves a sign-in of user 1
- **THEN** user 9's failed attempt from tab B is kept, and the next wrong password leaves 3 remaining attempts

#### Scenario: Blocked storage does not pretend to reset

- **WHEN** localStorage is unavailable and user 9 submits a new password `Abcdef1!` on the reset page with a valid token
- **THEN** the page shows 無法儲存，瀏覽器已封鎖本機儲存, the dialog 密碼已重設 does not open, and signing in with `Passw0rd!` still succeeds

#### Scenario: Error clears after a successful retry

- **WHEN** a save fails once with 無法儲存，瀏覽器儲存空間不足 and the user submits again after storage recovers
- **THEN** the success dialog opens and no 無法儲存 banner is shown

#### Scenario: Sign-in is not checked while unreadable

- **WHEN** user 9 has changed the password to `Abcdef1!`, the next read throws once, and user 9 signs in with `Abcdef1!` (or with `Passw0rd!`)
- **THEN** the page shows 讀取失敗 目前讀不到瀏覽器裡的登入資料，請稍後再試。, the user is not signed in and no failed attempt is counted; submitting `Abcdef1!` again after recovery signs in, and `Passw0rd!` then leaves 4 remaining attempts

#### Scenario: Lockout stays while the lock cannot be read

- **WHEN** user 9 is locked out and every read throws when the lock expires
- **THEN** the fields stay disabled with 帳號已暫時鎖定, and they become enabled once a read succeeds and shows the lock as expired

#### Scenario: Lifted lockout does not return on reload

- **WHEN** user 9 was locked out on `/login` (with `from` `/files`), the lock was read as expired, and the page is reloaded while the read throws once
- **THEN** the fields are enabled with no banner, and the location state keeps `from` `/files` without the locked username

#### Scenario: Expired lock found when the page opens is cleared from the page state

- **WHEN** `/login` opens with the locked username `user009` (and `from` `/files`) in its location state after that lock has expired, and the page is later reloaded with that state while the read throws once
- **THEN** the fields are enabled, the location state keeps `from` `/files` without the locked username, and the reload shows no lockout

##### Example: failure classification

| Storage condition | Reported message | Password changed |
| ----------------- | ---------------- | ---------------- |
| `setItem` throws `QuotaExceededError` | 無法儲存，瀏覽器儲存空間不足 | no |
| `setItem` throws `SecurityError` | 無法儲存，瀏覽器已封鎖本機儲存 | no |
| localStorage unavailable | 無法儲存，瀏覽器已封鎖本機儲存 | no |
| `getItem` throws | 無法儲存，目前讀不到瀏覽器裡的登入資料，請稍後再試 (on password change, reset or reset link request) | no |
| `getItem` throws on sign-in | 讀取失敗 目前讀不到瀏覽器裡的登入資料，請稍後再試。 (password not compared, no attempt counted) | no |

<!-- @trace
source: login-auth-integration
updated: 2026-12-14
code:
  - src/features/login/components/NewPasswordForm.tsx
  - src/features/login/data/accounts.ts
  - src/features/login/data/loginService.ts
  - src/features/login/data/loginServiceContext.ts
  - src/features/login/module.tsx
  - src/features/login/pages/ForceChangePasswordPage.tsx
  - src/features/login/pages/ResetMailPage.tsx
  - src/features/login/pages/ResetPasswordPage.tsx
  - src/features/login/pages/SignInPage.tsx
  - src/features/login/paths.ts
  - src/features/login/routes.tsx
tests:
  - src/features/login/data/accounts.test.ts
  - src/features/login/data/loginService.test.ts
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/pages/signIn.dom.test.tsx
  - src/features/login/pages/site.dom.test.tsx
  - src/features/login/test/AuthProbe.tsx
  - src/features/login/test/memoryStorage.ts
  - src/features/login/test/mountLogin.tsx
-->

---
### Requirement: Backend sign-in page

In backend mode (`VITE_API_BASE_URL` is set; see the `auth-session` specification), `/login` SHALL show the backend sign-in page instead of the demo sign-in page described by the other requirements of this specification: the brand title, an Email field, a 密碼 field (masked), a 忘記密碼？ text button that navigates to `/forgot-password` carrying `from`, and a full-width 登入 button. Submitting SHALL validate that the Email is filled and well-formed and that the password is filled, and SHALL send nothing when either check fails. Otherwise it SHALL send `POST /api/auth/login` with the trimmed Email and the password. When the login response does not carry a usable `expires_in` (missing, not a JSON number — the string `"3600"` does not count — or not greater than 0), the page SHALL treat the sign-in as failed whatever `must_change_password` says: it SHALL show the banner 登入失敗 with 伺服器回應的格式不正確, SHALL NOT request `GET /api/auth/me`, SHALL NOT store a session or a pending sign-in, and SHALL NOT navigate. Failed-attempt counting and lockout are decided by the backend; the page SHALL only show the result and SHALL NOT keep its own counters.

When the login response has `must_change_password` = `false`, the page SHALL request `GET /api/auth/me` with the returned token. Only when both requests succeed and the token's expiry time (the time of the login response plus `expires_in` seconds) is still in the future SHALL the page store the session (`writeApiSession`), call `useAuth().signIn(user.id)`, and navigate with history replace to `from` under the same rule as the demo page. When the shared sign-in state changed at any time between sending `POST /api/auth/login` and the answer to `GET /api/auth/me` (another tab signed in as anyone, or signed out, including signing in and then out again), the other tab's state SHALL win: the page SHALL NOT store this attempt's session, detecting the change in the same way as the first-sign-in password change (notifications received during the wait, plus the token before and after). When the other tab left a session, this page SHALL follow it and go on to `from` as that user; when it left none, the page SHALL stay on `/login` with the banner 登入狀態已在其他分頁變更 and the entered Email and password kept. The same check SHALL be made before entering the first-sign-in password change (`must_change_password` = `true`): when the shared sign-in state changed while `POST /api/auth/login` was pending, the page SHALL NOT store a pending sign-in and SHALL NOT navigate to the change-password page; otherwise the watch that started at submit SHALL be handed to the change-password page and continue until the password change is finished.

"Cannot read the shared record" SHALL NOT be treated as "there is no session". Before storing the session the page SHALL re-read a shared record that cannot be read (up to 3 more times, 150 ms apart). If the record could not be read at submit but can be read now and holds a usable session, the page SHALL treat it as another tab's sign-in and SHALL NOT store this attempt's session. If the record still cannot be read: when local storage cannot be written either (storage is blocked altogether, so the session can only live in this page and cannot overwrite anyone), the page SHALL sign in as usual; when local storage can be written, the page SHALL NOT store the session, SHALL stay on `/login` with the banner 暫時無法確認登入狀態 and SHALL keep the entered Email and password. Storing the session, entering the first-sign-in password change, and finishing that password change SHALL all use this one decision (including the re-reads and the "could not be read at submit" rule), so that the three paths cannot disagree: when it says the state changed or cannot be confirmed, the page SHALL NOT enter the change-password page either. In every failure case below the visitor SHALL stay signed out, no session SHALL be stored, the page SHALL stay on `/login`, and `from` SHALL be kept. The banner from a failed attempt SHALL be cleared on the next submit.

When the visitor arrives because the shared shell ended the session (`sessionEnded`), the page SHALL show the info notice 登入已逾時. A visitor who is already signed in with a valid session SHALL be sent on to `from` without seeing the form.

#### Scenario: Successful backend sign-in

- **WHEN** the visitor enters ` Tester@Company.com ` and `Passw0rd!`, the backend accepts them, and `GET /api/auth/me` returns employee 21
- **THEN** `POST /api/auth/login` was sent with email `Tester@Company.com`, the visitor is signed in as employee 21 with the returned token stored, and the location is `/` (or `from` when present)

#### Scenario: Login request is refused

- **WHEN** `POST /api/auth/login` answers with a failure status
- **THEN** the page shows the matching banner and does not request `GET /api/auth/me`

##### Example: login responses

| Status | Banner title | Password field |
| --- | --- | --- |
| 401 | Email 或密碼錯誤 | cleared, with the field error Email 或密碼錯誤，請重新輸入 |
| 423 | 帳號已暫時鎖定 | kept |
| 403 | 帳號已停用 | kept |
| 429 | 嘗試次數過多 | kept |
| 400 | Email 或密碼的格式不正確 | kept |
| network error | 無法連線到伺服器 | kept |
| 500 | 登入失敗 | kept |

#### Scenario: Login succeeds but the signed-in user cannot be fetched

- **WHEN** `POST /api/auth/login` succeeds and `GET /api/auth/me` fails
- **THEN** the page shows the matching banner, keeps the entered password, and never shows Email 或密碼錯誤

##### Example: `GET /api/auth/me` responses

| Response | Banner title |
| --- | --- |
| 401 | 登入憑證已失效 |
| network error | 無法連線到伺服器 |
| any other failure | 登入失敗 |

#### Scenario: Token expires while waiting for the signed-in user

- **WHEN** the login response says the token lasts 60 seconds and the `GET /api/auth/me` response arrives 75 seconds later (within the client's 90-second request timeout), with `from` = `/calendar`
- **THEN** no session is stored, the page stays on `/login` with the banner 登入憑證已失效, the entered password is kept, and `from` is still `/calendar`

#### Scenario: Another tab changes the sign-in state while this page is signing in

- **WHEN** this page has submitted the sign-in for employee 21 and, before `GET /api/auth/me` answers, another tab changes the shared record
- **THEN** this attempt's session is not stored

##### Example: what the other tab did

| Other tab | Result on this page |
| --- | --- |
| stored `tok-b` for employee 22 (its `storage` event not delivered yet) | `tok-b` stays in the shared record; once the event arrives the page goes to `from` as employee 22 |
| stored `tok-b` before `POST /api/auth/login` answered | the page goes to `from` as employee 22; `tok-b` stays |
| stored `tok-b` and then removed it | stays on `/login` with 登入狀態已在其他分頁變更; nobody is signed in; Email and password kept |
| stored `tok-b` and then removed it, and the login response has `must_change_password` = `true` | stays on `/login` with 登入狀態已在其他分頁變更; no pending sign-in; the change-password page is not shown |
| stored `tok-b` while this page cannot read the shared record but can write it (event not delivered) | `tok-b` stays; stays on `/login` with 暫時無法確認登入狀態; Email and password kept |
| stored `tok-b` while this page could not read the shared record at submit; reads recover before the login response, which has `must_change_password` = `true` | `tok-b` stays; stays on `/login` with 登入狀態已在其他分頁變更; no pending sign-in |

#### Scenario: Local storage is blocked altogether

- **WHEN** local storage can be neither read nor written and the visitor signs in as employee 21
- **THEN** the page signs in as employee 21 in this page only and navigates to `from`

#### Scenario: Login response without an expiry

- **WHEN** `POST /api/auth/login` succeeds but the response has no `expires_in`, with `from` = `/calendar`
- **THEN** the page stays on `/login` with the banner 登入失敗, nothing is stored, `GET /api/auth/me` is not requested, and `from` is still `/calendar`

##### Example: `must_change_password` in that response

| `must_change_password` | Result |
| --- | --- |
| `false` | stays on `/login`, no session stored |
| `true` | stays on `/login`, no pending sign-in, change-password page not opened |

##### Example: `expires_in` values

| `expires_in` | Result |
| --- | --- |
| `3600` | accepted |
| missing | 登入失敗 |
| `"3600"` (string) | 登入失敗 |
| `0` or negative | 登入失敗 |

#### Scenario: Demo mode is unchanged

- **WHEN** `VITE_API_BASE_URL` is not set and the visitor opens `/login`
- **THEN** the demo sign-in page with the 帳號 field is shown


<!-- @trace
source: api-auth (PR #73)
updated: 2026-12-22
code:
  - src/features/login/pages/SignInRoutes.tsx
  - src/features/login/pages/ApiSignInPage.tsx
  - src/features/login/routes.tsx
  - src/auth/authApi.ts
  - src/auth/apiSession.ts
  - README.md
tests:
  - src/features/login/pages/apiSignIn.dom.test.tsx
-->
