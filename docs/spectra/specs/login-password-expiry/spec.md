# login-password-expiry Specification

## Purpose

Defines the three-month password expiry, the forced password change that an expired account must complete before entering the system, and the password rules shared by the login module's password forms.

## Requirements

### Requirement: Password expiry

A password SHALL expire 3 calendar months after its last change (clamped to the month's last day when that day does not exist); it is expired when the current time is on or after that due date. For an account whose password has never been changed in this browser, the last change time SHALL be computed from the current time passed to the login service: 1 calendar month before it for every account except `user016`, and 4 calendar months before it for `user016` (clamped to the month's last day), so that on any date only `user016` is expired. An account whose password was changed SHALL use the stored change time. Signing in with a correct but expired password SHALL NOT sign the user in; it SHALL issue a one-time ticket saved in localStorage `eip.login.v1`, valid for 30 minutes, keeping only the newest ticket per user, and navigate to `/login/change-password` with the ticket and the original `from` in the location state.

#### Scenario: Expired account signs in

- **WHEN** `user016` signs in with `Passw0rd!` on any date
- **THEN** the app navigates to `/login/change-password` and `useAuth().userId` stays null

#### Scenario: Demo accounts do not expire with the calendar

- **WHEN** `user001` signs in with `Passw0rd!` with the system time fixed at 2026-12-16 10:00, and again at 2027-06-01 10:00, with no stored account data
- **THEN** both sign-ins succeed without the forced change

##### Example: default last change time

| Now | Account | Last change | Expired |
| --- | ------- | ----------- | ------- |
| 2026-12-16 10:00 | `user001` | 2026-11-16 10:00 | no |
| 2026-12-16 10:00 | `user016` | 2026-08-16 10:00 | yes |
| 2027-03-31 10:00 | `user001` | 2027-02-28 10:00 | no |
| 2027-06-30 10:00 | `user016` | 2027-02-28 10:00 | yes |

##### Example: expiry check for a stored change time

| Last change | Now | Expired |
| ----------- | --- | ------- |
| 2026-09-15 14:32 | 2026-12-08 | no |
| 2026-08-01 09:00 | 2026-12-08 | yes |
| 2026-09-15 14:32 | 2026-12-15 14:32 | yes |
| 2026-11-30 | 2027-02-27 | no |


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
### Requirement: Forced password change

The forced change page at `/login/change-password` SHALL show the title 請變更密碼, the subtitle 帳號：userNNN, an info banner 密碼已過期 with 密碼每 3 個月須變更，請設定新密碼後再繼續使用。, the fields 新密碼 * and 確認新密碼 * (helper 請再次輸入新密碼), the password rules panel, a primary button 變更密碼並登入, and a text button 登出. Submitting a valid new password SHALL save the new password (as the only stored password), the last change time, and the ticket's completed state in one localStorage write; when that write fails, none of them SHALL change, the page SHALL show the storage failure message, and submitting the same new password again SHALL be able to complete the change. After a successful save the page SHALL open the dialog 密碼已更新 with 新密碼已生效，下次須變更日期為 YYYY / MM / DD。 and the button 進入系統. 進入系統 SHALL remove the ticket, then call `useAuth().signIn(userId)` and navigate with history replace to the location state `from` when it is a path starting with `/` and not starting with `//`, and to `/` otherwise; when removing the ticket fails, the dialog SHALL show the storage failure message and the user SHALL NOT be signed in. Reloading the page after a successful save and before 進入系統 SHALL show the 密碼已更新 dialog again. 登出 SHALL discard the ticket and navigate to `/login` without changing `useAuth().userId`. Opening the page without a valid ticket, or with a ticket older than 30 minutes, SHALL redirect to `/login`. A successful save SHALL also record in the page's location state that the ticket's password was changed, so the record survives a reload. When the page is opened (for example reloaded) with a ticket in its location state that is no longer valid, the redirect to `/login` SHALL keep the original `from` and show the same explanation as below: 密碼已更新 when the recorded ticket had a successful save, 操作逾時 otherwise. When the ticket stops being valid while the page is open, the app SHALL navigate to `/login` keeping the original `from` and the sign-in page SHALL explain why: after a successful save, pressing 進入系統 SHALL show the info banner 密碼已更新 with 請以新密碼重新登入。; before a successful save, submitting the form SHALL show the info banner 操作逾時 with 請重新登入後再變更密碼。 The banner SHALL disappear when the sign-in page shows another banner. When localStorage exists but a read throws, the page SHALL NOT treat the ticket as invalid: opening the page while the ticket cannot be read SHALL show 請變更密碼 with 讀取失敗 目前讀不到瀏覽器裡的登入資料，讀取恢復後會自動更新。 and a text button 返回登入 that navigates to `/login` keeping the original `from` (with the info banner 密碼已更新 請以新密碼重新登入。 when the location state records that the password was already changed) (the ticket is left to expire because it cannot be discarded while unreadable), and, once the login data can be read again, show the form, the 密碼已更新 dialog or the redirect above according to the ticket's actual state without a reload. When 進入系統 or 變更密碼並登入 cannot read the login data, the page SHALL stay where it is, keep the input, and show the same 讀取失敗 notice (in the dialog for 進入系統) instead of a storage failure, ticket or timeout message; the notice SHALL stay while reads still throw and SHALL clear on its own only once the login data can be read again, and the user SHALL then be able to retry. While 進入系統 cannot read the login data, or its save fails (for example 無法儲存，瀏覽器儲存空間不足), the 密碼已更新 dialog SHALL also offer 返回登入, which navigates to `/login` keeping the original `from` with the info banner 密碼已更新 請以新密碼重新登入。 A page that opened while the ticket could not be read SHALL check the ticket again right after it starts waiting, so it does not stay on 讀取失敗 when the data became readable in between (for example when development mode runs the first read twice). When the ticket in the location state changes while the page stays mounted, the page SHALL start over for the new ticket: the previous account, its state and the typed password SHALL NOT carry over. While the stored password cannot be read, the form SHALL show the same notice, disable 變更密碼並登入 and show 不可與目前密碼相同 as neutral.

#### Scenario: Ticket cannot be read when the page opens

- **WHEN** `user016` has a valid ticket and the first read throws when `/login/change-password` opens
- **THEN** the page stays on `/login/change-password` with 讀取失敗 instead of redirecting with 操作逾時, and shows the form for `user016` once the login data can be read again

#### Scenario: Read fails on 進入系統

- **WHEN** `user016` has saved `Abcdef1!` and the read throws once when 進入系統 is pressed
- **THEN** the 密碼已更新 dialog stays open with 讀取失敗, the user is not signed in and not sent to `/login`; after recovery the notice is gone and 進入系統 signs in user 16

#### Scenario: Read keeps failing when the page opens

- **WHEN** `user016` has a valid ticket for `from` `/files` and every read throws when `/login/change-password` opens
- **THEN** the page shows 讀取失敗 with 返回登入, and 返回登入 navigates to `/login` keeping `from` `/files`

#### Scenario: 進入系統 notice stays while still unreadable

- **WHEN** `user016` has saved `Abcdef1!` and every read throws when 進入系統 is pressed
- **THEN** the dialog keeps 讀取失敗 after the read retries that still fail, and the notice clears once a read succeeds

#### Scenario: Retrying 進入系統 shows only this attempt's failure

- **WHEN** `user016` has saved `Abcdef1!`, the read throws once when 進入系統 is pressed, and before the automatic recheck the user presses 進入系統 again and this time the read succeeds but the write fails
- **THEN** the dialog shows only the save failure without 讀取失敗, and pressing 進入系統 again with a failing read shows only 讀取失敗 without the save failure

#### Scenario: 密碼已更新 offers 返回登入 while unreadable

- **WHEN** `user016` (sent from `/files`) has saved `Abcdef1!`, every read throws when 進入系統 is pressed, and the user presses 返回登入 in the dialog
- **THEN** the location is `/login` with `from` `/files` and the banner 密碼已更新 請以新密碼重新登入。, and signing in with `Abcdef1!` after recovery navigates to `/files`

#### Scenario: Read keeps failing after the password was changed

- **WHEN** `user016` (sent from `/files`) has saved `Abcdef1!`, reloads the page, and every read throws, and the user presses 返回登入
- **THEN** the location is `/login` with `from` `/files` and the banner 密碼已更新 請以新密碼重新登入。

#### Scenario: 密碼已更新 offers 返回登入 when entering keeps failing to save

- **WHEN** `user016` (sent from `/files`) has saved `Abcdef1!` and 進入系統 fails with 無法儲存，瀏覽器儲存空間不足
- **THEN** the dialog offers 返回登入, which navigates to `/login` with `from` `/files` and the banner 密碼已更新 請以新密碼重新登入。 without signing in

#### Scenario: A single read failure while opening does not get stuck

- **WHEN** `/login/change-password` opens in development mode (StrictMode) and only the first of its two initial reads throws
- **THEN** the page shows the form for `user016` instead of staying on 讀取失敗

#### Scenario: Switching to another ticket on the same page

- **WHEN** the page shows `user016` (ticket t1) with `Abcdef1!` typed, and an in-app navigation opens the same page with ticket t2 of `user009`
- **THEN** the page shows 帳號：user009 with empty fields

#### Scenario: Change and enter

- **WHEN** `user016` submits `Abcdef1!` twice on 2026-12-08 14:00 and presses 進入系統
- **THEN** the dialog shows 下次須變更日期為 2027 / 03 / 08, `useAuth().userId` is 16, the location is `/`, and signing in again with `Abcdef1!` succeeds without the forced change

#### Scenario: Failed save can be retried with the same password

- **WHEN** `user016` submits `Abcdef1!` and the localStorage write fails, and the user submits `Abcdef1!` again after storage recovers
- **THEN** the first submit shows the storage failure message and `Passw0rd!` still signs in to the forced change, and the second submit opens 密碼已更新

#### Scenario: Sign out leaves other users signed in

- **WHEN** user 9 is signed in through `useAuth()` and `user016` opens the forced change page in the same browser and presses 登出
- **THEN** the ticket no longer opens the page, `useAuth().userId` is still 9, and the location is `/` because the sign-in page sends the still signed-in user 9 onward

#### Scenario: No ticket

- **WHEN** the user opens `/login/change-password` directly without a ticket
- **THEN** the app navigates to `/login`

##### Example: ticket validity

| Ticket state | Opened at | Page shows |
| ------------ | --------- | ---------- |
| issued 10:00, not changed | 10:29 | change form |
| issued 10:00, not changed | 10:30 | redirect to `/login` |
| issued 10:00, changed at 10:05 | 10:06 (reload) | 密碼已更新 dialog |
| replaced by a newer sign-in of the same user | 10:05 | redirect to `/login` |

#### Scenario: Ticket expires while the page is open

- **WHEN** `user016` opens the forced change page at 10:00 and the ticket expires before the next action
- **THEN** the app navigates to `/login`, `useAuth().userId` stays null, and the sign-in page explains what happened

##### Example: expiry during the page

| Action | Done at | Sign-in page banner | Password |
| ------ | ------- | ------------------- | -------- |
| submit `Abcdef1!` at 10:05, press 進入系統 | 10:31 | 密碼已更新 請以新密碼重新登入。 | `Abcdef1!` signs in |
| submit `Abcdef1!` | 10:31 | 操作逾時 請重新登入後再變更密碼。 | `Passw0rd!` still signs in to the forced change |

#### Scenario: Reload after the ticket expires

- **WHEN** a visitor sent to `/login` from `/approvals` signs in as `user016` at 10:00, saves `Abcdef1!` at 10:05, and reloads the forced change page at 10:31 without pressing 進入系統
- **THEN** the app navigates to `/login` with the info banner 密碼已更新 請以新密碼重新登入。, and signing in with `Abcdef1!` navigates to `/approvals`; when the visitor reloads at 10:31 without saving, the banner is 操作逾時 請重新登入後再變更密碼。 and `from` is kept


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
### Requirement: Password rules

Both the forced change page and the reset page SHALL show a 密碼規則 panel with the same six rules as the account module's change password page, in this order: 至少 8 個字元; 包含大寫英文字母; 包含小寫英文字母; 包含數字; 包含特殊符號（如 ! @ # $）; 不可與目前密碼相同. A special symbol SHALL be any character that is not an English letter, a digit or whitespace. While 新密碼 is empty every rule SHALL show a neutral bullet •; once it is not empty each rule SHALL show ✓ when met or ✕ in red when not met, updating on every keystroke. On submit, an empty 新密碼 SHALL show 請輸入新密碼 and an empty 確認新密碼 SHALL show 請再次輸入新密碼; a new password failing any rule SHALL show 新密碼未符合密碼規則，請參考下方說明 under 新密碼 and a banner 新密碼不符合規則 with 尚未符合： followed by the unmet rule names joined by 、 (包含特殊符號 without the example in parentheses); a mismatched confirmation SHALL show 兩次輸入的新密碼不一致 under 確認新密碼. The banner SHALL clear when the user edits 新密碼. The last rule SHALL compare against the account's current password only (the same rule as the backend, which keeps no password history), which starts as `Passw0rd!`; an earlier password MAY be used again. Login data saved by earlier versions with up to 3 passwords SHALL still be read, using only the first (current) one.

#### Scenario: Live rule states

- **WHEN** the new password field is empty and the user then types `abc1234`
- **THEN** all six rules first show •, then 至少 8 個字元, 包含大寫英文字母 and 包含特殊符號 show ✕ and the other three rules show ✓

#### Scenario: Submitting a password that breaks rules

- **WHEN** the user submits `abcdef1` in both fields
- **THEN** 新密碼 shows 新密碼未符合密碼規則，請參考下方說明, the banner shows 新密碼不符合規則 尚未符合：至少 8 個字元、包含大寫英文字母、包含特殊符號, and the password is unchanged

##### Example: rule evaluation with history [`Passw0rd!`]

| New password | Unmet rules |
| ------------ | ----------- |
| `abc1234` | 至少 8 個字元, 包含大寫英文字母, 包含特殊符號 |
| `ABCDEFGH` | 包含小寫英文字母, 包含數字, 包含特殊符號 |
| `Abc1!` | 至少 8 個字元 |
| `Abcdefg 1` | 包含特殊符號 (whitespace is not a symbol) |
| `Passw0rd!` | 不可與目前密碼相同 |
| `Abcdef1!` | none |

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
### Requirement: Backend first sign-in password change

In backend mode, when `POST /api/auth/login` succeeds with `must_change_password` = `true`, the sign-in page SHALL NOT sign the visitor in and SHALL NOT request `GET /api/auth/me`. It SHALL keep the Email, the password just entered, the token, and the token's expiry time in the page's memory only (never in localStorage, sessionStorage, or the URL) and navigate to `/login/change-password` carrying `from`. In backend mode that path SHALL show the backend change-password page instead of the demo forced-change page: the account's Email, a 新密碼 field, a 確認新密碼 field, the password rules panel, a 變更密碼並登入 button, and a 登出 text button that discards the pending sign-in and returns to `/login`.

The page SHALL take the pending sign-in once when it is shown and SHALL then clear the module's copy, so that leaving the page and coming back (browser back then forward, reopening the URL, or reloading) redirects to `/login` with the notice 操作逾時 and `from` kept. Clearing SHALL compare against the pending sign-in the page took, so that a late response from an earlier attempt cannot clear a newer one. This SHALL also work under React Strict Mode. When the browser restores the whole page from its back/forward cache (`pageshow` with `persisted` = `true`), the component is not remounted, so the page SHALL invalidate the form itself: it SHALL discard the pending sign-in and return to `/login` with the notice 操作逾時 and `from` kept. An ordinary `pageshow` (`persisted` = `false`) SHALL change nothing.

The new password SHALL satisfy the rules of "Password rules", with 不可與目前密碼相同 compared with the password just used to sign in, and the password SHALL be at most 128 characters. When validation passes and the pending token's expiry time has not passed, the page SHALL send `PUT /api/auth/password` with the current and new passwords and the pending token. When the pending token's expiry time has already passed at submit, the page SHALL send nothing and SHALL return to `/login` with the notice 操作逾時 and `from` kept.

- On success the page SHALL request `GET /api/auth/me`, store the session, call `useAuth().signIn(user.id)`, and navigate to `from`. When that request fails, or the token's expiry time has passed by the time it answers, the page SHALL NOT store a session and SHALL return to `/login` with the notice 密碼已更新 and `from` kept; when that request fails and the shared sign-in state has also changed, the page SHALL show the 密碼已更新 notice described below instead of returning to `/login` at once. Whether the state changed SHALL be decided in the same way whether `GET /api/auth/me` succeeded or failed (the decision described in the `login-signin` specification, including the case where the shared record could not be read when the watch started). When the shared record cannot be read and it cannot be confirmed that no other tab signed in (see "cannot read the shared record" in the `login-signin` specification), the page SHALL NOT store the session and SHALL return to `/login` with the notice 密碼已更新. When the shared sign-in state changed at any time between sending `POST /api/auth/login` on the sign-in page and the answer to `GET /api/auth/me` — the watch started at sign-in is carried over to this page, so the time spent on this page before submitting counts too — (another tab signed in as anyone, or signed out, including signing in and then out again so that the record is empty both before and after), the page SHALL NOT store this flow's session over it and the other tab's state SHALL stay as it is. A change SHALL be detected both from the change notifications received during the wait and by comparing the token in the shared record before and after, so that neither a sign-in followed by a sign-out nor a write whose notification has not arrived yet is missed. When the change is already known once the password request has answered, the page SHALL NOT request `GET /api/auth/me`. In that case the page SHALL stay on the change-password page and show the success notice 密碼已更新 with 這次不會自動登入 and a 繼續 button, instead of returning to `/login` at once (where an already signed-in visitor would be redirected before seeing any notice); 繼續 SHALL go to `/login` with the notice 密碼已更新 and `from` kept, which sends a signed-in visitor on to `from` and lets a signed-out visitor sign in with the new password.
- On 401 the page SHALL return to `/login` with the notice 操作逾時 and `from` kept.
- When the backend explicitly refuses the change (any other 4xx, for example 400 for a wrong current password), the page SHALL stay, show 無法變更密碼 with 密碼尚未變更, and allow another attempt.
- When the outcome is unknown (the request could not be completed, or the answer is a 5xx such as a gateway's 502 or 504 after the backend may already have saved the new password), the page SHALL show 無法確認密碼是否已變更, SHALL NOT say 密碼尚未變更, SHALL disable both fields and remove the submit button so that the old password cannot be sent again, and SHALL offer 返回登入, which returns to `/login` with `from` kept so that the visitor can confirm with the new password first.

#### Scenario: Backend requires a password change

- **WHEN** the visitor signs in with `Init1234!` and the login response has `must_change_password` = `true`
- **THEN** the location is `/login/change-password`, the page shows 首次登入須變更密碼 and the account's Email, the visitor is not signed in, no session is stored, and `GET /api/auth/me` has not been requested

#### Scenario: Change and enter

- **WHEN** the visitor arrived with `from` = `/calendar`, enters `NewPassw0rd!` twice, and the backend answers 204
- **THEN** `PUT /api/auth/password` was sent with `current_password` = `Init1234!` and `new_password` = `NewPassw0rd!`, the visitor is signed in, and the location is `/calendar`

#### Scenario: New password equals the current password

- **WHEN** the visitor enters `Init1234!` (the password just used) as the new password
- **THEN** nothing is sent, the rules panel and the error both read 不可與目前密碼相同, and the text 前 3 次 does not appear

#### Scenario: Outcome of the change is unknown

- **WHEN** the backend saves the new password but the visitor's browser receives one of the responses below, with `from` = `/calendar`
- **THEN** the page shows 無法確認密碼是否已變更, both fields are disabled, there is no submit button, a second `PUT /api/auth/password` cannot be sent, and after 返回登入 the visitor can sign in with the new password and lands on `/calendar`

##### Example: responses treated as unknown

| Response to `PUT /api/auth/password` | Treated as |
| --- | --- |
| network error or aborted response | unknown |
| 500 | unknown |
| 502 | unknown |
| 504 | unknown |
| 400 | refused: 無法變更密碼, retry allowed |
| 401 | back to `/login` with 操作逾時 |

#### Scenario: Token expires while fetching the signed-in user after the change

- **WHEN** the change succeeds, the pending token lasts 60 seconds, and the `GET /api/auth/me` response arrives 75 seconds after sign-in (within the client's 90-second request timeout), with `from` = `/calendar`
- **THEN** no session is stored and the location is `/login` with the notice 密碼已更新 and `from` = `/calendar`

#### Scenario: Another tab signs in while the signed-in user is being fetched

- **WHEN** the change succeeds and, before `GET /api/auth/me` answers, another tab stores a session `tok-b` for employee 22
- **THEN** the shared record still holds `tok-b` for employee 22, this page is signed in as employee 22, and it stays on the change-password page showing 密碼已更新 until 繼續 is pressed

##### Example: when the other tab acts

| Other tab, while this page waits | Shared record afterwards | This page |
| --- | --- | --- |
| signs in as employee 22 before `PUT /api/auth/password` answers | `tok-b` | 密碼已更新 notice; 繼續 goes to `from` as employee 22 |
| signs in as employee 22 before `GET /api/auth/me` answers | `tok-b` | 密碼已更新 notice; 繼續 goes to `from` as employee 22 |
| signs in as employee 22 and signs out again | empty | 密碼已更新 notice; 繼續 goes to `/login` with 密碼已更新 and `from` kept; nobody is signed in |
| signs in as employee 22 while this page is still showing the form (before the new password is submitted) | `tok-b` | the password is changed; 密碼已更新 notice; `GET /api/auth/me` is not requested for this flow |
| signs in as employee 22 before `GET /api/auth/me` answers, and that request then fails | `tok-b` | 密碼已更新 notice (the page is not sent to `/login` without it) |

#### Scenario: Pending token expired before submit

- **WHEN** the pending token's expiry time has passed and the visitor submits a valid new password, with `from` = `/calendar`
- **THEN** `PUT /api/auth/password` is not sent and the location is `/login` with the notice 操作逾時 and `from` = `/calendar`

#### Scenario: Page restored from the back/forward cache

- **WHEN** the change-password page is restored by `pageshow` with `persisted` = `true` after the visitor typed a new password, with `from` = `/calendar`
- **THEN** the location is `/login` with the notice 操作逾時, `from` = `/calendar`, and the pending sign-in is discarded

#### Scenario: Leaving and coming back

- **WHEN** the change-password page has been shown and the visitor goes back and then forward, reopens `/login/change-password`, or reloads
- **THEN** the location becomes `/login` with the notice 操作逾時

#### Scenario: Demo mode is unchanged

- **WHEN** `VITE_API_BASE_URL` is not set
- **THEN** `/login/change-password` shows the demo forced-change page described by "Forced password change"


<!-- @trace
source: api-auth (PR #73)
updated: 2026-12-22
code:
  - src/features/login/pages/SignInRoutes.tsx
  - src/features/login/pages/ApiSignInPage.tsx
  - src/features/login/pages/ApiChangePasswordPage.tsx
  - src/features/login/data/pendingSignIn.ts
  - src/features/login/components/PasswordRulesPanel.tsx
  - src/features/login/validation.ts
  - src/auth/authApi.ts
tests:
  - src/features/login/pages/apiSignIn.dom.test.tsx
-->
