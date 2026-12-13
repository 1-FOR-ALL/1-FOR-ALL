# account-profile Specification

## Purpose

Defines how a user views their personal information, updates the Email and phone they maintain themselves, and uploads, crops or removes their avatar, while HR-maintained fields stay read-only.

## Requirements

### Requirement: Profile page shows personal information

The profile page at `/account/profile` SHALL show the page title 個人資訊, a header with avatar, name, the department and job title subtitle and an 編輯資料 button, and a 基本資料 section listing 姓名, 員工編號, 部門, 職稱, Email, 電話 and 到職日. Name and department SHALL come from the shared user data; employee number, job title, hire date and the initial Email and phone SHALL come from the account module mock for that user id. Email, phone and avatar SHALL show the saved value from localStorage key `eip.account.v1` when the user has saved one. The hire date SHALL be shown as `YYYY / MM / DD`. A missing department SHALL be shown as `—`.

#### Scenario: View profile

- **WHEN** 王小明 opens `/account/profile` without any saved changes
- **THEN** the page lists his name, employee number, 業務部, job title, mock Email, mock phone and hire date

##### Example: hire date format

- **GIVEN** the mock hire date `2021-03-01`
- **WHEN** the profile page is shown
- **THEN** 到職日 shows `2021 / 03 / 01`

#### Scenario: Edit button

- **WHEN** the user clicks 編輯資料
- **THEN** the browser navigates to `/account/profile/edit`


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
### Requirement: Edit page fields

The edit page at `/account/profile/edit` SHALL show the page title 編輯資料, the avatar area, the note 以下資料由人資部門維護，如需修改請聯絡人資 above read-only 姓名, 員工編號, 部門 and 職稱, and editable required fields Email and 電話 prefilled with the current values. Under the fields it SHALL show the hints 格式：name@company.com and 格式：10 碼數字，例：0912345678. 取消 SHALL discard all unsaved changes, including a selected or removed avatar, and navigate to `/account/profile`.

#### Scenario: Cancel editing

- **WHEN** the user changes the phone to `0987654321` and clicks 取消
- **THEN** the browser navigates to `/account/profile` and the phone still shows the saved value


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
### Requirement: Email and phone validation

On 儲存 the system SHALL validate both fields before saving anything. Email SHALL be non-empty and match `local@domain.tld` (no spaces, one `@`, at least one dot in the domain part). Phone SHALL, after removing spaces and hyphens, be exactly 10 digits starting with `09`. Each invalid field SHALL get a red border and its own message below it, replacing the hint; a summary banner SHALL show 有 N 個欄位格式不符 with 請依欄位下方提示修正後再按「儲存」. Nothing SHALL be saved while any field is invalid. A field's error SHALL clear when the user edits that field.

#### Scenario: Two invalid fields

- **WHEN** the user enters Email `xiaoming.wang@company` and phone `0912-34` and clicks 儲存
- **THEN** Email shows Email 格式不正確，例：name@company.com, phone shows 請輸入 10 碼手機號碼，例：0912345678, and the banner shows 有 2 個欄位格式不符

##### Example: validation table

| Field | Input | Result |
| ----- | ----- | ------ |
| Email | `` | 請輸入 Email |
| Email | `name@company.com` | valid |
| Email | `name@company` | Email 格式不正確，例：name@company.com |
| Email | `a b@company.com` | Email 格式不正確，例：name@company.com |
| Phone | `` | 請輸入電話 |
| Phone | `0912345678` | valid, saved as `0912-345-678` |
| Phone | `0912-345-678` | valid, saved as `0912-345-678` |
| Phone | `0212345678` | 請輸入 10 碼手機號碼，例：0912345678 |
| Phone | `091234567` | 請輸入 10 碼手機號碼，例：0912345678 |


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
### Requirement: Saving profile changes

When both fields are valid, 儲存 SHALL store Email (trimmed), phone (formatted as `09XX-XXX-XXX`) and the avatar change for the current user in localStorage `eip.account.v1`, then open a result dialog. If the avatar changed in this edit, the dialog SHALL be titled 頭像已更新 with the text 新頭像已套用至個人資訊與帳號資訊。; otherwise it SHALL be titled 資料已更新 with the text 您的個人資訊已成功儲存。. Both dialogs SHALL have a 返回個人資訊頁 button that navigates to `/account/profile`, where the saved values are shown. Saved data SHALL persist across reloads and SHALL be kept separately per user id.

#### Scenario: Save contact data

- **WHEN** the user enters phone `0987654321` and clicks 儲存
- **THEN** the 資料已更新 dialog appears, and after 返回個人資訊頁 the profile page shows 電話 `0987-654-321`

#### Scenario: Data is per user

- **WHEN** 王小明 saves a new Email and the current user is switched to 林冠宇
- **THEN** 林冠宇's profile shows his own mock Email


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
### Requirement: Avatar file selection

上傳頭像 (or 更換頭像 once an avatar is selected or saved) SHALL open a file picker. The system SHALL accept only JPEG or PNG files no larger than 2 MB (2,097,152 bytes). A rejected file SHALL show an error banner 無法使用此檔案：<file name>（<size> MB）。頭像僅支援 JPG / PNG，且檔案大小須在 2MB 以內，請重新選擇。 and SHALL not change the avatar. An accepted file SHALL open the crop dialog.

#### Scenario: Reject HEIC file

- **WHEN** the user selects `avatar_wang.heic` of 3.6 MB
- **THEN** the banner shows 無法使用此檔案：avatar_wang.heic（3.6 MB）。頭像僅支援 JPG / PNG，且檔案大小須在 2MB 以內，請重新選擇。

##### Example: file acceptance

| File | Type | Size | Result |
| ---- | ---- | ---- | ------ |
| a.jpg | image/jpeg | 1.2 MB | crop dialog opens |
| a.png | image/png | 2,097,152 bytes | crop dialog opens |
| a.png | image/png | 2,097,153 bytes | rejected |
| a.gif | image/gif | 0.1 MB | rejected |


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
### Requirement: Avatar crop dialog

The crop dialog titled 調整頭像 SHALL show the image under a circular frame, a 縮放 slider with － and ＋ buttons, the hint 拖曳圖片可調整位置，圓形範圍內為頭像顯示區域。, and 取消 / 確定 buttons. Dragging SHALL move the image and the slider SHALL zoom from 1x (image covers the circle) to 3x; the image SHALL always cover the whole circle. 取消 SHALL close the dialog without changing the avatar. 確定 SHALL produce a square 256 × 256 px JPEG of the area inside the circle, show it as the pending avatar on the edit page with the text 已選擇 <file name>（<size> MB），按「儲存」後生效, and show 更換頭像 and 移除 buttons.

#### Scenario: Confirm crop

- **WHEN** the user selects `avatar_wang.jpg` (1.2 MB), zooms in and clicks 確定
- **THEN** the edit page shows the cropped image and 已選擇 avatar_wang.jpg（1.2 MB），按「儲存」後生效
- **AND** the profile page still shows the old avatar until 儲存 is clicked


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
### Requirement: Avatar removal

When the edit page shows a pending or saved avatar, 移除 SHALL make the pending avatar empty, show the name-initial avatar with the 上傳頭像 button and the hint 支援 JPG / PNG，檔案大小 2MB 以內. Saving after removal SHALL delete the stored avatar so every account page shows the name initial again.

#### Scenario: Remove saved avatar

- **WHEN** the user has a saved avatar, clicks 移除 and then 儲存
- **THEN** the 頭像已更新 dialog appears and the profile and account home pages show the name initial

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