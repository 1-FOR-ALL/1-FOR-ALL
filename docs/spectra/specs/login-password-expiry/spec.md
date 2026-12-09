# login-password-expiry Specification

## Purpose

Defines the three-month password expiry, the forced password change that an expired account must complete before entering the system, and the password rules shared by the login module's password forms.

## Requirements

### Requirement: Password expiry

A password SHALL expire 3 calendar months after its last change (clamped to the month's last day when that day does not exist); it is expired when the current time is on or after that due date. The mock last change time SHALL be `2026-09-15T14:32` for every account except `user016`, whose last change is `2026-08-01T09:00` so that its password is already expired. Signing in with a correct but expired password SHALL NOT record the user as signed in; it SHALL issue a one-time ticket kept in sessionStorage and navigate to `/login/change-password`.

#### Scenario: Expired account signs in

- **WHEN** `user016` signs in with `Passw0rd!` on 2026-12-08
- **THEN** the app navigates to `/login/change-password` and nobody is recorded as signed in

##### Example: expiry check

| Last change | Now | Expired |
| ----------- | --- | ------- |
| 2026-09-15 14:32 | 2026-12-08 | no |
| 2026-08-01 09:00 | 2026-12-08 | yes |
| 2026-09-15 14:32 | 2026-12-15 14:32 | yes |
| 2026-11-30 | 2027-02-27 | no |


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
### Requirement: Forced password change

The forced change page at `/login/change-password` SHALL show the title 請變更密碼, the subtitle 帳號：userNNN, an info banner 密碼已過期 with 密碼每 3 個月須變更，請設定新密碼後再繼續使用。, the fields 新密碼 * and 確認新密碼 * (helper 請再次輸入新密碼), the password rules panel, a primary button 變更密碼並登入, and a text button 登出. Submitting a valid new password SHALL store it (keeping at most the 3 most recent passwords including the new one), set the last change time to now, and open the dialog 密碼已更新 with 新密碼已生效，下次須變更日期為 YYYY / MM / DD。 and the button 進入系統, which records the user as signed in and navigates to `/`. 登出 SHALL discard the ticket and navigate to `/login`. Opening the page without a valid ticket SHALL redirect to `/login`.

#### Scenario: Change and enter

- **WHEN** `user016` submits `Abcdef1!` twice on 2026-12-08 14:00 and presses 進入系統
- **THEN** the dialog shows 下次須變更日期為 2027 / 03 / 08, user 16 is signed in, and signing in again with `Abcdef1!` succeeds without the forced change

#### Scenario: No ticket

- **WHEN** the user opens `/login/change-password` directly without a ticket
- **THEN** the app navigates to `/login`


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
### Requirement: Password rules

Both the forced change page and the reset page SHALL show a 密碼規則 panel with the same six rules as the account module's change password page, in this order: 至少 8 個字元; 包含大寫英文字母; 包含小寫英文字母; 包含數字; 包含特殊符號（如 ! @ # $）; 不可與前 3 次密碼相同. A special symbol SHALL be any character that is not an English letter, a digit or whitespace. While 新密碼 is empty every rule SHALL show a neutral bullet •; once it is not empty each rule SHALL show ✓ when met or ✕ in red when not met, updating on every keystroke. On submit, an empty 新密碼 SHALL show 請輸入新密碼 and an empty 確認新密碼 SHALL show 請再次輸入新密碼; a new password failing any rule SHALL show 新密碼未符合密碼規則，請參考下方說明 under 新密碼 and a banner 新密碼不符合規則 with 尚未符合： followed by the unmet rule names joined by 、 (包含特殊符號 without the example in parentheses); a mismatched confirmation SHALL show 兩次輸入的新密碼不一致 under 確認新密碼. The banner SHALL clear when the user edits 新密碼. The history rule SHALL compare against the account's stored passwords (at most the last 3, including the current one), which start as `Passw0rd!`.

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
| `Passw0rd!` | 不可與前 3 次密碼相同 |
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