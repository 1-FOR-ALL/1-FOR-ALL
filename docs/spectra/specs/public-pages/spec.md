# public-pages Specification

## Purpose

The shared app shell keeps a list of public pages: pages that a signed-out visitor can open, such as the sign-in and password reset pages. A feature module registers these pages through `featureModule.publicRoutes`, and the shell renders them outside the shared layout.

## Requirements

### Requirement: Shared public page list

The shared config SHALL export a `publicPages` list next to `navItems` and `standalonePages`. Each entry SHALL have a path and a page label. The list SHALL contain exactly `/login` (登入), `/forgot-password` (忘記密碼), and `/reset-password` (重設密碼). A path SHALL NOT be in `publicPages` and also in `navItems` or `standalonePages`. Public pages SHALL NOT appear as sidebar menu items.

#### Scenario: Public page list content

- **WHEN** the shared config is loaded
- **THEN** `publicPages` lists `/login`, `/forgot-password`, and `/reset-password`, none of these paths is in `navItems` or `standalonePages`, and the sidebar shows none of them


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
### Requirement: Modules register public page routes

A feature module SHALL be able to register routes in `featureModule.publicRoutes`, using the same shape as `routes` (key is a path, value is an element with optional child routes). A key that is in `publicPages` SHALL be kept. Any other key SHALL be dropped while the module's other public routes are kept, and the shell SHALL print a development-mode console warning naming the module and the path. A `publicPages` path registered in `routes` instead of `publicRoutes` SHALL be dropped with the existing `routes` warning.

#### Scenario: Public route keys are filtered by the list

- **WHEN** a module registers several keys in `publicRoutes`
- **THEN** only the keys found in `publicPages` are kept

##### Example: public route keys kept or dropped

| Registered in | Key | Kept | Development console warning |
| --- | --- | --- | --- |
| `publicRoutes` | `/login` | yes | none |
| `publicRoutes` | `/files` | no | `[featureModules] <module> 註冊了不存在於 publicPages 的路徑 /files，已略過` |
| `routes` | `/login` | no | `[featureModules] <module> 註冊了不存在於 navItems 的路徑 /login，已略過` |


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
### Requirement: Public pages render outside the shared layout

Every `publicPages` path and its registered child routes SHALL be reachable whether the visitor is signed in or signed out, without a redirect. Public pages SHALL render without the shared layout (no sidebar, no top bar, no banner, no development role switcher). A public page with a registered module route SHALL render the module's element and child routes. A public page other than `/login` with no registered module route SHALL render the page label, the text 建置中，敬請期待。, and a link to `/login`.

#### Scenario: Registered public page child route

- **WHEN** a module registers `/login` with a child route `change-password` and a signed-out visitor opens `/login/change-password`
- **THEN** the child route's element renders, with no sidebar and no top bar

#### Scenario: Unregistered public page

- **WHEN** no module registers `/forgot-password` and a signed-out visitor opens it
- **THEN** the page shows 忘記密碼, 建置中，敬請期待。, and a link to `/login`, with no sidebar and no top bar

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