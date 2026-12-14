# account-navigation Specification

## Purpose

Defines how a signed-in user reaches the account information area from the sidebar, what the account home page shows, how the top bar tabs behave inside the area, and how the logout entry signs the user out.

## Requirements

### Requirement: Account area entry and routes

The system SHALL serve the account information area at `/account` for every role (admin, manager, employee). The area SHALL contain these pages: account home at `/account`, profile at `/account/profile`, profile edit at `/account/profile/edit`, password and privacy at `/account/security`, and change password at `/account/security/password`. The account area SHALL NOT appear as a sidebar menu item; the gear button in the sidebar profile area SHALL be the entry point.

#### Scenario: Gear button opens account home

- **WHEN** a signed-in user of any role clicks the gear button in the sidebar profile area
- **THEN** the browser navigates to `/account` and the account home page is shown

#### Scenario: Unknown sub-path

- **WHEN** the user opens `/account/unknown`
- **THEN** the system shows the not-found page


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
### Requirement: Account home content

The account home page SHALL show the current user's avatar, name, and a subtitle of department and job title separated by `｜`; the department SHALL be `—` when the user has no department. It SHALL show a 登出 button, a 個人資訊 card with the text 查看與編輯個人資料 linking to `/account/profile`, and a 密碼與隱私 card with the text 變更密碼、查看登入紀錄 linking to `/account/security`. The avatar SHALL show the saved avatar image when one exists, otherwise the first character of the user's name.

#### Scenario: Home shows current user

- **WHEN** 王小明 (department 業務部, job title 業務專員 in the account mock) opens `/account`
- **THEN** the page shows 王小明, the subtitle 業務部｜業務專員, the 登出 button and both cards

#### Scenario: Admin without department

- **WHEN** the admin user, whose department is null, opens `/account`
- **THEN** the subtitle shows `—` in place of the department

#### Scenario: Card navigation

- **WHEN** the user clicks the 密碼與隱私 card
- **THEN** the browser navigates to `/account/security`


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
### Requirement: Account top bar tabs

Inside the account area the top bar SHALL show a 帳號資訊 tab first, without a close button. Visiting a page under `/account/profile` SHALL open a 個人資訊 tab and visiting a page under `/account/security` SHALL open a 密碼與隱私 tab; each section tab SHALL have a close button and SHALL appear to the right in the order it was first opened. Each section tab SHALL remember the last page visited inside its section and selecting it SHALL return to that page. The open section tabs SHALL be kept in sessionStorage key `eip.account.openTabs.v1` so they survive a page reload. The stored tabs SHALL record the user who opened them; when a different user is current (after signing out and another user signing in in the same browser tab, or after switching user), the area SHALL start with no section tabs and the cards SHALL go to the section roots. When the current user changes while a section sub-page is shown, the area SHALL replace it with that section's root, so the sub-page opened by the previous user is not recorded for the new user. Stored tabs without a user SHALL be treated as belonging to no one.

#### Scenario: Open both sections

- **WHEN** the user opens `/account/profile`, then goes back to the 帳號資訊 tab and opens the 密碼與隱私 card
- **THEN** the top bar shows 帳號資訊, 個人資訊, 密碼與隱私 in that order with 密碼與隱私 selected

#### Scenario: Section tab remembers its page

- **WHEN** the user is on `/account/profile/edit`, selects the 帳號資訊 tab, then selects the 個人資訊 tab
- **THEN** the browser returns to `/account/profile/edit`

#### Scenario: Card reuses an open section tab

- **WHEN** the 個人資訊 tab is already open at `/account/profile/edit` and the user clicks the 個人資訊 card on account home
- **THEN** the browser navigates to `/account/profile/edit` and no second 個人資訊 tab appears

#### Scenario: Reload keeps tabs

- **WHEN** the 個人資訊 and 密碼與隱私 tabs are open and the user reloads the page
- **THEN** both tabs are still shown

#### Scenario: Next user starts with fresh tabs

- **WHEN** user 9 has the 個人資訊 tab at `/account/profile/edit` and the 密碼與隱私 tab at `/account/security/password`, and user 1 then opens `/account` in the same browser tab
- **THEN** the top bar shows only 帳號資訊, the 個人資訊 card goes to `/account/profile`, and the 密碼與隱私 card goes to `/account/security`

#### Scenario: Switch user on a section sub-page

- **WHEN** user 9 is on `/account/profile/edit` (or `/account/security/password`) and the current user changes to user 10 without leaving the page
- **THEN** the browser replaces the page with the section root `/account/profile` (or `/account/security`), and after going back to 帳號資訊 the card for that section goes to the section root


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
### Requirement: Closing a section tab

Clicking the close button of a section tab SHALL remove the tab and discard any unsaved input on its pages. When the closed tab was selected, the browser SHALL navigate to the tab on its left (the 帳號資訊 tab at `/account` when none remains); when another tab was closed the current page SHALL stay unchanged.

#### Scenario: Close the selected tab

- **WHEN** tabs 帳號資訊, 個人資訊, 密碼與隱私 are open, 密碼與隱私 is selected, and the user closes it
- **THEN** the browser navigates to the last page of the 個人資訊 tab

#### Scenario: Close discards unsaved input

- **WHEN** the user types a new Email on `/account/profile/edit` without saving, closes the 個人資訊 tab, and opens the 個人資訊 card again
- **THEN** the profile page shows the saved Email, not the typed one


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
### Requirement: Unsaved input survives tab switching

Switching between tabs inside the account area SHALL keep each open tab's page mounted, so unsaved form input, selected avatar and validation messages on a section tab are still present when the user returns to it.

#### Scenario: Switch away and back while editing

- **WHEN** the user types `new@company.com` in the Email field on `/account/profile/edit`, selects the 密碼與隱私 tab, then selects the 個人資訊 tab
- **THEN** the Email field still contains `new@company.com`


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
### Requirement: Account data follows the current user

All account pages SHALL show the data of the current user from `useCurrentUser()`. When the current user changes, the pages SHALL show the new user's data and SHALL discard unsaved inputs of the previous user.

#### Scenario: Switch current user

- **WHEN** the current user changes from the admin to 王小明 while `/account/profile` is shown
- **THEN** the page shows 王小明's name, employee number and contact data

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
### Requirement: Logout signs the user out

Clicking 登出 on account home SHALL call `useAuth().signOut()` and navigate with history replace to `/login` without a `from` location state, so the next user who signs in lands on `/` rather than on the previous user's account pages. No confirmation dialog SHALL open.

#### Scenario: Click logout

- **WHEN** user 9 is signed in and clicks 登出 on account home
- **THEN** `useAuth().signOut()` is called once, the location is `/login`, and the location state has no `from`

<!-- @trace
source: account-real-logout
updated: 2026-12-14
code:
  - src/features/account/pages/AccountHomePage.tsx
  - src/features/account/pages/PasswordChangePage.tsx
tests:
  - src/features/account/pages/navigation.dom.test.tsx
  - src/features/account/pages/logout.dom.test.tsx
  - src/features/account/test/mountApp.tsx
-->