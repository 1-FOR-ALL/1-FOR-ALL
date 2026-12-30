# auth-session Specification

## Purpose

The shared app shell keeps who is signed in, sends signed-out visitors to the sign-in page, and makes the current user and the feature modules' shared state available only on pages that require sign-in. Until a feature module registers the sign-in page, the shell provides a fallback sign-in page so development can continue.

## Requirements

### Requirement: Signed-in user is persisted in local storage

In demo mode (no backend URL configured; see "Backend mode is selected by configuration"), the shell SHALL store the signed-in user's id as a decimal string in localStorage under the key `eip.auth.v1`. On load, the shell SHALL treat the visitor as signed in only when the stored value is the id of a user in `mockUsers`; a missing, non-numeric, or unknown value SHALL mean signed out. The shell SHALL NOT read the old key `eip.devUserId`. When the browser blocks localStorage, signing in and out SHALL still take effect for the current page and SHALL NOT throw.

#### Scenario: Stored value decides the initial sign-in state

- **WHEN** the app loads with a given value under `eip.auth.v1`
- **THEN** the initial sign-in state follows the stored value

##### Example: stored values

| `eip.auth.v1` | `eip.devUserId` | Initial state |
| --- | --- | --- |
| (missing) | `3` | signed out |
| `2` (a mock user id) | (missing) | signed in as user 2 |
| `999` (no such user) | (missing) | signed out |
| `abc` | (missing) | signed out |

#### Scenario: Blocked storage keeps the session in memory

- **WHEN** localStorage throws on read and write, and the visitor signs in as user 2
- **THEN** no error is thrown and the visitor is signed in as user 2 until the page is reloaded


<!-- @trace
source: auth-shell
updated: 2026-12-13
code:
  - src/main.tsx
  - src/auth/authContext.ts
  - src/auth/signInRedirect.ts
  - src/pages/FallbackSignInPage.tsx
  - src/types.ts
  - AGENTS.md
  - src/auth/currentUserContext.ts
  - src/app/featureModules.ts
  - src/config/navItems.ts
  - src/lib/localPreferences.ts
  - src/pages/PublicPlaceholderPage.tsx
  - src/app/ModuleProviders.tsx
  - src/router.tsx
  - src/app/appRoutes.tsx
  - src/auth/CurrentUserProvider.tsx
  - docs/conventions/module-guide.md
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
tests:
  - src/app/ModuleProviders.test.tsx
  - src/app/featureModules.test.ts
  - src/app/appRoutes.test.tsx
  - src/auth/auth.test.tsx
-->

---
### Requirement: Auth hook signs in and out

The shell SHALL export a `useAuth()` hook that returns the signed-in user id (`null` when signed out), `signIn(userId)`, and `signOut()`. In demo mode, `signIn` with an id of a user in `mockUsers` SHALL sign that user in and store the id; `signIn` with any other id SHALL change nothing. `signOut` SHALL sign out and remove the stored value. `useAuth()` SHALL be usable on every page, including pages that do not require sign-in.

#### Scenario: Sign in, ignore unknown id, sign out

- **WHEN** a signed-out visitor calls `signIn(2)`, then `signIn(999)`, then `signOut()`
- **THEN** the user id is `2` after the first call, still `2` after the second call, and `null` after `signOut()`, with `eip.auth.v1` removed from localStorage


<!-- @trace
source: auth-shell
updated: 2026-12-13
code:
  - src/main.tsx
  - src/auth/authContext.ts
  - src/auth/signInRedirect.ts
  - src/pages/FallbackSignInPage.tsx
  - src/types.ts
  - AGENTS.md
  - src/auth/currentUserContext.ts
  - src/app/featureModules.ts
  - src/config/navItems.ts
  - src/lib/localPreferences.ts
  - src/pages/PublicPlaceholderPage.tsx
  - src/app/ModuleProviders.tsx
  - src/router.tsx
  - src/app/appRoutes.tsx
  - src/auth/CurrentUserProvider.tsx
  - docs/conventions/module-guide.md
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
tests:
  - src/app/ModuleProviders.test.tsx
  - src/app/featureModules.test.ts
  - src/app/appRoutes.test.tsx
  - src/auth/auth.test.tsx
-->

---
### Requirement: Pages that require sign-in redirect signed-out visitors

Every page under the shared layout (every `navItems` and `standalonePages` path, their child routes, and the not-found page) SHALL require sign-in. A signed-out visitor opening such a page SHALL be redirected to `/login` with history replace, and the redirect SHALL carry the originally requested location (path, query string, and hash) in the router location state as `from`. A signed-in visitor SHALL see the page as before this change.

#### Scenario: Signed-out visitor is sent to the sign-in page

- **WHEN** a signed-out visitor opens `/files?folder=3#top`
- **THEN** the current location becomes `/login`, the location state `from` is `/files?folder=3#top`, and no part of the shared layout (sidebar, top bar) is rendered

#### Scenario: Signed-in visitor opens the page

- **WHEN** a visitor signed in as an employee opens `/files`
- **THEN** the 檔案管理 page renders inside the shared layout


<!-- @trace
source: auth-shell
updated: 2026-12-13
code:
  - src/main.tsx
  - src/auth/authContext.ts
  - src/auth/signInRedirect.ts
  - src/pages/FallbackSignInPage.tsx
  - src/types.ts
  - AGENTS.md
  - src/auth/currentUserContext.ts
  - src/app/featureModules.ts
  - src/config/navItems.ts
  - src/lib/localPreferences.ts
  - src/pages/PublicPlaceholderPage.tsx
  - src/app/ModuleProviders.tsx
  - src/router.tsx
  - src/app/appRoutes.tsx
  - src/auth/CurrentUserProvider.tsx
  - docs/conventions/module-guide.md
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
tests:
  - src/app/ModuleProviders.test.tsx
  - src/app/featureModules.test.ts
  - src/app/appRoutes.test.tsx
  - src/auth/auth.test.tsx
-->

---
### Requirement: Current user is available only on pages that require sign-in

`useCurrentUser()` SHALL keep returning `{ currentUser, setCurrentUserId }` with the same types as before this change, and SHALL return the signed-in user on pages that require sign-in. `setCurrentUserId(id)` SHALL behave like `signIn(id)`. Calling `useCurrentUser()` outside pages that require sign-in SHALL throw an error with the message `useCurrentUser 只能在需登入的頁面使用`. The development role switcher SHALL sign in as the user chosen in its list.

#### Scenario: Role switcher signs in as the chosen user

- **WHEN** a visitor signed in as user 1 chooses user 3 in the development role switcher
- **THEN** `useCurrentUser().currentUser.id` is `3` on the next render and `eip.auth.v1` stores `3`


<!-- @trace
source: auth-shell
updated: 2026-12-13
code:
  - src/main.tsx
  - src/auth/authContext.ts
  - src/auth/signInRedirect.ts
  - src/pages/FallbackSignInPage.tsx
  - src/types.ts
  - AGENTS.md
  - src/auth/currentUserContext.ts
  - src/app/featureModules.ts
  - src/config/navItems.ts
  - src/lib/localPreferences.ts
  - src/pages/PublicPlaceholderPage.tsx
  - src/app/ModuleProviders.tsx
  - src/router.tsx
  - src/app/appRoutes.tsx
  - src/auth/CurrentUserProvider.tsx
  - docs/conventions/module-guide.md
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
tests:
  - src/app/ModuleProviders.test.tsx
  - src/app/featureModules.test.ts
  - src/app/appRoutes.test.tsx
  - src/auth/auth.test.tsx
-->

---
### Requirement: Module providers wrap only pages that require sign-in

The feature modules' `Provider` components and the sidebar pending-count collection SHALL wrap only the pages that require sign-in, in the same order as before (module folder name, alphabetical, first outermost; pending counts innermost). Pages that do not require sign-in SHALL render without any module Provider and without running any module's `usePendingCount`. Switching the signed-in user while staying on pages that require sign-in SHALL NOT remount the module Providers, so module state kept in memory survives a user switch.

#### Scenario: Sign-in page renders without module providers

- **WHEN** a signed-out visitor is on `/login`
- **THEN** no module Provider is mounted and no `usePendingCount` hook is called

#### Scenario: Module state survives a user switch

- **WHEN** a module Provider holds in-memory state and the signed-in user changes through the role switcher
- **THEN** the Provider is not remounted and its state is unchanged


<!-- @trace
source: auth-shell
updated: 2026-12-13
code:
  - src/main.tsx
  - src/auth/authContext.ts
  - src/auth/signInRedirect.ts
  - src/pages/FallbackSignInPage.tsx
  - src/types.ts
  - AGENTS.md
  - src/auth/currentUserContext.ts
  - src/app/featureModules.ts
  - src/config/navItems.ts
  - src/lib/localPreferences.ts
  - src/pages/PublicPlaceholderPage.tsx
  - src/app/ModuleProviders.tsx
  - src/router.tsx
  - src/app/appRoutes.tsx
  - src/auth/CurrentUserProvider.tsx
  - docs/conventions/module-guide.md
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
tests:
  - src/app/ModuleProviders.test.tsx
  - src/app/featureModules.test.ts
  - src/app/appRoutes.test.tsx
  - src/auth/auth.test.tsx
-->

---
### Requirement: Fallback sign-in page before the sign-in module exists

When no feature module registers `/login` through `publicRoutes`, the shell SHALL render a fallback page at `/login` in every build mode. The page SHALL show the heading 登入功能建置中, a list of every user in `mockUsers` (name, role, and department when present) with the first user selected, and a 登入 button. Pressing 登入 SHALL sign in as the selected user and navigate with history replace to the location state `from` when it is a path starting with `/` and not starting with `//`, and to `/` otherwise. When a module registers `/login`, the module's page SHALL be used and the fallback page SHALL NOT render.

#### Scenario: Sign in from the fallback page returns to the original page

- **WHEN** a signed-out visitor opens `/approvals`, is redirected to `/login`, selects a manager, and presses 登入
- **THEN** the visitor is signed in as that manager and the current location is `/approvals`

#### Scenario: Sign in without an original page goes home

- **WHEN** a signed-out visitor opens `/login` directly and presses 登入
- **THEN** the visitor is signed in as the first user in `mockUsers` and the current location is `/`

#### Scenario: Module sign-in page replaces the fallback

- **WHEN** a feature module registers `/login` in `publicRoutes`
- **THEN** `/login` renders the module's element and the heading 登入功能建置中 is not shown

<!-- @trace
source: auth-shell
updated: 2026-12-13
code:
  - src/main.tsx
  - src/auth/authContext.ts
  - src/auth/signInRedirect.ts
  - src/pages/FallbackSignInPage.tsx
  - src/types.ts
  - AGENTS.md
  - src/auth/currentUserContext.ts
  - src/app/featureModules.ts
  - src/config/navItems.ts
  - src/lib/localPreferences.ts
  - src/pages/PublicPlaceholderPage.tsx
  - src/app/ModuleProviders.tsx
  - src/router.tsx
  - src/app/appRoutes.tsx
  - src/auth/CurrentUserProvider.tsx
  - docs/conventions/module-guide.md
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
tests:
  - src/app/ModuleProviders.test.tsx
  - src/app/featureModules.test.ts
  - src/app/appRoutes.test.tsx
  - src/auth/auth.test.tsx
-->

---
### Requirement: Backend mode is selected by configuration

The shell SHALL run in backend mode when the environment variable `VITE_API_BASE_URL` is set to a non-empty value, and in demo mode otherwise. In demo mode the shell SHALL keep every behavior described by the other requirements of this specification and SHALL NOT send any request to the backend. In backend mode the requirements below whose names start with "Backend" SHALL replace the demo-mode rules for where the signed-in user comes from; everything not restated there (redirect to `/login`, `useAuth()`, `useCurrentUser()`, provider wrapping) SHALL stay the same. Automated tests SHALL run in demo mode unless a test sets the variable itself, regardless of the developer's local `.env.local`.

#### Scenario: No backend URL keeps demo mode

- **WHEN** `VITE_API_BASE_URL` is missing or blank and the app loads with `eip.auth.v1` = `2`
- **THEN** the visitor is signed in as mock user 2 and no network request is sent

#### Scenario: Backend URL turns on backend mode

- **WHEN** `VITE_API_BASE_URL` is `https://api.example` and the app loads with `eip.auth.v1` = `2` and no stored session
- **THEN** the visitor is signed out


<!-- @trace
source: api-shared (PR #72)
updated: 2026-12-22
code:
  - src/lib/api/client.ts
  - src/auth/apiSession.ts
  - src/auth/authApi.ts
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
  - src/auth/authContext.ts
  - src/layouts/AppLayout.tsx
  - vite.config.ts
  - .env.example
tests:
  - src/lib/api/client.test.ts
  - src/auth/apiSession.test.ts
  - src/auth/authApi.test.ts
  - src/auth/apiAuth.dom.test.tsx
-->

---
### Requirement: Backend session is the single shared sign-in record

In backend mode the shell SHALL keep one shared sign-in record in localStorage under the key `eip.auth.session.v1`, a JSON object holding the access token, its expiry time in milliseconds (`expiresAt`), and the signed-in user (`id`, `name`, `role`, `department`) as returned by the backend. The signed-in user, the token, and the expiry SHALL all be taken from this one record. The shell SHALL NOT read `eip.auth.v1` to decide who is signed in and SHALL NOT write it when signing in; signing out MAY remove it. The signed-in user's id is the backend employee id and SHALL NOT be looked up in `mockUsers`. A record that is missing, is not valid JSON, lacks a non-empty token, has an unknown role or department, or whose `expiresAt` is not later than the current time SHALL mean signed out. `signIn(id)` SHALL sign in only when `id` is the user of the session the page currently holds; any other id SHALL change nothing. `signOut()` SHALL remove the stored session.

#### Scenario: Stored session decides the initial sign-in state

- **WHEN** the app loads in backend mode with a given value under `eip.auth.session.v1`
- **THEN** the initial sign-in state follows the stored session

##### Example: stored sessions

| `eip.auth.session.v1` | `eip.auth.v1` | Initial state |
| --- | --- | --- |
| (missing) | `21` | signed out |
| valid session for employee 21, expires in 1 minute | (missing) | signed in as employee 21 |
| valid session for employee 21, expires in 1 minute | `1` | signed in as employee 21 |
| session for employee 21, expired 1 second ago | (missing) | signed out |
| `not json` | (missing) | signed out |

#### Scenario: Signing in does not write the demo-mode key

- **WHEN** a sign-in page stores a session for employee 21 and calls `signIn(21)` while `eip.auth.v1` holds `1`
- **THEN** the visitor is signed in as employee 21, `eip.auth.v1` still holds `1`, and a reload restores employee 21

#### Scenario: Demo-mode key cannot be written

- **WHEN** employee 21 is signed in, writing `eip.auth.v1` throws, and a sign-in page stores a session for employee 22 and calls `signIn(22)`
- **THEN** this page, a reloaded page, and any other tab all show employee 22 with employee 22's token


<!-- @trace
source: api-shared (PR #72)
updated: 2026-12-22
code:
  - src/lib/api/client.ts
  - src/auth/apiSession.ts
  - src/auth/authApi.ts
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
  - src/auth/authContext.ts
  - src/layouts/AppLayout.tsx
  - vite.config.ts
  - .env.example
tests:
  - src/lib/api/client.test.ts
  - src/auth/apiSession.test.ts
  - src/auth/authApi.test.ts
  - src/auth/apiAuth.dom.test.tsx
-->

---
### Requirement: Backend session is confirmed with the backend after load

In backend mode, whenever the page's signed-in user changes from signed out or from another user (on load, on sign-in, or on a sync from another tab), the shell SHALL request `GET /api/auth/me` once with the session token. When the response differs from the stored user in name, role, or department, the shell SHALL update the user in the session and the page SHALL show the new values without a reload. The shell SHALL write the update back to the shared record only when it has just read the shared record successfully and that record still holds the token the request was sent with; otherwise it SHALL skip the write. When the session exists only in the current page, the update SHALL stay in the current page. When the backend cannot be reached, the shell SHALL keep using the stored user and SHALL NOT sign out.

#### Scenario: Role changed on the backend

- **WHEN** a page loads with a stored session whose user role is `manager` and `GET /api/auth/me` returns role `admin`
- **THEN** the page shows the user as `admin` and the stored session's user role is `admin`

#### Scenario: Late response does not overwrite a newer session

- **WHEN** the `GET /api/auth/me` request for token `tok` is still pending, another tab replaces the shared record with token `tok-2` expiring in 10 minutes, and the pending request then succeeds with a different name
- **THEN** the shared record still holds `tok-2`, its own expiry, and its own user

##### Example: when the late response arrives

| Shared record readable at that moment | Shared record token | Written back |
| --- | --- | --- |
| yes | `tok` (same as the request) | yes |
| yes | `tok-2` | no |
| no (read throws) | `tok-2` | no |

#### Scenario: Backend unreachable

- **WHEN** a page loads with a valid stored session and `GET /api/auth/me` fails with a network error
- **THEN** the visitor stays signed in with the stored user


<!-- @trace
source: api-shared (PR #72)
updated: 2026-12-22
code:
  - src/lib/api/client.ts
  - src/auth/apiSession.ts
  - src/auth/authApi.ts
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
  - src/auth/authContext.ts
  - src/layouts/AppLayout.tsx
  - vite.config.ts
  - .env.example
tests:
  - src/lib/api/client.test.ts
  - src/auth/apiSession.test.ts
  - src/auth/authApi.test.ts
  - src/auth/apiAuth.dom.test.tsx
-->

---
### Requirement: Backend session ends on expiry or rejection

In backend mode the shell SHALL end the session when the session it has actually read is past `expiresAt`, or when the backend answers 401 to a request sent with the current token (`GET /api/auth/me` or any request made through `authorizedRequest`). Ending the session SHALL sign the page out, remove the shared record, set `sessionEnded` to `true` in `useAuth()`, and redirect to `/login` carrying the current location (path, query string, hash) as `from`, so that the same person returns to that page after signing in again. Expiry SHALL be detected by a timer set for `expiresAt`, and also whenever the session is re-checked before the timer fires: on navigation to a page that requires sign-in, on `pageshow`, on a sync from another tab, and on a retry after storage could not be read. The timer SHALL be rescheduled every time the session changes, including when the same user's session is replaced by one that expires earlier. A 401 for a token that is no longer the current token SHALL be ignored. When `authorizedRequest` is called and the session is past `expiresAt`, it SHALL reject with an `ApiError` of status 401 without sending a request and SHALL leave the decision to the same re-check as above (a timeout, unless a follow-up read for another tab's change is pending for a page-only session). When `authorizedRequest` is called and the shared record has been removed (another tab signed out and this tab has not received the event yet), it SHALL reject with an `ApiError` of status 401 without sending a request, and the page SHALL be signed out as an ordinary sign-out, not as an ended session. `sessionEnded` SHALL become `false` when the visitor signs in, signs out by choice, or the page syncs to a signed-in state from another tab. An ordinary sign-out (in this tab or another) SHALL NOT set `sessionEnded` and SHALL NOT carry `from`.

#### Scenario: Timer fires at expiry

- **WHEN** employee 21 is on `/calendar` and the session reaches `expiresAt`
- **THEN** the location becomes `/login` with `from` = `/calendar`, `sessionEnded` is `true`, and `eip.auth.session.v1` is removed

#### Scenario: Expiry found before the timer fires

- **WHEN** the session is already past `expiresAt` but the timer has not fired (for example the computer was asleep), and the visitor navigates to `/projects?tab=1`
- **THEN** the location becomes `/login` with `from` = `/projects?tab=1` and `sessionEnded` is `true`

#### Scenario: Same user's session replaced by a shorter-lived one

- **WHEN** employee 21's session expires in 1 minute and another tab replaces the shared record with a session for employee 21 that expires in 400 ms
- **THEN** the page is signed out as an ended session about 400 ms later, not after 1 minute

#### Scenario: Backend rejects the current token

- **WHEN** a request made through `authorizedRequest` with the current token receives 401
- **THEN** the page is signed out as an ended session and the request rejects with an `ApiError` of status 401

#### Scenario: Rejected session cannot be removed from the shared record

- **WHEN** a request with the current token `tok` receives 401, the browser refuses both to remove the shared record and to overwrite it, and another tab later rewrites `tok` with a changed name
- **THEN** the page stays signed out as an ended session and does not sign in again with `tok`; it follows the shared record only when the record holds a different token

A session that ended on its own and could not be removed from the shared record SHALL be recorded with the signed-out marker in the same way as a session left behind by a manual sign-out.

#### Scenario: Backend rejects an old token

- **WHEN** a request sent with token `tok` receives 401 after the shared record has been replaced with token `tok-2`
- **THEN** the visitor stays signed in and the shared record still holds `tok-2`

#### Scenario: Request made after another tab signed out

- **WHEN** another tab has removed `eip.auth.session.v1`, this tab has not received the storage event yet, and this tab calls `authorizedRequest`
- **THEN** no request is sent, the call rejects with status 401, this tab's location becomes `/login` without `from`, and `sessionEnded` is `false`

#### Scenario: Another tab signs in again after the session ended

- **WHEN** a page shows `/login` with `sessionEnded` = `true` and another tab stores a new session for employee 21
- **THEN** the page becomes signed in as employee 21 and `sessionEnded` is `false`


<!-- @trace
source: api-shared (PR #72)
updated: 2026-12-22
code:
  - src/lib/api/client.ts
  - src/auth/apiSession.ts
  - src/auth/authApi.ts
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
  - src/auth/authContext.ts
  - src/layouts/AppLayout.tsx
  - vite.config.ts
  - .env.example
tests:
  - src/lib/api/client.test.ts
  - src/auth/apiSession.test.ts
  - src/auth/authApi.test.ts
  - src/auth/apiAuth.dom.test.tsx
-->

---
### Requirement: Backend session stays consistent across tabs

In backend mode, when another tab changes `eip.auth.session.v1` (or clears localStorage), every other tab SHALL follow the shared record, except a tab that has signed out by choice and is still seeing the record it left behind (see below): a session for a different user SHALL switch the page to that user, a removed record SHALL sign the page out as an ordinary sign-out, and a session for the same user SHALL keep the page signed in with the new token and expiry. A tab SHALL NOT remove or overwrite a shared record that it has not just read and found to belong to the sign-in it is ending. On manual sign-out the tab SHALL compare the shared record with the token it last adopted (on load, on sign-in, or when following another tab) and with the user it is signing out: it SHALL remove the shared record when the token is the same, and also when the record holds a different token for the same user (another tab renewed that account's session and this tab has not been notified yet), because signing out means signing that account out of this browser. When the shared record holds a session for a different user, the tab SHALL end only its own sign-in as an ordinary sign-out and leave the shared record untouched. When the shared record cannot be read at sign-out, the tab SHALL sign out at once, leave the record untouched, and retry the read every 1 second; on the first read that succeeds it SHALL apply the same rule (remove this tab's token or the same user's renewed token, keep a different user's session). A sign-in made on this page before that read succeeds SHALL cancel the pending removal. After a manual sign-out, this tab SHALL stay signed out while the shared record still holds the session that was left in place at sign-out, even when a `storage` event for it arrives afterwards or the tab is reloaded; it SHALL follow the shared record again once the record holds a different token (a sign-in made after the sign-out). While a page-only session is in use and a follow-up read for another tab's change is still pending, the page-only session reaching its expiry SHALL NOT cancel that read and SHALL NOT be treated as a timeout yet: the page SHALL render nothing until the shared record is read, then follow a valid shared session and stay on the current page, or, when the shared record holds no valid session, sign out as a timeout. This SHALL hold whether the expiry is noticed by the timer, by a re-check, or by `authorizedRequest`. When the shared record still cannot be read after 3 retries and the page-only session is past its expiry, the page SHALL stop waiting and sign out as a timeout carrying `from`, leaving the shared record untouched. `authorizedRequest` SHALL send a request only with a session that belongs to the user this tab is signed in as: when the tab is signed out, or the session it would use belongs to a different user (another tab switched user and this tab has not been notified yet), it SHALL reject with an `ApiError` of status 401 without sending a request, and in the second case SHALL ask for the same re-check so that the tab follows the shared record without waiting for the event. A renewed session for the same user SHALL be used as usual. While the page's user and the session it holds do not match, pages that require sign-in SHALL render nothing (neither the page nor a redirect) until the shell has decided whether to switch user, sign out, or continue. Changes to `eip.auth.v1` from another tab SHALL be ignored.

#### Scenario: Signing out before being notified of another tab's sign-in

- **WHEN** this tab shows employee 21 with token `tok`, another tab has stored a session with token `tok-new`, no `storage` event has reached this tab, and the user signs out here
- **THEN** this tab is signed out as an ordinary sign-out (no `from`); the shared record is removed when `tok-new` belongs to employee 21 and kept when it belongs to another employee

##### Example: what the shared record holds at sign-out

| Shared record | Result |
| --- | --- |
| `tok` (this tab's token) | removed |
| `tok-new` for employee 22 | kept |
| `tok-new` for employee 21 | removed |
| cannot be read | kept until it can be read, then decided by the rows above |

#### Scenario: Storage event for the left-behind session arrives after sign-out

- **WHEN** this tab shows employee 21, another tab has stored `tok-new` for employee 22, the user signs out here before the `storage` event arrives, and the event then arrives
- **THEN** this tab stays signed out, also after a reload, and the shared record still holds `tok-new`; when another tab later stores `tok-newer`, this tab follows it

#### Scenario: Left-behind session is only updated after sign-out

- **WHEN** a manual sign-out on this tab left a session in the shared record, the tab is reloaded, and another tab rewrites that same session with a changed name or role (same token)
- **THEN** this tab stays signed out and the shared record keeps the rewritten session; when another tab later stores a session with a different token, this tab follows it

##### Example: which sessions count as left behind

| Sign-out on this tab | Session left in the shared record |
| --- | --- |
| the shared record already held `tok-b` for employee 22 | `tok-b` |
| the shared record held this tab's `tok`, and both removing it and overwriting it with an empty value were refused | `tok` |
| this tab used a page-only session and the shared record held `tok` for employee 21 | `tok` |
| the shared record could not be read, and held `tok-b` for employee 22 once reads recovered | `tok-b` |

The tab remembers the left-behind session together with its signed-out marker (per tab, kept across reloads) as a hash of the token; the token itself is not stored a second time. When the shared record cannot be read at the time of comparison, the tab stays signed out and compares again on the next retry.

#### Scenario: Signed-out marker cannot be read after a reload

- **WHEN** a manual sign-out on this tab left `tok-b` for employee 22 in the shared record, the tab is reloaded while its signed-out marker cannot be read, and another tab rewrites `tok-b` with a changed name
- **THEN** this tab stays signed out and shows the sign-in page for as long as the marker cannot be read (after 1 second and after 4 seconds alike), the shared record keeps `tok-b`, and once the marker can be read the tab still stays signed out; it follows the shared record only when the record holds a different token, or when the visitor signs in on this page

The tab SHALL NOT fall back to following the shared record because the marker stayed unreadable for some number of retries; it keeps retrying every 1 second.

#### Scenario: Older page restored from the back/forward cache after a newer sign-out

- **WHEN** this page shows employee 21, a newer page in the same tab signed out and left `tok-b` for employee 22 in the shared record, and this page is restored from the back/forward cache (`pageshow`)
- **THEN** this page is signed out, the newer signed-out marker and what it recorded are left unchanged, and the page stays signed out when `tok-b` is later rewritten with a changed name; it follows the shared record when the record holds a different token

On every sync the page compares the sequence number of the signed-out marker in effect with the sign-out it remembers; when they differ it uses what the marker recorded instead of its own in-memory state, and it does not write a new marker over one that already says signed out.

#### Scenario: Restored page cannot read the signed-out marker

- **WHEN** this page shows employee 21, a newer page in the same tab signed out and left `tok-b` for employee 22 in the shared record, this page is restored from the back/forward cache (`pageshow`) while the signed-out marker cannot be read, and another tab rewrites `tok-b` with a changed name
- **THEN** while the marker cannot be read this page does not become employee 22, does not rewrite the marker and does not remove or rewrite the shared record; once the marker can be read the page is signed out, the newer marker is unchanged, and the page follows the shared record only when the record holds a different token

After every `pageshow` the page SHALL treat its in-memory sign-out state as unconfirmed until it has read the signed-out marker. While unconfirmed and the marker cannot be read, it SHALL NOT follow the shared record, SHALL NOT write a marker, and SHALL NOT carry out a removal left pending by its own earlier sign-out (a newer page in the same tab may have signed the same user in again); it SHALL keep the events received meanwhile and retry every 1 second. A sign-in or sign-out made on this page confirms the state again.

#### Scenario: Restored page is still signed in while the signed-out marker cannot be read

- **WHEN** employee 21 is signed in on this page, the page is restored from the back/forward cache (`pageshow`) while the signed-out marker cannot be read
- **THEN** `checking` is `true`, the guard shows neither the protected page nor the sign-in page, and `authorizedRequest` rejects with status 0 without sending a request (also when another tab has meanwhile stored a renewed session for the same employee); once the marker can be read the page is shown again, or the page is signed out when the marker says so

While the sign-out state is unconfirmed and the page still holds the signed-in user from before the restore, the page SHALL NOT show protected pages and SHALL NOT send authorized requests. If the marker still cannot be read after 3 retries (1 second apart), the page SHALL end its own sign-in and show the sign-in page, keeping `from`, so the visitor is not left on a blank page:

- a page-only session is ended as a timeout (as in the next scenario);
- for a session in the shared record, the record SHALL NOT be removed or rewritten and no marker SHALL be written; once the marker can be read and there is no newer manual sign-out, the page follows the shared record, so the same employee is signed in again without re-entering credentials.

#### Scenario: Marker becomes readable just before an update to the left-behind session

- **WHEN** employee 21 is signed in on this page with a page-only session, a newer page in the same tab signed out and left `tok-b` for employee 22, the page is restored while the marker cannot be read, the marker becomes readable, and before the next retry another tab rewrites `tok-b` with a changed name
- **THEN** the page is signed out at once: it shows the sign-in page, `authorizedRequest` rejects with 401 without sending a request, and the newer marker is unchanged

When the page confirms that the marker in effect is a sign-out while it still holds a signed-in user from before the restore, it SHALL end that sign-in (the user, a page-only session and the request identity) before it stops withholding protected pages, without writing a marker or touching the shared record.

#### Scenario: Page-only sign-in replaced by a newer sign-in of the same employee

- **WHEN** employee 21 is signed in on this page with a page-only session `tok`, a newer page in the same tab signed the same employee in with `tok-new` stored in the shared record, and this page is restored (`pageshow`)
- **THEN** the page stays signed in as employee 21, `authorizedRequest` sends `tok-new`, and the page is not signed out when `tok` passes its `expiresAt`

Whenever a restored page follows the shared record, it SHALL discard its page-only session and use the session in the shared record from then on. It SHALL discard it before checking whether the session has expired: a page-only session that was already replaced by a newer page's sign-in or sign-out SHALL NOT be treated as a timeout.

#### Scenario: Replaced page-only session had already expired when the page is restored

- **WHEN** employee 21 is signed in on this page with a page-only session `tok`, a newer page in the same tab signed the same employee in with `tok-new`, `tok` passes its `expiresAt` while the page sits in the back/forward cache, and the page is then restored (`pageshow`)
- **THEN** the page stays signed in as employee 21 on the page it was on, `sessionEnded` is `false`, the newer signed-in marker and `tok-new` are unchanged, and `authorizedRequest` sends `tok-new`

The same holds when the newer page signed in a different employee: the page follows the shared record as that employee and is not sent to the sign-in page.

#### Scenario: Marker read after a restore but the shared record cannot be read

- **WHEN** employee 21 is signed in on this page (with a page-only session, expired or not, or with a session from the shared record that this page still holds from an earlier read), a newer page in the same tab signed employee 22 in with `tok-b`, and this page is restored (`pageshow`) while the signed-out marker can be read but the shared record cannot
- **THEN** until the shared record has been read, `checking` is `true`, the guard shows no protected page and `authorizedRequest` rejects with status 0 without sending a request (also when a `storage` event arrives meanwhile); once the record can be read the page is signed in as employee 22, the next request sends `tok-b`, and the shared record and the newer marker are unchanged

Reading the signed-out marker and verifying who is signed in are separate steps. After a `pageshow`, when the marker says signed in but the shared record cannot be read (or only a previously read copy is available), the page SHALL keep withholding protected pages and authorized requests until it has read the record and synchronised the user, the request identity and the expiry timer, or until it is signed out. If the record still cannot be read after 3 retries, the page SHALL end its own sign-in and show the sign-in page as in the next scenario, without removing or rewriting the shared record and without writing a marker.

#### Scenario: Marker stays unreadable after a restore

- **WHEN** employee 21 is signed in with `tok` in the shared record on `/calendar?view=week#today`, the page is restored (`pageshow`) and the signed-out marker cannot be read for more than 3 retries
- **THEN** the page shows the sign-in page with `sessionEnded` `true` and `from` `/calendar?view=week#today`, the shared record still holds `tok` and no marker is written; once the marker can be read the page is signed in as employee 21 again with the same `from`. If a newer page had signed employee 22 in instead, the page follows the shared record as employee 22 and `from` is no longer used

#### Scenario: Session ends while the restored page has not read the signed-out marker

- **WHEN** employee 21 is signed in on this page with a page-only session, a newer page in the same tab signed out and left `tok-b` for employee 22 in the shared record, this page is restored from the back/forward cache (`pageshow`) while the signed-out marker cannot be read, and the page-only session then passes its `expiresAt`
- **THEN** the page is signed out at once and shows the sign-in page, `authorizedRequest` rejects with 401 without sending a request, the newer signed-out marker is left unchanged character for character and the shared record keeps `tok-b`; once the marker can be read the page stays signed out when `tok-b` is rewritten with a changed name, and follows the shared record only when the record holds a different token

While the sign-out state is unconfirmed, a session that ends on its own (expiry noticed by the timer, by a re-check or by `authorizedRequest`, or a 401 from the backend) SHALL only end this page's sign-in: the page SHALL stop using the session and show the sign-in page, and SHALL NOT write a signed-out marker, SHALL NOT remove or rewrite the shared record, and SHALL NOT treat its sign-out state as confirmed. Once the marker can be read:

| Marker in effect | Result |
| --- | --- |
| a newer manual sign-out | that sign-out and what it recorded are kept; the page is signed out as an ordinary sign-out (`sessionEnded` is `false`) |
| still this page's own sign-in | the timeout is completed: the marker is written (with the session that was in the shared record at the page-only sign-in, if any), and for a shared session the record is removed if it still holds the ended token |
| a newer sign-in by another page | nothing is written; the page follows the shared record |

The `from` recorded when the page was sent to the sign-in page during this unconfirmed period SHALL be kept only when the timeout is completed, when the shared record the page then follows belongs to the same employee, or when that same employee signs in on this page. When a different employee signs in on this page before the marker could be read, the `from` SHALL NOT be used. When the marker in effect turns out to be a newer manual sign-out, or the shared record belongs to someone else, that `from` belongs to the previous user: `safeRedirectTarget` SHALL return `/` for it. For this purpose the `from` recorded during the unconfirmed period is an object `{ path, pendingTimeout }` that holds the path together with an identifier of the unconfirmed timeout, instead of a plain string. The sign-in pages hand `from` on unchanged when they move between each other (forgot password, forced password change, back to sign-in), so the identifier travels with it and `safeRedirectTarget` gives the same answer for a handed-on `from`.

A `from` that carries `pendingTimeout` SHALL be used only while this page remembers that identifier as still unconfirmed or as confirmed to be kept. That memory lives in the page only: after a reload (the router state survives, the page memory does not) `safeRedirectTarget` SHALL return `/` for such a `from`, so a `from` that was dropped cannot come back. Identifiers SHALL NOT repeat across reloads. A `from` without `pendingTimeout` (an ordinary timeout) is unaffected.

When the session ended because the backend rejected a token, the token recorded for the comparison above SHALL be the one that was rejected, which may be a session the same employee renewed in another tab rather than the one this page last adopted.

A sign-in or sign-out made on this page before the marker can be read SHALL cancel the unfinished timeout.

#### Scenario: Page-only sign-in ends and the previous shared session is only updated

- **WHEN** the shared record holds `tok` for employee 21, employee 22 signs in on this page with a session that cannot be written to the shared record, that page-only sign-in then ends, and another tab rewrites `tok` with a changed name
- **THEN** this tab does not become employee 21; it follows the shared record only when the record holds a different token

##### Example: how the page-only sign-in ends

| How it ends | Result after `tok` is rewritten with a changed name |
| --- | --- |
| the tab is reloaded | stays signed out |
| the page-only session expires | stays signed out as a timeout (`sessionEnded` is `true`), also after a reload |
| the visitor signs out | stays signed out, also after a reload |
| it expires, and another tab had stored `tok-2` just before (event not received yet) | follows `tok-2` when the event arrives |

When the shared record could not be read at the moment of the page-only sign-in, the tab does not yet know which session was there. It SHALL keep that as "still to be checked", distinct from "there was none". If the page-only sign-in expires while this is still to be checked, the tab SHALL carry the check over to that sign-out exactly as for a manual sign-out: it records the session found in the shared record on the first read that succeeds and stays signed out as a timeout (`sessionEnded` is `true`, `from` kept) while the record still holds that session, leaving the shared record untouched.

#### Scenario: Page-only sign-in made while the shared record could be neither read nor written

- **WHEN** the shared record holds `tok` for employee 21, employee 22 signs in on this page while the record can be neither read nor written, the page-only session expires, and another tab rewrites `tok` with a changed name
- **THEN** this tab stays signed out as a timeout (`sessionEnded` is `true`, `from` is the page it was on) and the shared record keeps `tok`, whether reads recovered before or after the expiry; it follows the shared record when the record holds a different token

#### Scenario: Signing out while the shared record cannot be read

- **WHEN** this tab shows employee 21 with token `tok`, reading the shared record throws, the user signs out, and reads recover
- **THEN** this tab is signed out at once as an ordinary sign-out, and within one retry the shared record no longer holds `tok`, so a newly opened tab is not signed in

##### Example: what happens after reads recover

| Event after reads recover | Result |
| --- | --- |
| none | `tok` is removed on the next retry |
| another tab rewrites `tok` with a changed name | `tok` is removed; this tab stays signed out |
| the record holds `tok-b` for employee 22 | kept; this tab stays signed out |
| the user signed in again on this page with `tok-again` | `tok-again` is kept; this tab is signed in |

#### Scenario: Reload before a pending sign-out is settled

- **WHEN** this tab shows employee 21 with token `tok`, reading the shared record throws, the user signs out, the tab is reloaded while reads still throw, and reads then recover
- **THEN** the reloaded tab is signed out, and within one retry the shared record no longer holds `tok`

##### Example: what the reloaded tab does after reads recover

| Shared record after reads recover | Result |
| --- | --- |
| `tok` | removed |
| `tok-new` for employee 21 | removed |
| `tok-b` for employee 22 | kept; this tab stays signed out, also when `tok-b` is later rewritten with a changed name |
| the user signed in again on this page with `tok-again` before the retry | `tok-again` is kept; this tab is signed in, also after another reload |

The pending sign-out is stored with the tab's signed-out marker as the employee id only (in `sessionStorage`, or in `window.name` when `sessionStorage` refuses the write), and is discarded when a newer sign-in or sign-out marker replaces it.

#### Scenario: Page-only session expires while a follow-up read is pending

- **WHEN** this tab uses a page-only session for employee 22 that expires in 400 ms, another tab stores a valid session `tok-b2` while this tab cannot read storage, the expiry passes, and reads then recover
- **THEN** after the pending follow-up read this tab uses `tok-b2`, stays on the same URL, and is not marked as timed out

#### Scenario: Follow-up read keeps failing after a page-only session expired

- **WHEN** this tab uses a page-only session for employee 22 that has expired, a follow-up read for another tab's change is pending, and reading the shared record keeps throwing
- **THEN** nothing is rendered for the first 3 retries, then the location becomes `/login` with `from` set to the current location, `sessionEnded` is `true`, and the shared record is unchanged

#### Scenario: Request while the session belongs to someone else

- **WHEN** `authorizedRequest` is called on this tab
- **THEN** a request is sent only when the session belongs to the user this tab is signed in as

##### Example: which token is sent

| This tab | Session the request would use | Result |
| --- | --- | --- |
| employee 21 | `tok` for employee 21 | sent with `tok` |
| employee 21 | `tok-2` for employee 21 (renewed by another tab, event not received yet) | sent with `tok-2` |
| employee 21 | `tok-b` for employee 22 (another tab switched user, event not received yet) | not sent, 401; within one retry this tab shows employee 22 |
| signed out | `tok-b` for employee 22 left in the shared record at sign-out | not sent, 401, also after a reload |
| signed out after a page-only sign-in | `tok` for employee 21 still in the shared record | not sent, 401 |
| signed out | the shared record cannot be read | not sent, 401 (not status 0) |
| not decided yet (the record could not be read at load and retries are still running) | the shared record cannot be read | not sent, status 0 |
| not decided yet (same as above) | reads have recovered and the record holds `tok` for employee 21, but the shell has not confirmed the user yet | not sent, status 0; sent with `tok` once the shell shows employee 21 |

#### Scenario: Another tab switches to a different user

- **WHEN** this tab shows employee 21 and another tab stores a session for employee 22 with token `tok-b`
- **THEN** this tab shows employee 22, and the shared record still holds `tok-b`

#### Scenario: Another tab signs out

- **WHEN** this tab shows employee 21 on `/calendar` and another tab removes `eip.auth.session.v1`
- **THEN** this tab's location becomes `/login` without `from`, and `sessionEnded` is `false`

#### Scenario: Another tab renews the same user's session

- **WHEN** this tab holds employee 21's session `tok` expiring in 150 ms and another tab stores a session `tok-2` for employee 21 expiring in 10 minutes
- **THEN** this tab is still signed in after 300 ms and uses `tok-2`


<!-- @trace
source: api-shared (PR #72)
updated: 2026-12-22
code:
  - src/lib/api/client.ts
  - src/auth/apiSession.ts
  - src/auth/authApi.ts
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
  - src/auth/authContext.ts
  - src/layouts/AppLayout.tsx
  - vite.config.ts
  - .env.example
tests:
  - src/lib/api/client.test.ts
  - src/auth/apiSession.test.ts
  - src/auth/authApi.test.ts
  - src/auth/apiAuth.dom.test.tsx
-->

---
### Requirement: Backend session tolerates storage failures

In backend mode the shell SHALL distinguish three results of reading the shared record: a session, no session, and unreadable (the browser threw). Unreadable SHALL NOT be treated as signed out or as expired.

**Reads fail.** When the shared record cannot be read, the shell SHALL keep using the session this page last read while that session is still before its `expiresAt`, SHALL NOT remove or rewrite the shared record, and SHALL retry the read every 1 second until it succeeds. When the last-read session is past its `expiresAt` while reads still fail, the shell SHALL NOT end the session; pages that require sign-in SHALL render nothing, `authorizedRequest` SHALL reject with an `ApiError` of status 0 without sending a request, and the decision SHALL be made from the shared record once it can be read: continue with a newer valid session, or end the session if the record is in fact expired. A 401 received for a token while the shared record cannot be read SHALL be remembered and checked once the record can be read: the session SHALL end only if the record still holds that same token. A change another tab makes to the shared record while this page cannot read it SHALL NOT be lost: the page SHALL keep its current state while reads fail, and SHALL apply the change (switch user, ordinary sign-out, or new token) on the first retry that reads the record, without needing another event from the other tab. This SHALL also hold when `window.localStorage` itself cannot be obtained while the event arrives: the event SHALL NOT be discarded, and the page SHALL read the record on a retry.

**Reads fail on load.** When the app loads in a tab that has not signed out and the first read of the shared record throws, the shell SHALL NOT yet treat the visitor as signed out: `useAuth().checking` SHALL be `true`, and pages that require sign-in SHALL render nothing and SHALL stay on the requested location (no redirect to `/login`). The shell SHALL retry the read every 1 second without waiting for any browser event. As soon as a read succeeds, `checking` SHALL become `false` and the page SHALL either show the requested page (valid session) or redirect to `/login` carrying `from` (no session). After 3 failed retries `checking` SHALL become `false` so that the visitor is redirected to `/login` carrying `from` and can sign in; the retries SHALL continue in the background. `checking` SHALL also become `false` when the visitor signs in or out on this page. In demo mode `checking` SHALL always be `false`.

**Writes fail.** When a new session cannot be written to the shared record, the shell SHALL keep it in the current page only: the page SHALL be signed in as that session's user, the shared record SHALL be left exactly as it was, other tabs SHALL NOT change, and a reload SHALL NOT restore a sign-in from whatever older session the shared record holds. When a page-only session expires or is rejected, or its user signs out, the shell SHALL sign out that page only and SHALL leave the shared record untouched; signing out by choice SHALL remain an ordinary sign-out (`sessionEnded` = `false`, no `from`). When the shell later follows a change another tab made to the shared record, it SHALL discard the page-only session and use the shared record; this SHALL also hold when the page-only session has just passed its `expiresAt` and its timer has not fired yet, in which case the page SHALL follow the valid shared session and SHALL NOT be sent to `/login`.

**Removal fails.** When signing out cannot remove the shared record, the shell SHALL try to overwrite it with an empty value; when that also fails, this tab SHALL stay signed out and `otherTabsMayStillBeSignedIn` SHALL be `true`.

#### Scenario: Reads fail after sign-in

- **WHEN** employee 21 is signed in, reading `eip.auth.session.v1` starts to throw, the visitor navigates to another page, and reading works again 2 seconds later
- **THEN** the visitor stays signed in throughout and the shared record is unchanged

#### Scenario: Reads fail on load

- **WHEN** the app loads on `/calendar?view=week#today` while reading `eip.auth.session.v1` throws, and the read succeeds 1 second later
- **THEN** no sign-out is recorded, `checking` is `true` and nothing is rendered until the retry, the location never becomes `/login` while waiting, and the outcome follows the shared record

##### Example: outcome of the first successful read

| Shared record | Outcome |
| --- | --- |
| valid session for employee 21 | the requested page is shown as employee 21; the location is still `/calendar?view=week#today` |
| (missing) | `/login` with `from` = `/calendar?view=week#today` |

#### Scenario: Reads keep failing on load

- **WHEN** the app loads on `/calendar?view=week#today` and reading `eip.auth.session.v1` keeps throwing
- **THEN** nothing is rendered for the first 3 retries, then the location becomes `/login` with `from` = `/calendar?view=week#today`, and signing in on that page works

#### Scenario: Another tab changes the shared record while reads fail

- **WHEN** this page shows employee 21, reading `eip.auth.session.v1` starts to throw, another tab changes the shared record, and reads work again before the next retry
- **THEN** this page keeps showing employee 21 while reads fail, and follows the shared record after one retry with no further event

##### Example: change made by the other tab

| Change | After the retry |
| --- | --- |
| stores a session for employee 22 (`tok-b`) | this page shows employee 22; the shared record holds `tok-b` |
| removes the record | `/login` without `from`; `sessionEnded` = `false` |

#### Scenario: Last-read session expires while another tab has renewed it

- **WHEN** this page last read session `tok`, reads start to throw, another tab stores `tok-2` for the same user expiring in 10 minutes, and `tok` then passes its `expiresAt`
- **THEN** the shared record still holds `tok-2`, and once reads work again this page continues signed in with `tok-2`

##### Example: what triggers the re-check

| Trigger while reads throw | Shared record afterwards | After reads work again |
| --- | --- | --- |
| navigation to `/files` | `tok-2` | signed in on `/files` with `tok-2` |
| expiry timer of `tok` | `tok-2` | signed in with `tok-2` |

#### Scenario: Retry confirms the session really expired

- **WHEN** reads throw, the last-read session passes its `expiresAt` before its timer fires, the visitor navigates to `/projects?tab=1#top`, and reads then work again with the same expired record
- **THEN** the location becomes `/login` with `from` = `/projects?tab=1#top` and `sessionEnded` is `true`

#### Scenario: 401 received while reads fail

- **WHEN** reads throw and a request sent with the last-read token `tok` receives 401
- **THEN** the visitor is not signed out while reads still throw, and once reads work again the outcome follows the shared record

##### Example: shared record when reads work again

| Shared record token | Outcome |
| --- | --- |
| `tok` (the rejected token) | session ends: `/login` with `from`, `sessionEnded` = `true`, shared record removed |
| `tok-2` (renewed by another tab) | stays signed in, shared record unchanged |

#### Scenario: New session cannot be written when switching user

- **WHEN** the shared record holds employee 21's session `tok`, writing `eip.auth.session.v1` throws, and a sign-in page stores a session for employee 22 and calls `signIn(22)`
- **THEN** this page shows employee 22, the shared record still holds `tok` for employee 21, another tab still shows employee 21, and reloading this page shows `/login`

#### Scenario: Same user signs in again but the new session cannot be written

- **WHEN** the shared record holds employee 21's old session `tok`, writing throws, and employee 21 signs in again with new token `tok-new`
- **THEN** this page is signed in with `tok-new`, and reloading shows `/login` instead of restoring `tok`

#### Scenario: Another tab signs in just as a page-only session expires

- **WHEN** employee 22 is signed in with a page-only session that has passed its `expiresAt` but whose timer has not fired, and another tab stores a valid session `tok-b2` for employee 22
- **THEN** this page stays on the current page signed in as employee 22 with `tok-b2`, is never sent to `/login`, and `sessionEnded` is `false`

#### Scenario: Page-only user signs out

- **WHEN** employee 22 is signed in with a page-only session while the shared record holds employee 21's session `tok`, and employee 22 signs out
- **THEN** this page's location becomes `/login` without `from`, `sessionEnded` is `false`, the shared record still holds `tok` for employee 21, and reloading this page still shows `/login`

#### Scenario: Page-only session expires

- **WHEN** employee 22 is signed in with a page-only session while the shared record holds employee 21's session, and the page-only session passes its `expiresAt`
- **THEN** this page's location becomes `/login` with `from`, `sessionEnded` is `true`, and the shared record still holds employee 21's session


<!-- @trace
source: api-shared (PR #72)
updated: 2026-12-22
code:
  - src/lib/api/client.ts
  - src/auth/apiSession.ts
  - src/auth/authApi.ts
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
  - src/auth/authContext.ts
  - src/layouts/AppLayout.tsx
  - vite.config.ts
  - .env.example
tests:
  - src/lib/api/client.test.ts
  - src/auth/apiSession.test.ts
  - src/auth/authApi.test.ts
  - src/auth/apiAuth.dom.test.tsx
-->

---
### Requirement: Backend mode hides the development role switcher

In backend mode the shared layout SHALL NOT render the development role switcher, because the signed-in user comes from the backend and cannot be replaced by choosing a mock user. In demo mode the switcher SHALL keep being rendered in development builds and SHALL keep working as described in "Current user is available only on pages that require sign-in".

#### Scenario: Switcher is absent in backend mode

- **WHEN** employee 21 is signed in in backend mode and opens any page under the shared layout
- **THEN** the development role switcher is not rendered

#### Scenario: Switcher is present in demo mode

- **WHEN** mock user 2 is signed in in demo mode in a development build and opens any page under the shared layout
- **THEN** the development role switcher is rendered


<!-- @trace
source: api-shared (PR #72)
updated: 2026-12-22
code:
  - src/lib/api/client.ts
  - src/auth/apiSession.ts
  - src/auth/authApi.ts
  - src/auth/AuthProvider.tsx
  - src/auth/RequireAuth.tsx
  - src/auth/authContext.ts
  - src/layouts/AppLayout.tsx
  - vite.config.ts
  - .env.example
tests:
  - src/lib/api/client.test.ts
  - src/auth/apiSession.test.ts
  - src/auth/authApi.test.ts
  - src/auth/apiAuth.dom.test.tsx
-->
