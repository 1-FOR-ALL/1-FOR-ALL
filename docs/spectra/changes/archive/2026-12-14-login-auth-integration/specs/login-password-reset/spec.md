## MODIFIED Requirements

### Requirement: Set a new password

The reset page at `/reset-password?token=<token>` SHALL show the title 設定新密碼, the subtitle 帳號：userNNN, the fields 新密碼 * and 確認新密碼 *, the password rules panel, and a full-width 確認重設 button, with the same validation as the forced change page. A successful reset SHALL save, in one localStorage write, the new password (keeping the 3 most recent), the last change time set to now, the token marked used, and the cleared failed attempts and lock of the account; it SHALL then open the dialog 密碼已重設 with 請使用新密碼重新登入。 and the button 返回登入, which navigates to `/login`. When the write fails, nothing SHALL change and the page SHALL show the storage failure message. The user SHALL NOT be signed in by the reset. Reopening or reloading the reset page with a token that was used by a successful reset SHALL show the 密碼已重設 dialog again. When the token does not exist, was replaced by 重新寄送, or expired, the mail preview and the reset page SHALL show 連結已失效 with a 重新申請 button that navigates to `/forgot-password`; the mail preview SHALL also show 連結已失效 for a used token.

#### Scenario: Reset then sign in

- **WHEN** user 9 resets the password to `Abcdef1!` and signs in with it
- **THEN** sign-in succeeds, and signing in with `Passw0rd!` fails

#### Scenario: Reload after a successful reset

- **WHEN** user 9 resets the password with token `t1` and reloads `/reset-password?token=t1`
- **THEN** the page shows the 密碼已重設 dialog and not 連結已失效

##### Example: token validity

| Token state | Now | Reset page shows |
| ----------- | --- | ---------------- |
| issued 10:00 | 10:29 | form |
| issued 10:00 | 10:30 | 連結已失效 |
| superseded by 重新寄送 | 10:05 | 連結已失效 |
| used by a successful reset at 10:05 | 10:10 | 密碼已重設 dialog |
