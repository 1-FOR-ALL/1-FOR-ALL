# account-profile Specification

## Purpose

Defines how a user views their personal information, updates the phone they maintain themselves, and uploads, crops or removes their avatar, while HR-maintained fields and the Email (the sign-in account, changed only in the 人員帳號 admin console) stay read-only.

## Requirements

### Requirement: Profile page shows personal information

The profile page at `/account/profile` SHALL show the page title 個人資訊, a header with avatar, name, the department and job title subtitle and an 編輯資料 button, and a 基本資料 section listing 姓名, 員工編號, 部門, 職稱, Email and 電話. The page SHALL NOT show a hire date. Name and department SHALL come from the shared user data. In demo mode (no `VITE_API_BASE_URL`), employee number, job title and the initial Email and phone SHALL come from the account module mock for that user id, and phone and avatar SHALL show the saved value from localStorage key `eip.account.v1` when the user has saved one. In backend mode, employee number, job title, Email and phone SHALL follow Requirement: Profile data in backend mode. A missing department, job title, Email or phone SHALL be shown as `—`.

#### Scenario: View profile

- **WHEN** 王小明 opens `/account/profile` without any saved changes in demo mode
- **THEN** the page lists his name, employee number, 業務部, job title, mock Email and mock phone, and no 到職日 row

#### Scenario: Edit button

- **WHEN** the user clicks 編輯資料
- **THEN** the browser navigates to `/account/profile/edit`


<!-- @trace
source: account-profile-api
updated: 2026-12-31
code:
  - src/features/account/components/ProfileStatus.tsx
  - src/features/account/data/profileApi.ts
  - src/features/account/data/useProfile.ts
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/pages/ProfilePage.tsx
tests:
  - src/features/account/data/profileApi.test.ts
  - src/features/account/data/useProfile.dom.test.tsx
  - src/features/account/pages/apiProfile.dom.test.tsx
-->

---
### Requirement: Edit page fields

The edit page at `/account/profile/edit` SHALL show the page title 編輯資料, the avatar area, the note 以下資料由人資部門維護，如需修改請聯絡人資 above read-only 姓名, 員工編號, 部門, 職稱 and Email, and an editable optional field 電話 prefilled with the current value. Email SHALL NOT be editable here, because it is the sign-in account and only the 人員帳號 admin console SHALL change it. In demo mode the hint under the phone field SHALL be 選填，只能包含數字、空白與 - +. In backend mode the phone field, its hint and its prefilled value SHALL follow Requirement: Edit page in backend mode. 取消 SHALL discard all unsaved changes, including a selected or removed avatar, and navigate to `/account/profile`.

#### Scenario: Cancel editing

- **WHEN** the user changes the phone to `0987654321` in demo mode and clicks 取消
- **THEN** the browser navigates to `/account/profile` and the phone still shows the saved value

#### Scenario: Cancel editing in backend mode

- **WHEN** the user changes the phone and selects a new avatar in backend mode and clicks 取消
- **THEN** the browser navigates to `/account/profile`, no write request is sent, and the page still shows the phone and avatar from the backend


<!-- @trace
source: account-profile-write-api
updated: 2026-12-31
code:
  - src/features/account/components/ui.tsx
  - src/features/account/data/profileApi.ts
  - src/features/account/data/useProfile.ts
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/validation.ts
tests:
  - src/features/account/data/profileApi.test.ts
  - src/features/account/data/useProfile.dom.test.tsx
  - src/features/account/pages/apiProfile.dom.test.tsx
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/validation.test.ts
-->

---
### Requirement: Phone validation

In demo mode, on 儲存 the system SHALL validate the phone before saving anything, using the same rule as the 人員帳號 admin console. The phone SHALL be trimmed; an empty phone SHALL be valid. A non-empty phone SHALL contain only digits, spaces, `-` and `+`. An invalid phone SHALL get a red border and the message 電話只能包含數字、空白與 - + below it, replacing the hint; a summary banner SHALL show 有 1 個欄位格式不符 with 請依欄位下方提示修正後再按「儲存」. Nothing SHALL be saved while the phone is invalid. The error SHALL clear when the user edits the field. In backend mode the phone SHALL instead be checked with the backend format in Requirement: Edit page in backend mode.

#### Scenario: Invalid phone

- **WHEN** the user enters phone `0912-34x` in demo mode and clicks 儲存
- **THEN** the phone shows 電話只能包含數字、空白與 - +, the banner shows 有 1 個欄位格式不符, and nothing is saved

##### Example: validation table

| Field | Input | Result |
| ----- | ----- | ------ |
| Phone | `` | valid, saved as empty and shown as `—` |
| Phone | ` 0912345678 ` | valid, saved as `0912345678` |
| Phone | `02-1234 5678` | valid, saved as `02-1234 5678` |
| Phone | `+886 912-345-678` | valid, saved as `+886 912-345-678` |
| Phone | `0912a45678` | 電話只能包含數字、空白與 - + |
| Phone | `02-1234-5678#123` | 電話只能包含數字、空白與 - + |


<!-- @trace
source: account-profile-write-api
updated: 2026-12-31
code:
  - src/features/account/components/ui.tsx
  - src/features/account/data/profileApi.ts
  - src/features/account/data/useProfile.ts
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/validation.ts
tests:
  - src/features/account/data/profileApi.test.ts
  - src/features/account/data/useProfile.dom.test.tsx
  - src/features/account/pages/apiProfile.dom.test.tsx
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/validation.test.ts
-->

---
### Requirement: Saving profile changes

In demo mode, when the phone is valid, 儲存 SHALL store the phone (trimmed) and the avatar change for the current user in localStorage `eip.account.v1`, then open a result dialog. In backend mode 儲存 SHALL send the changes to the backend as described in Requirement: Saving profile changes to the backend, and SHALL NOT write the phone or the avatar to `eip.account.v1`. If the avatar changed in this edit, the dialog SHALL be titled 頭像已更新 with the text 新頭像已套用至個人資訊與帳號資訊。; otherwise it SHALL be titled 資料已更新 with the text 您的個人資訊已成功儲存。. Both dialogs SHALL have a 返回個人資訊頁 button that navigates to `/account/profile`, where the saved values are shown. Saved data SHALL persist across reloads and SHALL be kept separately per user id.

#### Scenario: Save contact data

- **WHEN** the user enters phone `0987654321` in demo mode and clicks 儲存
- **THEN** the 資料已更新 dialog appears, and after 返回個人資訊頁 the profile page shows 電話 `0987654321`

#### Scenario: Data is per user

- **WHEN** 王小明 saves a new phone in demo mode and the current user is switched to 林冠宇
- **THEN** 林冠宇's profile shows his own mock phone


<!-- @trace
source: account-profile-write-api
updated: 2026-12-31
code:
  - src/features/account/components/ui.tsx
  - src/features/account/data/profileApi.ts
  - src/features/account/data/useProfile.ts
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/validation.ts
tests:
  - src/features/account/data/profileApi.test.ts
  - src/features/account/data/useProfile.dom.test.tsx
  - src/features/account/pages/apiProfile.dom.test.tsx
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/validation.test.ts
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

---
### Requirement: Profile data in backend mode

In backend mode (`VITE_API_BASE_URL` is set), the account module SHALL read the signed-in user's employee number, job title, Email, phone and avatar from `GET /api/auth/me` (`employee_no`, `job_title`, `email`, `phone`, `avatar_url`; a null text field is shown as `—`, a null `avatar_url` shows the name-initial avatar), and SHALL NOT show the account module mock, or a phone or avatar saved in `eip.account.v1`. Name and department SHALL still come from the shared user data. The account home page, the profile page and the edit page SHALL share one result per signed-in user and access token: switching between them SHALL NOT send another request, and 重新載入 SHALL read again. The `avatar_url` SHALL NOT be stored, because it is a short-lived address.

While the data is loading, the 基本資料 section SHALL show 載入個人資料中… instead of the four fields, the subtitle on the account home page and the profile page header SHALL show only the department, and the avatar SHALL show the name initial. When the request fails with anything other than 401, the page SHALL show 無法讀取個人資料（<reason>） with a 重新載入 button; data already read for the same user SHALL stay shown. A 401 SHALL be left to the shared sign-in handling. A response whose `employee_no` is not a string, or whose `job_title`, `email`, `phone` or `avatar_url` is neither a string nor null (including a missing field), SHALL be treated as a failure with the reason 伺服器回應的格式不正確.

When the avatar image fails to load, the avatar SHALL show the name initial, and the data SHALL be read again once in the background without showing 載入個人資料中…; a failure of the image from that new read SHALL NOT trigger another read until that image has loaded successfully once; after it has loaded, a later failure (for example when that address expires too) SHALL read again once in the same way. Several avatars failing on the same address at the same time SHALL trigger only one read. After a successful write described in Requirement: Saving profile changes to the backend, the shared result SHALL be updated from the write response without another `GET /api/auth/me`.

When the signed-in user or the access token changes, the previous data SHALL be dropped, the previous request and any write response for the previous user SHALL be ignored even if they arrive later, and the data SHALL be read again.

#### Scenario: Profile from the backend

- **WHEN** 王小明 opens `/account/profile` in backend mode and `GET /api/auth/me` returns `employee_no` `E0009`, `job_title` `業務專員`, `email` `ming@company.test`, `phone` null and `avatar_url` `https://files.test/a.jpg`
- **THEN** the page lists 員工編號 `E0009`, 職稱 業務專員, Email `ming@company.test` and 電話 `—`, shows the image `https://files.test/a.jpg` as the avatar, and no mock value

#### Scenario: Loading and failure

- **WHEN** `GET /api/auth/me` is still pending, then fails because the server cannot be reached, and the user clicks 重新載入 and it succeeds
- **THEN** the page first shows 載入個人資料中…, then 無法讀取個人資料（無法連線到伺服器） with 重新載入, and finally the four fields from the backend

#### Scenario: Another user signs in

- **WHEN** 王小明's request is still pending and 林冠宇 signs in in the same tab
- **THEN** the page never shows 王小明's employee number, phone or avatar to 林冠宇, and shows 林冠宇's data once his request returns

#### Scenario: Expired avatar address

- **WHEN** the avatar image from `avatar_url` fails to load
- **THEN** the avatar shows the name initial, `GET /api/auth/me` is sent once more while the fields stay shown, and the new `avatar_url` is shown when it returns

#### Scenario: New avatar address expires later

- **WHEN** address A fails to load, the background read returns address B, B loads, and B fails later on another account page
- **THEN** `GET /api/auth/me` is sent once more (three reads in total) and address C from that read is shown; if B had failed right away instead, no third read is sent


<!-- @trace
source: account-profile-write-api
updated: 2026-12-31
code:
  - src/features/account/components/ui.tsx
  - src/features/account/data/profileApi.ts
  - src/features/account/data/useProfile.ts
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/validation.ts
tests:
  - src/features/account/data/profileApi.test.ts
  - src/features/account/data/useProfile.dom.test.tsx
  - src/features/account/pages/apiProfile.dom.test.tsx
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/validation.test.ts
-->

---
### Requirement: Edit page in backend mode

In backend mode the edit page SHALL show 姓名, 員工編號, 部門, 職稱 and Email as read-only under the note 以下資料由人資部門維護，如需修改請聯絡人資, with the values from Requirement: Profile data in backend mode. Once the profile data has been read, the page SHALL show an editable optional field 電話 prefilled with the backend phone (empty when it is null) and the hint 選填，格式為 09XX-XXX-XXX. The avatar area SHALL show the backend avatar and SHALL allow upload, crop and remove, and SHALL NOT show 頭像目前只存在這台瀏覽器，其他人與其他裝置看不到.

The phone SHALL be trimmed; an empty phone means clearing it. A non-empty phone SHALL be accepted as `09XX-XXX-XXX` or as ten digits starting with `09`, and SHALL be sent as `09XX-XXX-XXX`. A phone whose trimmed text is the same as the backend phone SHALL NOT be checked, so that an existing backend phone in another format does not block saving only the avatar. Any other input SHALL show 電話格式為 09XX-XXX-XXX under the field with the summary banner 有 1 個欄位格式不符, and nothing SHALL be sent. The error SHALL clear when the user edits the field.

儲存 SHALL be enabled only when the profile data has been read and the phone differs from the value at opening (or at the last successful save) or the avatar has been changed. An accepted phone SHALL be compared in the `09XX-XXX-XXX` form it would be sent in, so the same number in another accepted form is not a change; after a successful save the field SHALL show the saved form. While the profile data is loading or has failed, the read-only section SHALL show the same message and 重新載入 as the profile page, the phone field SHALL NOT be shown, and the avatar SHALL stay selectable.

#### Scenario: Phone is editable

- **WHEN** 王小明 opens `/account/profile/edit` in backend mode and `GET /api/auth/me` returns `phone` `0912-345-678`
- **THEN** the page shows a phone input with `0912-345-678` and the hint 選填，格式為 09XX-XXX-XXX, and 儲存 is disabled until something changes

#### Scenario: Same phone in another form

- **WHEN** the backend phone is `0912-345-678` and the user changes the field to `0912345678`
- **THEN** 儲存 stays disabled

#### Scenario: Unchanged phone in an old format

- **WHEN** the backend phone is `02-2345-6789` and the user changes only the avatar and clicks 儲存
- **THEN** no phone format error is shown and only `PUT /api/auth/me/avatar` is sent

#### Scenario: Backend phone format

- **WHEN** the user enters a phone in backend mode and clicks 儲存
- **THEN** the phone is checked and sent as shown in the table

##### Example: phone inputs

| Input | Result |
| ----- | ------ |
| `0912-345-678` | sends `"0912-345-678"` |
| ` 0912345678 ` | sends `"0912-345-678"` |
| (empty) | sends `null` |
| `0912 345 678` | shows 電話格式為 09XX-XXX-XXX, sends nothing |
| `+886912345678` | shows 電話格式為 09XX-XXX-XXX, sends nothing |


<!-- @trace
source: account-profile-write-api
updated: 2026-12-31
code:
  - src/features/account/components/ui.tsx
  - src/features/account/data/profileApi.ts
  - src/features/account/data/useProfile.ts
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/validation.ts
tests:
  - src/features/account/data/profileApi.test.ts
  - src/features/account/data/useProfile.dom.test.tsx
  - src/features/account/pages/apiProfile.dom.test.tsx
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/validation.test.ts
-->

---
### Requirement: Saving profile changes to the backend

In backend mode 儲存 SHALL first send a changed phone with `PATCH /api/auth/me` and body `{ "phone": <value or null> }`, and only after it succeeds SHALL send a changed avatar: a new avatar as the cropped JPEG in multipart field `file` to `PUT /api/auth/me/avatar`, a removed avatar with `DELETE /api/auth/me/avatar`. An unchanged phone or avatar SHALL NOT be sent. While saving, 儲存, 取消, the avatar buttons and the phone field SHALL be disabled, and a second click SHALL NOT send another request.

儲存 SHALL remember the signed-in user and access token when it is clicked, taken from the stored sign-in itself rather than the page's user data, and SHALL send nothing when they do not match the ones the page read its data with. Before sending the avatar request, and before showing any result or message, it SHALL check the current sign-in again, because the avatar requests use the access token current at the time they are sent. When the user or the access token has changed or the user has signed out, it SHALL stop without sending the avatar request and without showing a result dialog or message. When the sign-in cannot be read for the moment, it SHALL NOT send the next request either, and SHALL keep every unsaved change and show in the 儲存失敗 banner 暫時無法確認登入狀態，請稍後再按一次「儲存」 before anything is sent, or 電話已儲存，頭像尚未送出。請稍後再按一次「儲存」 when the phone has been saved and the avatar has not been sent; the saved phone SHALL become the new baseline. Once the avatar request has been sent, a sign-in that cannot be read SHALL NOT hide its result.

When every sent request succeeds, the page SHALL open the result dialog described in Requirement: Saving profile changes. When the phone request fails, the avatar SHALL NOT be sent. When the phone succeeds and the avatar fails, the banner 儲存失敗 SHALL show 電話已儲存，頭像沒有儲存：<reason>, or 電話已儲存，頭像無法確認是否已儲存，請重新載入確認，或再按一次「儲存」 when the avatar request got no response, timed out or got an unreadable response; the saved phone SHALL become the new baseline, the unsaved avatar SHALL stay selected, and the next 儲存 SHALL send only the avatar. Failures SHALL be shown as follows, keeping every unsaved change:

| Failure | Message |
| ------- | ------- |
| phone 400 | under the phone field: 電話格式為 09XX-XXX-XXX |
| avatar 413 `FILE_TOO_LARGE` | 頭像檔案超過 2MB |
| avatar 415 `UNSUPPORTED_FILE_TYPE` | 頭像只支援 JPG / PNG |
| avatar other 400 | 頭像檔案無法上傳，請重新選擇 |
| 403 `PASSWORD_CHANGE_REQUIRED` | 請先變更密碼後再修改資料 |
| 401 | none; left to the shared sign-in handling |
| no response, timeout or an unreadable response | 無法確認是否已儲存，請重新載入確認，或再按一次「儲存」 |
| any other failure | 伺服器暫時無法儲存，請稍後再試 |

Every message except the phone 400 and 401 SHALL be shown in the 儲存失敗 banner.

#### Scenario: Save phone and avatar

- **WHEN** the user changes the phone to `0987-654-321`, uploads a new avatar and clicks 儲存 in backend mode
- **THEN** `PATCH /api/auth/me` is sent with `{ "phone": "0987-654-321" }`, then `PUT /api/auth/me/avatar` with a JPEG file, the 頭像已更新 dialog appears, and after 返回個人資訊頁 the profile page shows the new phone and avatar without another `GET /api/auth/me`

#### Scenario: Remove the avatar

- **WHEN** the user with a backend avatar clicks 移除 and then 儲存 in backend mode
- **THEN** only `DELETE /api/auth/me/avatar` is sent, the 頭像已更新 dialog appears, and every account page shows the name initial

#### Scenario: Avatar fails after the phone is saved

- **WHEN** the phone request succeeds, the avatar request returns 413 `FILE_TOO_LARGE`, and the user clicks 儲存 again
- **THEN** the banner shows 電話已儲存，頭像沒有儲存：頭像檔案超過 2MB, the selected avatar stays, and the second 儲存 sends only `PUT /api/auth/me/avatar`

#### Scenario: Avatar result is unknown after the phone is saved

- **WHEN** the phone request succeeds and the avatar request cannot reach the server
- **THEN** the banner shows 電話已儲存，頭像無法確認是否已儲存，請重新載入確認，或再按一次「儲存」 without saying the avatar was not saved, and the selected avatar stays

#### Scenario: Another user signs in while saving

- **WHEN** 王小明 changes the phone and uploads or removes the avatar, clicks 儲存, and 林冠宇 signs in in another tab (or 王小明 gets a new access token) before `PATCH /api/auth/me` returns successfully
- **THEN** only `PATCH /api/auth/me` is sent, no `PUT` or `DELETE /api/auth/me/avatar` is sent, no result dialog appears, and 林冠宇's avatar is unchanged

#### Scenario: Sign-in cannot be read when saving

- **WHEN** the stored sign-in cannot be read when the user clicks 儲存
- **THEN** nothing is sent, the banner shows 暫時無法確認登入狀態，請稍後再按一次「儲存」, the phone and the avatar change are kept, and 儲存 sends them once the sign-in can be read again

#### Scenario: Sign-in cannot be read before the avatar is sent

- **WHEN** the user changes the phone and uploads or removes the avatar, clicks 儲存, and the stored sign-in cannot be read when `PATCH /api/auth/me` returns successfully
- **THEN** only `PATCH /api/auth/me` is sent, the banner shows 電話已儲存，頭像尚未送出。請稍後再按一次「儲存」, the avatar change is kept, and the next 儲存 sends only the avatar request

#### Scenario: Backend rejects the phone

- **WHEN** `PATCH /api/auth/me` returns 400 with a field error for `phone`
- **THEN** the phone field shows 電話格式為 09XX-XXX-XXX, the avatar request is not sent, and the input is kept

#### Scenario: Result is unknown

- **WHEN** `PATCH /api/auth/me` cannot reach the server
- **THEN** the banner 儲存失敗 shows 無法確認是否已儲存，請重新載入確認，或再按一次「儲存」, the input is kept, and 儲存 can be clicked again

<!-- @trace
source: account-profile-write-api
updated: 2026-12-31
code:
  - src/features/account/components/ui.tsx
  - src/features/account/data/profileApi.ts
  - src/features/account/data/useProfile.ts
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/ProfileEditPage.tsx
  - src/features/account/pages/ProfilePage.tsx
  - src/features/account/validation.ts
tests:
  - src/features/account/data/profileApi.test.ts
  - src/features/account/data/useProfile.dom.test.tsx
  - src/features/account/pages/apiProfile.dom.test.tsx
  - src/features/account/pages/profile.dom.test.tsx
  - src/features/account/validation.test.ts
-->