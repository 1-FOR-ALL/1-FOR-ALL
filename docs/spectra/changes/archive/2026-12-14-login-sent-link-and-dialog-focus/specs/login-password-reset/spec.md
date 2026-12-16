## MODIFIED Requirements

### Requirement: Link sent page

The sent page SHALL show the title 請查看您的信箱, a banner 已寄出 with 已寄至 <masked email>，連結 30 分鐘內有效。, the text 若幾分鐘內沒有收到，請檢查垃圾郵件匣，或重新寄送。, a primary button 開啟重設信件（demo） that navigates to `/forgot-password/mail?token=<token>`, a secondary button 重新寄送 that issues a new token (invalidating the previous one), and a text button 返回登入. The masked email SHALL keep the first character of the local part, replace the rest of the local part with *, and keep the domain. Opening the sent page without a pending request SHALL redirect to `/forgot-password`. Each time the sent page is shown it SHALL check the request's token with `resetInfo(token, now)`; when the token is not valid (expired, replaced by 重新寄送, or used), the page SHALL show the error banner 連結已失效 with 請重新寄送重設連結。 instead of the 已寄出 banner, SHALL disable 開啟重設信件（demo）, and SHALL keep 重新寄送 and 返回登入 available.

#### Scenario: Resend invalidates the old link

- **WHEN** the user presses 重新寄送 on the sent page and then opens the mail preview with the previous token
- **THEN** the preview shows 連結已失效 while the new token opens the mail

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
- **THEN** the page shows 連結已失效 請重新寄送重設連結。 and not 30 分鐘內有效, 開啟重設信件（demo） is disabled, and after 重新寄送 the page shows the 已寄出 banner again and 開啟重設信件（demo） opens the mail preview for the new token


## ADDED Requirements

### Requirement: Completion dialogs take focus

When the 密碼已重設 dialog on the reset page or the 密碼已更新 dialog on the forced change page opens, keyboard focus SHALL move to the dialog's button (返回登入 or 進入系統), and the sign-in card behind the dialog SHALL be inert so its fields and buttons can neither be focused nor pressed.

#### Scenario: Reset completion dialog takes focus

- **WHEN** user 9 submits a valid new password on the reset page
- **THEN** focus is on 返回登入 in the 密碼已重設 dialog and 確認重設 is inside an inert region

#### Scenario: Forced change completion dialog takes focus

- **WHEN** `user016` submits a valid new password on the forced change page
- **THEN** focus is on 進入系統 in the 密碼已更新 dialog and 變更密碼並登入 is inside an inert region
