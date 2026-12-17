# auth-session Specification

## Purpose

The shared app shell keeps who is signed in, sends signed-out visitors to the sign-in page, and makes the current user and the feature modules' shared state available only on pages that require sign-in. Until a feature module registers the sign-in page, the shell provides a fallback sign-in page so development can continue.

## Requirements

### Requirement: Signed-in user is persisted in local storage

The shell SHALL store the signed-in user's id as a decimal string in localStorage under the key `eip.auth.v1`. On load, the shell SHALL treat the visitor as signed in only when the stored value is the id of a user in `mockUsers`; a missing, non-numeric, or unknown value SHALL mean signed out. The shell SHALL NOT read the old key `eip.devUserId`. When the browser blocks localStorage, signing in and out SHALL still take effect for the current page and SHALL NOT throw.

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

The shell SHALL export a `useAuth()` hook that returns the signed-in user id (`null` when signed out), `signIn(userId)`, and `signOut()`. `signIn` with an id of a user in `mockUsers` SHALL sign that user in and store the id; `signIn` with any other id SHALL change nothing. `signOut` SHALL sign out and remove the stored value. `useAuth()` SHALL be usable on every page, including pages that do not require sign-in.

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