# account-security Specification

## Purpose

Defines the password and privacy page: the password status with its three-month expiry, the recent login records, and changing the password with live rule checks, all backed by front-end mock data until a backend exists.

## Requirements

### Requirement: Password status

The password and privacy page at `/account/security` SHALL show the page title 密碼與隱私 and a 密碼 section with 上次變更時間：`YYYY / MM / DD HH:mm`, the line 密碼每 3 個月須變更・下次到期日：`YYYY / MM / DD`, and a 變更密碼 button that navigates to `/account/security/password`. The last change time SHALL come from localStorage `eip.account.v1` when the user has changed the password, otherwise from the account module mock. The due date SHALL be the last change date plus 3 calendar months, clamped to the last day of the month when that day does not exist.

#### Scenario: Default status

- **WHEN** a user without a stored password change opens `/account/security` and the mock last change time is `2026-09-15 14:32`
- **THEN** the page shows 上次變更時間：2026 / 09 / 15 14:32 and 下次到期日：2026 / 12 / 15

##### Example: due date calculation

| Last change | Due date |
| ----------- | -------- |
| 2026-09-15 | 2026-12-15 |
| 2026-11-30 | 2027-02-28 |
| 2027-11-30 | 2028-02-29 |
| 2026-12-31 | 2027-03-31 |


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
### Requirement: Login records

The page SHALL show a 登入紀錄 section labelled 顯示最近 7 筆 with a table of columns 登入時間, 裝置 / 瀏覽器, IP 位址 and 狀態. It SHALL list at most 7 records from the account module mock, newest first, with time shown as `YYYY/MM/DD HH:mm`. Status SHALL be shown as 成功 or 失敗, with 失敗 visually marked as an error.

#### Scenario: Newest first

- **WHEN** the mock contains records at `2026-11-20 09:10`, `2026-11-24 09:12` and `2026-11-22 22:05`
- **THEN** the table lists them in the order 2026/11/24 09:12, 2026/11/22 22:05, 2026/11/20 09:10

#### Scenario: More than 7 records

- **WHEN** the mock contains 9 records for the user
- **THEN** only the 7 newest are shown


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
### Requirement: Password rules checklist

The change password page at `/account/security/password` SHALL show the page title 變更密碼, required fields 舊密碼, 新密碼 and 確認新密碼 (masked), the hint 請再次輸入新密碼 under 確認新密碼, and a 密碼規則 panel listing: 至少 8 個字元, 包含大寫英文字母, 包含小寫英文字母, 包含數字, 包含特殊符號（如 ! @ # $）, 不可與前 3 次密碼相同. While 新密碼 is empty every rule SHALL show a neutral bullet; once it is not empty each rule SHALL show ✓ when met or ✕ in red when not met, updating on every keystroke. A special symbol SHALL be any character that is not an English letter, a digit or whitespace. The last rule SHALL compare against the user's last 3 passwords, including the current one.

#### Scenario: Live checklist

- **WHEN** the user types `abc1234` in 新密碼
- **THEN** 至少 8 個字元, 包含大寫英文字母 and 包含特殊符號 show ✕ and the other three rules show ✓

##### Example: rule evaluation

| New password | Unmet rules |
| ------------ | ----------- |
| `Abcdef1!` | none |
| `abcdef1!` | 包含大寫英文字母 |
| `Abcdefg!` | 包含數字 |
| `Abcdefg1` | 包含特殊符號 |
| `Ab1!` | 至少 8 個字元 |
| current password | 不可與前 3 次密碼相同 |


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

When validation passes, the system SHALL store for the current user in localStorage `eip.account.v1` the new password at the front of the password history (keeping at most 3 entries) and the change time as now, then open a dialog titled 密碼已變更 with the text 新密碼已生效，下次須變更日期為 `YYYY / MM / DD`。 and a single 確定 button. Because the login mechanism does not exist yet, the dialog SHALL NOT count down or log the user out. 確定 SHALL clear the form and navigate to `/account/security`, which shows the new last change time and due date. 取消 on the change password page SHALL clear the form and navigate to `/account/security` without saving.

#### Scenario: Change password

- **WHEN** on 2026-12-08 14:00 the user submits the correct 舊密碼 and new password `Abcdef1!` twice
- **THEN** the 密碼已變更 dialog shows 下次須變更日期為 2027 / 03 / 08
- **AND** after 確定 the page `/account/security` shows 上次變更時間：2026 / 12 / 08 14:00

#### Scenario: Old password reused

- **WHEN** the user changed the password from `Passw0rd!` to `Abcdef1!` and then tries `Passw0rd!` as the new password
- **THEN** the rule 不可與前 3 次密碼相同 shows ✕

#### Scenario: New password becomes the old password

- **WHEN** the user changed the password to `Abcdef1!` and opens 變更密碼 again
- **THEN** submitting `Abcdef1!` as 舊密碼 passes the old password check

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