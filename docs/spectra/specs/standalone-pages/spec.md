# standalone-pages Specification

## Purpose

The shared app shell keeps a list of standalone pages: pages that are not items of the sidebar menu (for example 帳號資訊 at `/account`, opened from the gear button in the sidebar profile area) but that a feature module can still register through `featureModule.routes`. The list decides each page's title and which roles can open it, the same way `navItems` does for sidebar pages.

## Requirements

### Requirement: Shared standalone page list

The shared config SHALL export a `standalonePages` list next to `navItems`. Each entry SHALL have a path, a page label, and the roles that can open the page. The list SHALL contain `/account` with label 帳號資訊 and all roles (admin, manager, employee). Standalone pages SHALL NOT appear as sidebar menu items, and a path SHALL NOT be in both `navItems` and `standalonePages`.

#### Scenario: Account page is a standalone page

- **WHEN** the shared config is loaded
- **THEN** `standalonePages` contains `{ path: '/account', label: '帳號資訊', roles: ['admin', 'manager', 'employee'] }`, and the sidebar menu shows no 帳號資訊 item


<!-- @trace
source: account-route
updated: 2026-12-11
code:
  - docs/conventions/module-guide.md
  - src/router.tsx
  - src/types.ts
  - src/app/featureModules.ts
  - src/lib/pageTitle.ts
  - src/config/navItems.ts
  - AGENTS.md
  - src/lib/navigation.ts
  - src/app/appRoutes.tsx
tests:
  - src/app/appRoutes.test.tsx
  - src/app/featureModules.test.ts
  - src/lib/pageTitle.test.ts
-->

---
### Requirement: Modules register standalone page routes

A feature module SHALL be able to register a route whose key is a path in `navItems` or in `standalonePages`. Registering any other path SHALL keep the module's other routes, SHALL drop that route, and SHALL print a development-mode console warning naming the module and the path. Registering a standalone page path SHALL NOT print a warning.

#### Scenario: Registered paths are filtered by the two lists

- **WHEN** a module registers routes for several paths
- **THEN** only the paths found in `navItems` or `standalonePages` are kept

##### Example: route keys kept or dropped

| Registered key | Kept | Development console warning |
| --- | --- | --- |
| `/files` (in navItems) | yes | none |
| `/account` (in standalonePages) | yes | none |
| `/unknown` (in neither list) | no | `[featureModules] <module> 註冊了不存在於 navItems 的路徑 /unknown，已略過` |


<!-- @trace
source: account-route
updated: 2026-12-11
code:
  - docs/conventions/module-guide.md
  - src/router.tsx
  - src/types.ts
  - src/app/featureModules.ts
  - src/lib/pageTitle.ts
  - src/config/navItems.ts
  - AGENTS.md
  - src/lib/navigation.ts
  - src/app/appRoutes.tsx
tests:
  - src/app/appRoutes.test.tsx
  - src/app/featureModules.test.ts
  - src/lib/pageTitle.test.ts
-->

---
### Requirement: Standalone page routes are generated and guarded

The router SHALL generate one route under the app layout for every entry in `standalonePages`, in addition to the routes generated from `navItems`. Each standalone route SHALL be wrapped in the role guard with that entry's roles; a user whose role is not listed SHALL see the 沒有權限 page. When a module registers the path, the route SHALL use the module's element and children, so sub-paths of the page are handled by the module. When no module registers the path, the route SHALL show the 建置中 placeholder page titled with the entry's label. The router SHALL NOT contain a hard-coded route for `/account`.

#### Scenario: Registered account page and its sub-path

- **WHEN** a module registers `/account` with an element and a child route `security`, and an employee opens `/account/security`
- **THEN** the module's element and its `security` child are rendered, and no 建置中 placeholder is shown

#### Scenario: Unregistered account page

- **WHEN** no module registers `/account` and a user opens `/account`
- **THEN** the 建置中 placeholder page titled 帳號資訊 is shown

#### Scenario: Role not allowed

- **WHEN** a standalone page lists only the admin role and an employee opens its path
- **THEN** the 沒有權限 page is shown instead of the page content


<!-- @trace
source: account-route
updated: 2026-12-11
code:
  - docs/conventions/module-guide.md
  - src/router.tsx
  - src/types.ts
  - src/app/featureModules.ts
  - src/lib/pageTitle.ts
  - src/config/navItems.ts
  - AGENTS.md
  - src/lib/navigation.ts
  - src/app/appRoutes.tsx
tests:
  - src/app/appRoutes.test.tsx
  - src/app/featureModules.test.ts
  - src/lib/pageTitle.test.ts
-->

---
### Requirement: Standalone page title and tab accent

The top bar page title SHALL be the standalone page's label when the current path exactly equals that page's path, ignoring trailing slashes. The tab accent color of a standalone page SHALL stay teal, since it belongs to no sidebar group.

#### Scenario: Page title for standalone page paths

- **WHEN** the page title is computed for a path
- **THEN** it matches the table below

##### Example: page titles

| Path | Page title |
| --- | --- |
| `/account` | 帳號資訊 |
| `/account/` | 帳號資訊 |
| `/files` | 檔案管理 |
| `/account/security` | 找不到頁面 |
| `/unknown` | 找不到頁面 |

#### Scenario: Tab accent of the account page

- **WHEN** the tab accent is computed for `/account` with the full `navItems`
- **THEN** the accent is teal

<!-- @trace
source: account-route
updated: 2026-12-11
code:
  - docs/conventions/module-guide.md
  - src/router.tsx
  - src/types.ts
  - src/app/featureModules.ts
  - src/lib/pageTitle.ts
  - src/config/navItems.ts
  - AGENTS.md
  - src/lib/navigation.ts
  - src/app/appRoutes.tsx
tests:
  - src/app/appRoutes.test.tsx
  - src/app/featureModules.test.ts
  - src/lib/pageTitle.test.ts
-->