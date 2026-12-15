## ADDED Requirements

### Requirement: Login pages are registered as public pages

The login module SHALL register its pages through `featureModule.publicRoutes` in `src/features/login/module.tsx`, with no entries in `routes`: `/login` (index: sign-in page; child `change-password`), `/forgot-password` (index: forgot password page; children `sent` and `mail`), and `/reset-password`. These pages SHALL render through the site's real routes without the shared layout, and the fallback sign-in page SHALL NOT render.

#### Scenario: Site route shows the module sign-in page

- **WHEN** a signed-out visitor opens `/login` through the site routes built by `buildRootRoutes` with the login module registered
- **THEN** the page shows 1 FOR ALL with the 帳號 and 密碼 fields, the fallback heading is not shown, and no sidebar or top bar is rendered

##### Example: registered paths

| Path | Page |
| ---- | ---- |
| `/login` | sign-in page |
| `/login/change-password` | forced password change |
| `/forgot-password` | forgot password |
| `/forgot-password/sent` | link sent page |
| `/forgot-password/mail` | reset mail preview |
| `/reset-password` | set a new password |

### Requirement: Signed-in visitor opening the sign-in page

When `useAuth().userId` is not null, opening `/login` SHALL NOT show the sign-in form; it SHALL navigate with history replace to the location state `from` when it is a path starting with `/` and not starting with `//`, and to `/` otherwise. This SHALL apply to `/login` only; `/login/change-password`, `/forgot-password` and `/reset-password` SHALL stay reachable for signed-in visitors.

#### Scenario: Signed-in visitor is sent onward

- **WHEN** a visitor signed in as user 9 opens `/login`
- **THEN** the sign-in form is not shown and the location becomes `/`

##### Example: redirect targets

| Location state `from` | Destination |
| --------------------- | ----------- |
| (none) | `/` |
| `/files?folder=3#top` | `/files?folder=3#top` |
| `//evil.example` | `/` |

### Requirement: Storage failures

The login service SHALL save each change with a single localStorage write, so a failed write changes nothing. A write that fails with `QuotaExceededError` or `NS_ERROR_DOM_QUOTA_REACHED` SHALL be reported as 無法儲存，瀏覽器儲存空間不足; any other write failure SHALL be reported as 無法儲存，瀏覽器已封鎖本機儲存. When localStorage is unavailable (the browser blocks it, or reading it throws), the service SHALL keep sign-in checks, failed attempts, locks, password change tickets and reset links in memory for the current page only, and every password change (forced change and reset) SHALL fail with 無法儲存，瀏覽器已封鎖本機儲存 without changing the password. Each page SHALL show the reported message as an error banner and stay on the current page. A message from an earlier failed attempt SHALL be cleared when the user submits again, and SHALL NOT appear after a later successful save.

#### Scenario: Blocked storage does not pretend to reset

- **WHEN** localStorage is unavailable and user 9 submits a new password `Abcdef1!` on the reset page with a valid token
- **THEN** the page shows 無法儲存，瀏覽器已封鎖本機儲存, the dialog 密碼已重設 does not open, and signing in with `Passw0rd!` still succeeds

#### Scenario: Error clears after a successful retry

- **WHEN** a save fails once with 無法儲存，瀏覽器儲存空間不足 and the user submits again after storage recovers
- **THEN** the success dialog opens and no 無法儲存 banner is shown

##### Example: failure classification

| Storage condition | Reported message | Password changed |
| ----------------- | ---------------- | ---------------- |
| `setItem` throws `QuotaExceededError` | 無法儲存，瀏覽器儲存空間不足 | no |
| `setItem` throws `SecurityError` | 無法儲存，瀏覽器已封鎖本機儲存 | no |
| localStorage unavailable | 無法儲存，瀏覽器已封鎖本機儲存 | no |
| `getItem` throws | 無法儲存，瀏覽器已封鎖本機儲存 (on password change) | no |

## MODIFIED Requirements

### Requirement: Sign-in page

The login module SHALL provide a sign-in page at `/login` showing the brand title 1 FOR ALL, the subtitle 企業資訊入口, a 帳號 field, a 密碼 field (masked), a 忘記密碼？ text button that navigates to `/forgot-password`, and a full-width 登入 button. Pressing Enter in either field SHALL submit like the 登入 button. The username SHALL be matched case-insensitively after trimming surrounding spaces; usernames are `user` followed by the shared mock user id padded to three digits (`user001` to `user016`), and every account's initial password is `Passw0rd!`. A successful sign-in with a password that is not expired SHALL call `useAuth().signIn(userId)` and navigate with history replace to the location state `from` when it is a path starting with `/` and not starting with `//`, and to `/` otherwise.

#### Scenario: Successful sign-in

- **WHEN** a user enters `user009` and `Passw0rd!` and presses 登入, and the password is not expired
- **THEN** `useAuth().userId` is 9 and the app navigates to `/`

#### Scenario: Return to the original page

- **WHEN** a signed-out visitor opens `/approvals`, is redirected to `/login`, and signs in as `user009` with `Passw0rd!`
- **THEN** `useAuth().userId` is 9 and the location is `/approvals`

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

### Requirement: Sign-in state

The login module SHALL NOT keep its own signed-in state: the shared shell's `useAuth()` SHALL be the only record of who is signed in, and the login service SHALL NOT provide `signedInUserId()` or `signOut()`. A `session` field left in localStorage `eip.login.v1` by an earlier version SHALL be ignored. When localStorage holds no data or malformed data, the service SHALL start from the mock defaults. Nothing in the login module SHALL sign out a user who is signed in through `useAuth()`.

#### Scenario: Old session data is ignored

- **WHEN** `eip.login.v1` holds `{"session":{"userId":9}}` and `eip.auth.v1` is missing
- **THEN** the visitor is signed out and opening `/approvals` redirects to `/login`
