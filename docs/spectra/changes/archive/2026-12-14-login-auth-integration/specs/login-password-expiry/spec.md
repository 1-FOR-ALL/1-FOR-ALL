## MODIFIED Requirements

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

### Requirement: Forced password change

The forced change page at `/login/change-password` SHALL show the title 請變更密碼, the subtitle 帳號：userNNN, an info banner 密碼已過期 with 密碼每 3 個月須變更，請設定新密碼後再繼續使用。, the fields 新密碼 * and 確認新密碼 * (helper 請再次輸入新密碼), the password rules panel, a primary button 變更密碼並登入, and a text button 登出. Submitting a valid new password SHALL save the new password (keeping at most the 3 most recent passwords including the new one), the last change time, and the ticket's completed state in one localStorage write; when that write fails, none of them SHALL change, the page SHALL show the storage failure message, and submitting the same new password again SHALL be able to complete the change. After a successful save the page SHALL open the dialog 密碼已更新 with 新密碼已生效，下次須變更日期為 YYYY / MM / DD。 and the button 進入系統. 進入系統 SHALL remove the ticket, then call `useAuth().signIn(userId)` and navigate with history replace to the location state `from` when it is a path starting with `/` and not starting with `//`, and to `/` otherwise; when removing the ticket fails, the dialog SHALL show the storage failure message and the user SHALL NOT be signed in. Reloading the page after a successful save and before 進入系統 SHALL show the 密碼已更新 dialog again. 登出 SHALL discard the ticket and navigate to `/login` without changing `useAuth().userId`. Opening the page without a valid ticket, or with a ticket older than 30 minutes, SHALL redirect to `/login`. When the ticket stops being valid while the page is open, the app SHALL navigate to `/login` keeping the original `from` and the sign-in page SHALL explain why: after a successful save, pressing 進入系統 SHALL show the info banner 密碼已更新 with 請以新密碼重新登入。; before a successful save, submitting the form SHALL show the info banner 操作逾時 with 請重新登入後再變更密碼。 The banner SHALL disappear when the sign-in page shows another banner.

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
