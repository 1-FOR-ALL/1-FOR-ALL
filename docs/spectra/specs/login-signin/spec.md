# login-signin Specification

## Purpose

Defines the sign-in page, failed-attempt counting with a one-minute lockout, and how the login module keeps and clears the signed-in state, using front-end mock data until a backend exists.

## Requirements

### Requirement: Sign-in page

The login module SHALL provide a sign-in page at `/login` showing the brand title 1 FOR ALL, the subtitle 企業資訊入口, a 帳號 field, a 密碼 field (masked), a 忘記密碼？ text button that navigates to `/forgot-password`, and a full-width 登入 button. Pressing Enter in either field SHALL submit like the 登入 button. The username SHALL be matched case-insensitively after trimming surrounding spaces; usernames are `user` followed by the shared mock user id padded to three digits (`user001` to `user016`), and every account's initial password is `Passw0rd!`.

#### Scenario: Successful sign-in

- **WHEN** a user enters `user009` and `Passw0rd!` and presses 登入, and the password is not expired
- **THEN** the login service records user 9 as signed in and the app navigates to `/`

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
### Requirement: Failed attempts and lockout

The login service SHALL count consecutive failed attempts per entered username, including usernames that do not exist, and show the same message for both. After a failed attempt with fewer than 5 consecutive failures, the page SHALL show an error banner with the title 帳號或密碼錯誤 and the message 剩餘嘗試次數 N 次，連續錯誤 5 次將暫時鎖定 1 分鐘。, show 帳號或密碼錯誤，請重新輸入 under the password field, and clear the password field. The 5th consecutive failure SHALL lock that username for 1 minute. While locked, the page SHALL show the banner 帳號已暫時鎖定 with 連續輸入錯誤 5 次，請於 1 分鐘後再試。, disable both fields and the 登入 button, and replace 忘記密碼？ with a secondary button 改用 Email 重設密碼 that navigates to `/forgot-password`. When the lock expires the page SHALL become usable again without reloading, and the count SHALL restart from zero. A successful sign-in or a successful password reset SHALL clear the count and any lock for that username. The lock SHALL survive a page reload.

#### Scenario: Remaining attempts

- **WHEN** the user enters a wrong password for `user009` for the first time
- **THEN** the banner shows 剩餘嘗試次數 4 次，連續錯誤 5 次將暫時鎖定 1 分鐘。 and the password field is empty

#### Scenario: Lockout and recovery

- **WHEN** the 5th consecutive wrong password for `user009` is submitted at 10:00:00
- **THEN** the page shows 帳號已暫時鎖定, the fields and 登入 are disabled, and at 10:01:00 the fields are enabled again without a reload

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

The login service SHALL keep the signed-in user id in localStorage `eip.login.v1` so a reload keeps the user signed in, and SHALL provide `signOut()` that clears it. When localStorage holds no data or malformed data, the service SHALL start from the mock defaults with nobody signed in. When writing localStorage fails, the page SHALL show the banner 無法儲存，瀏覽器儲存空間不足 and stay on the current page.

#### Scenario: Reload keeps the session

- **WHEN** user 9 has signed in and the service is recreated from the same storage
- **THEN** `signedInUserId()` returns 9, and after `signOut()` it returns null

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