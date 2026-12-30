# login-password-reset Specification

## Purpose

Defines the forgot-password flow: requesting a reset link by company email, the sent page, the demo mail preview, and setting a new password with a one-time token valid for 30 minutes.

## Requirements

### Requirement: Request a reset link

The forgot password page at `/forgot-password` SHALL show the title 忘記密碼, the text 輸入帳號綁定的公司 Email。示範版本不會寄出真實郵件，送出後可在站內開啟重設信件。, a 公司 Email * field, a primary button 建立示範重設連結, and a text button 返回登入. An empty email SHALL show 請輸入 Email; a malformed email SHALL show Email 格式不正確，例：name@company.com; a well-formed email not bound to any account SHALL show 此 Email 未綁定任何帳號. Account emails come from the login module mock keyed by user id (user 9 is `xiaoming.wang@company.com`), matched case-insensitively. A known email SHALL create a reset token valid for 30 minutes, invalidate earlier tokens of that account, and navigate to `/forgot-password/sent`. When the sign-in page carries an original page (`from`), the 忘記密碼？ and 改用 Email 重設密碼 buttons SHALL pass it on, and the forgot password, sent, mail preview, reset and 連結已失效 pages SHALL keep passing it through their navigation (including 返回登入 and 重新申請, and across reloads), so that signing in with the new password returns to that page.

#### Scenario: Known email

- **WHEN** the user submits `xiaoming.wang@company.com`
- **THEN** the app navigates to `/forgot-password/sent` and a new token for user 9 exists

#### Scenario: Storage banner clears on the next request

- **WHEN** requesting a reset link fails with 無法儲存，瀏覽器儲存空間不足 and the user submits again with `abc`
- **THEN** the field shows Email 格式不正確，例：name@company.com and no 無法儲存 banner is shown

#### Scenario: Reset keeps the original page

- **WHEN** a visitor sent to `/login` from `/approvals` presses 忘記密碼？, requests a link for user 9, reloads the sent page, opens the mail, resets the password to `Abcdef1!`, presses 返回登入 and signs in with `Abcdef1!`
- **THEN** the app navigates to `/approvals`

#### Scenario: Unknown email

- **WHEN** the user submits `nobody@company.com`
- **THEN** the field shows 此 Email 未綁定任何帳號 and the page does not change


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
### Requirement: Link sent page

The sent page SHALL show the title 重設密碼 and a banner 已建立示範信件 with 示範版本不會寄出真實郵件，請按下方「開啟重設信件（demo）」查看寄給 <masked email> 的信件，連結 30 分鐘內有效。, since the demo sends no real email it SHALL NOT tell the user to check their inbox or spam folder; it SHALL show a primary button 開啟重設信件（demo） that navigates to `/forgot-password/mail?token=<token>`, a secondary button 重新產生示範連結 that issues a new token (invalidating the previous one), and a text button 返回登入. The masked email SHALL keep the first character of the local part, replace the rest of the local part with *, and keep the domain. Opening the sent page without a pending request SHALL redirect to `/forgot-password`. Each time the sent page is shown it SHALL check the request's token with `resetInfo(token, now)`; when the token is not valid (expired, replaced by 重新產生示範連結, or used), the page SHALL show the error banner 連結已失效 with 請重新產生示範連結。 instead of the 已建立示範信件 banner, SHALL disable 開啟重設信件（demo）, and SHALL keep 重新產生示範連結 and 返回登入 available. While the page stays open, it SHALL switch to 連結已失效 when the shown token reaches its expiry time, without any user action; after 重新產生示範連結 it SHALL time the new token instead. It SHALL also check the token again when another browser tab changes the login data (a `storage` event for `eip.login.v1`) and when the page is restored from the back-forward cache, so a token replaced by 重新產生示範連結 in another tab switches to 連結已失效. Pressing 重新產生示範連結 SHALL clear a 無法儲存 banner left by an earlier failed attempt.

#### Scenario: Resend invalidates the old link

- **WHEN** the user presses 重新產生示範連結 on the sent page and then opens the mail preview with the previous token
- **THEN** the preview shows 連結已失效 while the new token opens the mail

#### Scenario: Another tab resends while the sent page is open

- **WHEN** user 9's sent page is open with token `t1` and another tab of the same browser presses 重新產生示範連結 for the same email
- **THEN** the open page switches to 連結已失效 and disables 開啟重設信件（demo） without any user action

#### Scenario: Sent page without a request

- **WHEN** the user opens `/forgot-password/sent` directly
- **THEN** the app navigates to `/forgot-password`

##### Example: email masking

| Email | Masked |
| ----- | ------ |
| `xiaoming.wang@company.com` | `x************@company.com` |
| `ab@company.com` | `a*@company.com` |
| `a@company.com` | `a@company.com` |

#### Scenario: Returning to the sent page after the link expires

- **WHEN** user 9 requests a reset at 10:00 and goes back to the sent page at 10:31
- **THEN** the page shows 連結已失效 請重新產生示範連結。 and not 30 分鐘內有效, 開啟重設信件（demo） is disabled, and after 重新產生示範連結 the page shows the 已建立示範信件 banner again and 開啟重設信件（demo） opens the mail preview for the new token

#### Scenario: Staying on the sent page until the link expires

- **WHEN** user 9 requests a reset at 10:00 and stays on the sent page until 10:30
- **THEN** the page switches to 連結已失效 and disables 開啟重設信件（demo）; after 重新產生示範連結 at 10:30 it stays 已建立示範信件 until 11:00 and then switches to 連結已失效 again

#### Scenario: Resend error clears after a successful retry

- **WHEN** 重新產生示範連結 fails with 無法儲存，瀏覽器儲存空間不足 and the user presses 重新產生示範連結 again after storage recovers
- **THEN** the 無法儲存 banner disappears, the page shows 已建立示範信件, and 開啟重設信件（demo） opens the mail preview for the new token


<!-- @trace
source: login-sent-link-and-dialog-focus
updated: 2026-12-14
tests:
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/validation.test.ts
-->

---
### Requirement: Reset mail preview

The mail preview at `/forgot-password/mail?token=<token>` SHALL show the label 信件預覽（demo）, the subject 【1 FOR ALL】重設您的密碼, 寄件者：1 FOR ALL 企業資訊入口 <no-reply@company.com>, 收件者：<email>, the greeting <name> 您好：, the body 我們收到您重設 1 FOR ALL 帳號（userNNN）密碼的申請，請點選下方按鈕設定新密碼。, a 重設密碼 button that navigates to `/reset-password?token=<token>`, and the note 此連結自建立起 30 分鐘內有效。若您沒有申請重設密碼，請忽略此信，您的密碼不會變更。 While the preview stays open it SHALL check the token again when the token reaches its expiry time, when another browser tab changes the login data, and when the page is restored from the back-forward cache; once the token is expired, replaced or used it SHALL show 連結已失效 instead of the mail, so 重設密碼 can no longer be pressed.

#### Scenario: Mail preview expires while open

- **WHEN** user 9 requests a reset at 10:00, opens the mail preview and stays on it until 10:30
- **THEN** the preview switches to 連結已失效 without any user action and no 重設密碼 button is shown; the same happens when another tab resets the password with that token

#### Scenario: Preview for user 9

- **WHEN** the user opens the preview with a valid token for user 9
- **THEN** it shows 收件者：xiaoming.wang@company.com, 王小明 您好：, and 帳號（user009）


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
### Requirement: Set a new password

The reset page at `/reset-password?token=<token>` SHALL show the title 設定新密碼, the subtitle 帳號：userNNN, the fields 新密碼 * and 確認新密碼 *, the password rules panel, and a full-width 確認重設 button, with the same validation as the forced change page. A successful reset SHALL save, in one localStorage write, the new password (as the only stored password), the last change time set to now, the token marked used, the cleared failed attempts and lock of the account, and the removal of every forced change ticket of the account (changed or not; other accounts' tickets are kept); it SHALL then open the dialog 密碼已重設 with 請使用新密碼重新登入。 and the button 返回登入, which navigates to `/login`. When the write fails, nothing SHALL change and the page SHALL show the storage failure message. The user SHALL NOT be signed in by the reset. Reopening or reloading the reset page with a token that was used by a successful reset SHALL show the 密碼已重設 dialog again. When the token does not exist, was replaced by 重新產生示範連結, or expired, the mail preview and the reset page SHALL show 連結已失效 with a 重新申請 button that navigates to `/forgot-password`; the mail preview SHALL also show 連結已失效 for a used token. While the reset page is open, it SHALL check the link again when the link expires and when another tab of the same browser changes the login data: a replaced or expired link SHALL switch the page to 連結已失效 without waiting for 確認重設, and a link used by another tab SHALL show the 密碼已重設 dialog; after this page has reset successfully, its 密碼已重設 dialog SHALL stay open even if the link is later replaced. When the token in the address changes while the page stays mounted (for example an in-app navigation to another link), the page SHALL start over for the new token: nothing typed for the previous link, its account, or its completed or expired state SHALL carry over, also when the new link cannot be read at first.

#### Scenario: Reset revokes forced change tickets

- **WHEN** user 16 signs in with an expired password (ticket t1), then resets the password with a valid token
- **THEN** t1 is no longer valid whether or not the forced change was already completed, and another account's ticket stays valid; when the reset write fails, the password and t1 stay unchanged

#### Scenario: Reset then sign in

- **WHEN** user 9 resets the password to `Abcdef1!` and signs in with it
- **THEN** sign-in succeeds, and signing in with `Passw0rd!` fails

#### Scenario: Another tab replaces the link while setting a new password

- **WHEN** user 9 has `/reset-password?token=t1` open and another tab of the same browser presses 重新產生示範連結 for the same email
- **THEN** the open page switches to 連結已失效 without the user pressing 確認重設; if this page had already reset successfully, its 密碼已重設 dialog stays open instead

#### Scenario: Switching to another link on the same page

- **WHEN** `/reset-password?token=t1` (user 9) has `Abcdef1!` typed in both fields, or has just reset successfully, and an in-app navigation opens `/reset-password?token=t2` (user 1)
- **THEN** the page shows 帳號：user001 with empty fields and no 密碼已重設 dialog; when the first read for t2 throws, the page shows 讀取失敗 without 帳號：user009 and then the empty form for user 1

#### Scenario: Reload after a successful reset

- **WHEN** user 9 resets the password with token `t1` and reloads `/reset-password?token=t1`
- **THEN** the page shows the 密碼已重設 dialog and not 連結已失效

##### Example: token validity

| Token state | Now | Reset page shows |
| ----------- | --- | ---------------- |
| issued 10:00 | 10:29 | form |
| issued 10:00 | 10:30 | 連結已失效 |
| superseded by 重新產生示範連結 | 10:05 | 連結已失效 |
| used by a successful reset at 10:05 | 10:10 | 密碼已重設 dialog |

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
### Requirement: Completion dialogs take focus

When the 密碼已重設 dialog on the reset page or the 密碼已更新 dialog on the forced change page opens, keyboard focus SHALL move to the dialog's button (返回登入 or 進入系統), and the sign-in card behind the dialog SHALL be inert so its fields and buttons can neither be focused nor pressed.

#### Scenario: Reset completion dialog takes focus

- **WHEN** user 9 submits a valid new password on the reset page
- **THEN** focus is on 返回登入 in the 密碼已重設 dialog and 確認重設 is inside an inert region

#### Scenario: Forced change completion dialog takes focus

- **WHEN** `user016` submits a valid new password on the forced change page
- **THEN** focus is on 進入系統 in the 密碼已更新 dialog and 變更密碼並登入 is inside an inert region

<!-- @trace
source: login-sent-link-and-dialog-focus
updated: 2026-12-14
tests:
  - src/features/login/pages/expiry.dom.test.tsx
  - src/features/login/pages/reset.dom.test.tsx
  - src/features/login/validation.test.ts
-->

---
### Requirement: Backend mode replaces self-service reset with a contact notice

In backend mode the backend offers no self-service password reset, and the demo reset flow only knows the demo accounts in the browser. Every page of the reset flow (`/forgot-password`, `/forgot-password/sent`, `/forgot-password/mail`, and `/reset-password`) SHALL therefore show a single page titled 忘記密碼 with the notice 請聯絡管理員協助重設密碼 and a 返回登入 button, whether the visitor arrives from the sign-in page's 忘記密碼？ button or opens the URL directly. The page SHALL NOT show the reset form, SHALL NOT look up demo accounts, and SHALL NOT create a reset link. 返回登入 SHALL navigate to `/login` carrying the `from` the visitor arrived with. In demo mode the reset flow SHALL stay as described by the other requirements of this specification.

#### Scenario: Forgot password from the backend sign-in page

- **WHEN** the visitor on the backend sign-in page with `from` = `/calendar` presses 忘記密碼？
- **THEN** the location is `/forgot-password`, the page shows 請聯絡管理員協助重設密碼, there is no Email field, and 返回登入 leads to `/login` with `from` = `/calendar`

#### Scenario: Reset URLs opened directly in backend mode

- **WHEN** the visitor opens one of the reset-flow URLs directly in backend mode
- **THEN** the page shows 請聯絡管理員協助重設密碼

##### Example: reset-flow URLs

| URL | Shown in backend mode |
| --- | --- |
| `/forgot-password` | contact notice |
| `/forgot-password/sent` | contact notice |
| `/forgot-password/mail` | contact notice |
| `/reset-password?token=abc` | contact notice |

#### Scenario: Demo mode keeps the reset flow

- **WHEN** `VITE_API_BASE_URL` is not set and the visitor requests a reset link for a demo account
- **THEN** the demo flow creates the link as described by "Request a reset link"


<!-- @trace
source: api-auth (PR #73)
updated: 2026-12-22
code:
  - src/features/login/pages/SignInRoutes.tsx
  - src/features/login/pages/ApiForgotPasswordPage.tsx
  - src/features/login/routes.tsx
  - README.md
tests:
  - src/features/login/pages/apiSignIn.dom.test.tsx
-->
