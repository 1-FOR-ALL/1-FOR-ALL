# app-shell-subpage-tabs Specification

## Purpose

Extends the shared layout from `feature/sidebar` so that a feature with sub-pages keeps its opened sub-pages as closable tabs in the top bar, one tab list per module, keeps its sidebar item highlighted on sub-paths with the design system's active color, and can drive its sidebar pending dot from live data.

## Requirements

### Requirement: Open sub-page tabs per module

The top bar SHALL keep a list of open tabs for each nav item (module). The first tab SHALL be the module tab, labelled with the nav item label, linking to the nav item path, and it SHALL NOT be closable. Visiting a sub-path of the module SHALL open a tab for it, or activate the tab that is already open for it, and opened tabs SHALL stay in the top bar when the user navigates to another tab of the same module. Exactly one tab SHALL be active: the tab of the current path. Clicking an inactive tab SHALL navigate to its path. Every tab except the module tab SHALL show a close (×) button.

A tab SHALL be identified by its path, with these rules:

- `/approvals/requests/:id/edit` SHALL share the tab of `/approvals/requests/:id`; that tab SHALL navigate to the path last visited in it.
- `/approvals/review/:id` and `/approvals/requests/:id` SHALL each get one tab per request id, titled with the request number, or 草稿 when the request has no number, or 找不到此申請 when the id does not exist.
- Other sub-pages SHALL be titled as in the example table.

New tabs SHALL be appended at the right end. When a navigation replaces the current history entry (for example saving a new request as a draft moves from `/approvals/new` to its edit path), the active tab SHALL be replaced in place by the tab of the new path instead of adding a tab.

#### Scenario: Opened sub-page tabs stay

- **WHEN** the user opens 待簽核 from the approval home page, clicks the 文件簽核 tab, and then opens 我的申請
- **THEN** the top bar shows 文件簽核, 待簽核 ×, 我的申請 ×, with 我的申請 active

##### Example: tab titles

| Path | Active tab title |
| --- | --- |
| `/approvals` | 文件簽核 |
| `/approvals/new` | 建立申請 |
| `/approvals/pending` | 待簽核 |
| `/approvals/mine` | 我的申請 |
| `/approvals/review/demo-10` | SF-20261124-001 |
| `/approvals/requests/demo-03` | SF-20261120-003 |
| `/approvals/requests/demo-07/edit` | 草稿 |
| `/approvals/requests/does-not-exist` | 找不到此申請 |
| `/calendar` | 行事曆 |
| `/nope` | 找不到頁面 |

#### Scenario: Reopening an open page does not duplicate its tab

- **WHEN** tabs 文件簽核, 待簽核 × are open and the user clicks the 待簽核 card on the home page again
- **THEN** the existing 待簽核 tab becomes active and no second 待簽核 tab is added

#### Scenario: Each request gets its own tab

- **WHEN** the user opens request SF-20261120-003 from 我的申請, returns to the 我的申請 tab, and opens another request
- **THEN** both requests have their own tab, titled with their request numbers

#### Scenario: Detail and edit share a tab

- **WHEN** the user clicks 修改後重送 on the detail page of a returned request
- **THEN** the same tab stays active and no new tab is added

#### Scenario: Close the active tab

- **WHEN** tabs 文件簽核, 待簽核 ×, 我的申請 × are open, 我的申請 is active, and the user clicks × on 我的申請
- **THEN** the 我的申請 tab is removed and the app navigates to the tab on its left, 待簽核

#### Scenario: Close an inactive tab

- **WHEN** 我的申請 is active and the user clicks × on 待簽核
- **THEN** the 待簽核 tab is removed and the current page does not change

#### Scenario: Saving a new draft replaces the 建立申請 tab

- **WHEN** the user saves a new request as a draft on `/approvals/new`
- **THEN** the 建立申請 tab is replaced by a 草稿 tab at the same position

#### Scenario: Only the current module's tabs are shown

- **WHEN** tabs 文件簽核, 待簽核 ×, 我的申請 × are open and the user clicks 行事曆 in the sidebar
- **THEN** the top bar shows only 行事曆, and returning to 文件簽核 shows 文件簽核, 待簽核 ×, 我的申請 × again with 文件簽核 active


<!-- @trace
source: document-approval
updated: 2026-12-04
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/lib/pageTitle.ts
  - src/components/TopBar.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/components/sidebar/dotClasses.ts
  - src/components/sidebar/SidebarNav.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/mocks/pendingCounts.ts
  - src/layouts/AppLayout.tsx
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/router.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/lib/usePendingCounts.ts
  - src/features/approvals/domain/workflow.ts
  - src/appRoutes.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/lib/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/lib/navigation.ts
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - index.html
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/lib/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/index.css
  - src/lib/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/lib/pageTitle.test.ts
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/lib/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/lib/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/lib/navigation.test.ts
-->

---
### Requirement: Tab content is kept while switching tabs

Every open tab of the current module SHALL keep its page mounted while another tab of the same module is active, so that switching back shows the page exactly as it was left: text typed in search boxes and form fields (including unsaved 建立申請 and 修改申請 input and the 簽核意見 textarea), selected filters, selected 申請內容／簽核歷程 tab, and the current pagination page. Lists use pagination controls rather than scrolling, so restoring a scroll position is not part of this requirement. A page that is not the active tab SHALL NOT trigger navigation by itself. Closing a tab SHALL discard its content, so reopening the same page SHALL start fresh. Switching to another module and back SHALL keep the content of the first module's tabs. Reloading the browser page SHALL restore the open tabs (see Open tabs survive reload) but each page SHALL start fresh.

#### Scenario: Search and page are kept

- **WHEN** the user types 筆記型電腦 in the 待簽核 search box, switches to the 我的申請 tab, and clicks the 待簽核 tab again
- **THEN** the 待簽核 search box still contains 筆記型電腦 and its filtered rows are shown

#### Scenario: Unsaved form input is kept

- **WHEN** the user types a subject on 建立申請 without saving, switches to the 待簽核 tab, and switches back
- **THEN** the subject, the selected form type, the stage list and the attachments are unchanged

#### Scenario: Pagination page is kept

- **WHEN** the user goes to page 2 of 我的申請 with the pagination controls, switches to the 待簽核 tab, and switches back
- **THEN** 我的申請 still shows page 2 with page 2 selected in the pagination controls

#### Scenario: Closing a tab discards its content

- **WHEN** the user closes the 建立申請 tab with unsaved input and opens 建立申請 again
- **THEN** the form is empty


<!-- @trace
source: document-approval
updated: 2026-12-04
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/lib/pageTitle.ts
  - src/components/TopBar.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/components/sidebar/dotClasses.ts
  - src/components/sidebar/SidebarNav.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/mocks/pendingCounts.ts
  - src/layouts/AppLayout.tsx
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/router.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/lib/usePendingCounts.ts
  - src/features/approvals/domain/workflow.ts
  - src/appRoutes.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/lib/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/lib/navigation.ts
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - index.html
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/lib/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/index.css
  - src/lib/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/lib/pageTitle.test.ts
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/lib/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/lib/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/lib/navigation.test.ts
-->

---
### Requirement: Open tabs survive reload

The open tabs of every module SHALL be stored in sessionStorage under the key `eip.openTabs.v1` as an object mapping each nav item path to its list of open tab paths. On load the stored tabs SHALL be restored, and the tab of the current path SHALL be opened if missing. When the stored value cannot be parsed, the top bar SHALL start with no stored tabs and overwrite the key. Closing the browser tab clears sessionStorage, so a new browser tab SHALL start with only the module tab and the tab of the current path.

#### Scenario: Reload keeps open tabs

- **WHEN** tabs 文件簽核, 待簽核 ×, 我的申請 × are open and the user reloads the page on `/approvals/mine`
- **THEN** the same three tabs are shown, with 我的申請 active

#### Scenario: Corrupt stored tabs

- **WHEN** sessionStorage key `eip.openTabs.v1` holds `{not json` and the user opens `/approvals/pending`
- **THEN** the top bar shows 文件簽核, 待簽核 × and the key is overwritten with valid data


<!-- @trace
source: document-approval
updated: 2026-12-04
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/lib/pageTitle.ts
  - src/components/TopBar.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/components/sidebar/dotClasses.ts
  - src/components/sidebar/SidebarNav.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/mocks/pendingCounts.ts
  - src/layouts/AppLayout.tsx
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/router.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/lib/usePendingCounts.ts
  - src/features/approvals/domain/workflow.ts
  - src/appRoutes.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/lib/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/lib/navigation.ts
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - index.html
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/lib/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/index.css
  - src/lib/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/lib/pageTitle.test.ts
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/lib/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/lib/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/lib/navigation.test.ts
-->

---
### Requirement: Tab accent color by nav group

The active tab's top border SHALL use yellow-400 for nav items in group 個人作業 and teal-400 for 工作台 and 公司共用. Pages outside the nav (帳號資訊, 找不到頁面) SHALL use teal-400.

#### Scenario: Approval tab color

- **WHEN** the user is on any `/approvals` path
- **THEN** the active tab top border is yellow-400


<!-- @trace
source: document-approval
updated: 2026-12-04
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/lib/pageTitle.ts
  - src/components/TopBar.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/components/sidebar/dotClasses.ts
  - src/components/sidebar/SidebarNav.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/mocks/pendingCounts.ts
  - src/layouts/AppLayout.tsx
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/router.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/lib/usePendingCounts.ts
  - src/features/approvals/domain/workflow.ts
  - src/appRoutes.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/lib/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/lib/navigation.ts
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - index.html
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/lib/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/index.css
  - src/lib/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/lib/pageTitle.test.ts
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/lib/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/lib/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/lib/navigation.test.ts
-->

---
### Requirement: Sidebar highlight on sub-paths

A sidebar item SHALL be shown as active when the current path equals its path or starts with its path followed by `/`, except that the 首頁 item (`/`) SHALL be active only on `/`. When several items match, only the item with the longest matching path SHALL be active.

#### Scenario: Nested managed path

- **WHEN** the current path is `/announcements/manage`
- **THEN** 公告管理 is active and 公告區 is not

#### Scenario: Approval sub-path

- **WHEN** the current path is `/approvals/review/r1`
- **THEN** 文件簽核 is active


<!-- @trace
source: document-approval
updated: 2026-12-04
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/lib/pageTitle.ts
  - src/components/TopBar.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/components/sidebar/dotClasses.ts
  - src/components/sidebar/SidebarNav.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/mocks/pendingCounts.ts
  - src/layouts/AppLayout.tsx
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/router.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/lib/usePendingCounts.ts
  - src/features/approvals/domain/workflow.ts
  - src/appRoutes.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/lib/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/lib/navigation.ts
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - index.html
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/lib/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/index.css
  - src/lib/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/lib/pageTitle.test.ts
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/lib/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/lib/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/lib/navigation.test.ts
-->

---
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


<!-- @trace
source: document-approval
updated: 2026-12-04
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/lib/pageTitle.ts
  - src/components/TopBar.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/components/sidebar/dotClasses.ts
  - src/components/sidebar/SidebarNav.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/mocks/pendingCounts.ts
  - src/layouts/AppLayout.tsx
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/router.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/lib/usePendingCounts.ts
  - src/features/approvals/domain/workflow.ts
  - src/appRoutes.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/lib/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/lib/navigation.ts
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - index.html
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/lib/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/index.css
  - src/lib/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/lib/pageTitle.test.ts
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/lib/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/lib/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/lib/navigation.test.ts
-->

---
### Requirement: Live pending dot for approvals

The sidebar red dot for 文件簽核 SHALL be shown when the current user has at least one request awaiting their approval, and SHALL update immediately after an approval action or an identity switch. Other nav items SHALL keep using `mockPendingCounts`.

#### Scenario: Dot clears after last approval

- **WHEN** the current user approves their only pending request
- **THEN** the red dot next to 文件簽核 disappears without reload

<!-- @trace
source: document-approval
updated: 2026-12-04
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/lib/pageTitle.ts
  - src/components/TopBar.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/components/sidebar/dotClasses.ts
  - src/components/sidebar/SidebarNav.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/mocks/pendingCounts.ts
  - src/layouts/AppLayout.tsx
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/router.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/lib/usePendingCounts.ts
  - src/features/approvals/domain/workflow.ts
  - src/appRoutes.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/lib/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/lib/navigation.ts
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - index.html
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/lib/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/index.css
  - src/lib/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/lib/pageTitle.test.ts
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/lib/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/lib/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/lib/navigation.test.ts
-->