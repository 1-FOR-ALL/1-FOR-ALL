## Purpose

Extends the shared layout from `feature/sidebar` so that a feature with sub-pages shows a parent tab and a closable child tab in the top bar, keeps its sidebar item highlighted on sub-paths with the design system's active color, and can drive its sidebar pending dot from live data.

## ADDED Requirements

### Requirement: Parent and child tabs in the top bar

When the current path is a sub-path of a nav item (for example `/approvals/new` under `/approvals`), the top bar SHALL show the nav item label as an inactive parent tab and the sub-page title as the active child tab with a close (×) button. Clicking the parent tab SHALL navigate to the nav item path. Clicking × SHALL navigate to the nav item path. On a path that equals a nav item path, the top bar SHALL show a single active tab as before.

#### Scenario: Sub-page tabs

- **WHEN** the user opens `/approvals/new`
- **THEN** the top bar shows 文件簽核 (inactive) and 建立申請 × (active)

##### Example: tab titles

| Path | Tabs |
| --- | --- |
| `/approvals` | 文件簽核 |
| `/approvals/new` | 文件簽核, 建立申請 × |
| `/approvals/pending` | 文件簽核, 待簽核 × |
| `/approvals/review/r1` | 文件簽核, 待簽核 × |
| `/approvals/mine` | 文件簽核, 我的申請 × |
| `/approvals/requests/r1` | 文件簽核, 我的申請 × |
| `/approvals/requests/r1/edit` | 文件簽核, 我的申請 × |
| `/calendar` | 行事曆 |
| `/nope` | 找不到頁面 |

#### Scenario: Close child tab

- **WHEN** the user clicks × on 建立申請
- **THEN** the app navigates to `/approvals`

### Requirement: Tab accent color by nav group

The active tab's top border SHALL use yellow-400 for nav items in group 個人作業 and teal-400 for 工作台 and 公司共用. Pages outside the nav (帳號資訊, 找不到頁面) SHALL use teal-400.

#### Scenario: Approval tab color

- **WHEN** the user is on any `/approvals` path
- **THEN** the active tab top border is yellow-400

### Requirement: Sidebar highlight on sub-paths

A sidebar item SHALL be shown as active when the current path equals its path or starts with its path followed by `/`, except that the 首頁 item (`/`) SHALL be active only on `/`. When several items match, only the item with the longest matching path SHALL be active.

#### Scenario: Nested managed path

- **WHEN** the current path is `/announcements/manage`
- **THEN** 公告管理 is active and 公告區 is not

#### Scenario: Approval sub-path

- **WHEN** the current path is `/approvals/review/r1`
- **THEN** 文件簽核 is active

### Requirement: Sidebar active background follows item dot color

The active sidebar item SHALL use a background color equal to its dot color: `teal-200`, `teal-300`, `yellow-200` or `yellow-300`, matching the design system component 側欄項目. Inactive items SHALL keep the existing hover style.

#### Scenario: Active background per item

- **WHEN** a sidebar item becomes active
- **THEN** its background uses the color of its own dot

##### Example: active backgrounds

| Active item | Dot | Active background |
| --- | --- | --- |
| 文件簽核 | yellow-200 | yellow-200 |
| 專案管理 | yellow-300 | yellow-300 |
| 公告區 | teal-200 | teal-200 |
| 公告管理 | teal-300 | teal-300 |

### Requirement: Live pending dot for approvals

The sidebar red dot for 文件簽核 SHALL be shown when the current user has at least one request awaiting their approval, and SHALL update immediately after an approval action or an identity switch. Other nav items SHALL keep using `mockPendingCounts`.

#### Scenario: Dot clears after last approval

- **WHEN** the current user approves their only pending request
- **THEN** the red dot next to 文件簽核 disappears without reload
