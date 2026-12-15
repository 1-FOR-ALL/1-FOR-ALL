## MODIFIED Requirements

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

### Requirement: Successful password change

When validation passes, the system SHALL compare 舊密碼 with the current password and, when it matches, store for the current user in localStorage `eip.login.v1` (the login module's password data) the new password at the front of the password history (keeping at most 3 entries) and the change time as now, then open a dialog titled 密碼已變更 with the text 新密碼已生效，下次須變更日期為 `YYYY / MM / DD`。 and a single 確定 button. The new password SHALL be the one required by the sign-in page from then on, and the old password SHALL no longer sign in. The dialog SHALL NOT count down or log the user out; the user stays signed in. When the password was changed elsewhere (for example in another tab) after the form was filled, the system SHALL check 舊密碼 and the password history against the latest saved data, and show the same errors as Change password validation instead of saving. When the save fails, the page SHALL show a banner 儲存失敗 with the storage failure message and nothing SHALL change. 確定 SHALL clear the form and navigate to `/account/security`, which shows the new last change time and due date. 取消 on the change password page SHALL clear the form and navigate to `/account/security` without saving. Passwords saved in `eip.account.v1` by earlier versions SHALL be ignored.

#### Scenario: Change password

- **WHEN** on 2026-12-08 14:00 the user submits the correct 舊密碼 and new password `Abcdef1!` twice
- **THEN** the 密碼已變更 dialog shows 下次須變更日期為 2027 / 03 / 08
- **AND** after 確定 the page `/account/security` shows 上次變更時間：2026 / 12 / 08 14:00

#### Scenario: Sign in with the new password

- **WHEN** user 9 changed the password from `Passw0rd!` to `Abcdef1!` on the change password page
- **THEN** signing in as `user009` with `Abcdef1!` succeeds and signing in with `Passw0rd!` fails

#### Scenario: Old password reused

- **WHEN** the user changed the password from `Passw0rd!` to `Abcdef1!` and then tries `Passw0rd!` as the new password
- **THEN** the rule 不可與前 3 次密碼相同 shows ✕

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
