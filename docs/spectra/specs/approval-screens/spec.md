# approval-screens Specification

## Purpose

Defines the document approval screens under `/approvals`: what each page shows for the current user, how lists filter and paginate, and which actions and dialogs each page offers, matching the Penpot prototype 文件簽核完整流程原型（最終版）.

## Requirements

### Requirement: Approval routes

The application SHALL serve these routes inside the shared layout, all reachable by every role:

| Route | Page |
| --- | --- |
| `/approvals` | 簽核首頁 |
| `/approvals/new` | 建立申請 |
| `/approvals/pending` | 待簽核列表 |
| `/approvals/mine` | 我的申請列表 |
| `/approvals/review/:id` | 簽核詳情 |
| `/approvals/requests/:id` | 申請詳情 |
| `/approvals/requests/:id/edit` | 修改申請 (draft or returned only) |

An unknown request id SHALL show the message 找不到此申請 with a link back to `/approvals`.

#### Scenario: Unknown request id

- **WHEN** the user opens `/approvals/requests/does-not-exist`
- **THEN** the page shows 找不到此申請 and a link to 文件簽核首頁

#### Scenario: Edit route for a non-editable request

- **WHEN** the user opens the edit route of a request whose status is approved
- **THEN** the page redirects to that request's 申請詳情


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
### Requirement: Approval home page

The home page SHALL show a 待簽核 card with the number of requests whose current stage approver is the current user, a 我的申請 card with the number of the current user's requests in in_review, a 建立申請 button, and a 最近動態 table. The 最近動態 table SHALL list, newest first by last activity, up to 10 requests that are either awaiting the current user or owned by the current user, with columns 狀態, 主旨, 申請人／進度, 申請編號, 送出日期. Clicking a card SHALL open the matching list; clicking a row SHALL open 簽核詳情 for rows awaiting the user, the edit page for the user's own drafts, and 申請詳情 otherwise.

#### Scenario: Counts follow the current user

- **WHEN** the user switches identity with the dev role switcher
- **THEN** both card counts and the 最近動態 rows update to the new user without reload

##### Example: row progress text

| Row situation | 申請人／進度 text |
| --- | --- |
| awaiting current user, applicant 陳志豪 | 申請人：陳志豪 |
| own request in stage 2 | 我的申請・第 2 關 |
| own request returned | 我的申請・請修改後重送 |
| own request approved | 我的申請・已結案 |
| own request withdrawn | 我的申請・已撤銷 |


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
### Requirement: Create and edit request form

The form SHALL contain 表單類型 (dropdown), 主旨, 內容說明, 附件上傳 (drag-and-drop area and 選擇檔案 button, with removable attachment chips), and a 簽核關卡設定 column listing stages with number, stage name and approver name, plus a 新增關卡 button. The create page SHALL offer 存草稿 and 送出申請. The edit page of a returned request SHALL show the return comment banner and offer 取消 and 重新送出; the edit page of a draft SHALL offer 存草稿 and 送出申請.

#### Scenario: Submit shows confirmation dialog

- **WHEN** the applicant submits a valid request
- **THEN** a 申請已送出 dialog shows the request number and 目前關卡：第 1 關・<stage name>（<approver>）, with buttons 查看申請 (opens 申請詳情) and 返回首頁 (opens `/approvals`)

#### Scenario: Save draft

- **WHEN** the applicant clicks 存草稿
- **THEN** the request is stored as draft, a 已儲存草稿 message is shown, and the draft appears under the 草稿 filter of 我的申請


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
### Requirement: Add stage dialog

新增關卡 SHALL open a dialog with 關卡名稱 (required), 簽核人帳號 (required, dropdown of all mock users except the applicant, shown as 姓名（部門）), and 加入位置 radio options: 第 1 關之前（最先簽核） and one 第 N 關「名稱」之後 option per existing stage, the last marked （最後一關）. The default position SHALL be after the last stage. Below the selected option the dialog SHALL describe the renumbering, and it SHALL show the note 依序通知：前一關核准後，此關簽核人才會收到通知。 Each stage in the list SHALL also offer a remove control.

#### Scenario: Insert in the middle

- **WHEN** stages are 1 部門主管, 2 財務審核 and the applicant adds 法務審核 after stage 1
- **THEN** the list becomes 1 部門主管, 2 法務審核, 3 財務審核, and the dialog had shown 新關卡將成為第 2 關，原「財務審核」順延為第 3 關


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
### Requirement: Pending list page

The pending list SHALL have tabs 待簽核 <count> and 已簽核. 待簽核 SHALL list requests whose current stage approver is the current user; 已簽核 SHALL list requests in which the current user has an approve, return or reject history entry. Both tabs SHALL support a text search over request number, subject and applicant name, a form type dropdown (全部表單類型 plus the five types), and pagination of 10 rows per page with a 共 N 筆 total. Columns SHALL be a first column, 主旨 (表單類型｜主旨), 申請人, 申請編號, 送出日期. The first column SHALL be 目前關卡 (第 N 關) on the 待簽核 tab and 狀態 (the shared status tag with 第 N 關 while in review) on the 已簽核 tab, because reviewed requests may already be closed and have no current stage.

#### Scenario: Search and type filter combine

- **WHEN** the user types 筆記型電腦 and selects 採購申請
- **THEN** only rows whose number, subject or applicant contains 筆記型電腦 and whose type is 採購申請 are listed, and pagination resets to page 1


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
### Requirement: My requests page

The page SHALL list the current user's requests with filter chips 全部 <count>, 草稿, 簽核中, 已退回, 已核准, 已駁回, 已撤銷, a 建立申請 button, 10 rows per page with 共 N 筆, and columns 狀態, 主旨, 目前簽核人 (— when not in_review), 申請編號 (— for drafts), 送出日期 (— for drafts). Clicking a draft row SHALL open its edit page; other rows SHALL open 申請詳情.

#### Scenario: Filter by status

- **WHEN** the user selects 已退回
- **THEN** only the user's returned requests are listed and the total reflects that subset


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
### Requirement: Review detail page

簽核詳情 SHALL show tabs 申請內容 and 簽核歷程. 申請內容 SHALL show status tag, request number, form type, 申請人（部門）, 送出日期 (YYYY/MM/DD HH:mm), 主旨, 內容說明 and attachments. When the current user is the current stage approver, the page SHALL show a 簽核意見 textarea and buttons 駁回, 退回, 核准; otherwise these SHALL be hidden.

#### Scenario: Approve dialog

- **WHEN** the approver clicks 核准 on a stage that is not the last
- **THEN** a 已核准 dialog shows 已送至下一關：第 N 關・<name>（<approver>） and 申請狀態：簽核中, with a 返回待簽核列表 button

#### Scenario: Final approval dialog

- **WHEN** the approver clicks 核准 on the last stage
- **THEN** the dialog shows 申請狀態：已核准 and 系統已通知申請人（<applicant name>）。, with a 返回待簽核列表 button

#### Scenario: Return dialog

- **WHEN** the approver clicks 退回
- **THEN** a 退回申請 dialog with a required 退回原因 textarea prefilled from 簽核意見, a 以 Email 及系統通知申請人（<name>） checkbox, and buttons 取消 and 確認退回 is shown

#### Scenario: Reject dialog

- **WHEN** the approver clicks 駁回
- **THEN** a 駁回申請 dialog with a required 駁回原因 textarea and the text 駁回後申請將結案，申請人無法再修改重送。 is shown, with 取消 and a red 確認駁回 button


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
### Requirement: Request detail page

申請詳情 SHALL show the same 申請內容 and 簽核歷程 tabs. For a returned request it SHALL show a red banner 退回意見（<approver>・MM/DD HH:mm） <comment>, and buttons 撤銷申請 and 修改後重送. For an in_review request it SHALL show 撤銷申請 only. For a rejected request it SHALL show the reject comment banner and no actions. 撤銷申請 SHALL open a 確定撤銷此申請？ dialog showing the request number and 撤銷後簽核流程將終止，此操作無法復原。 with 取消 and 確認撤銷.

#### Scenario: Withdraw from detail

- **WHEN** the applicant confirms 確認撤銷
- **THEN** the request becomes 已撤銷 and the action buttons disappear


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
### Requirement: Attachment display

Attachment chips SHALL show file icon, name and size (KB or MB). 下載 SHALL be enabled only for files selected in the current browser session; attachments from demo data or from an earlier session SHALL show 下載 as disabled with the tooltip 示範資料，無實際檔案.

#### Scenario: Demo attachment download

- **WHEN** the user hovers 下載 on a demo request attachment
- **THEN** the link is disabled and shows 示範資料，無實際檔案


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
### Requirement: Status tag rendering

A shared status tag component SHALL render each status with a fixed style used on every approval page: 待簽核 / 草稿 yellow background, 簽核中 teal background, 已退回 / 已駁回 warning-soft background with warning text, 已核准 outlined with a check icon, 已撤銷 grey outlined.

#### Scenario: Same tag on every page

- **WHEN** a returned request appears on the home page, my requests list and detail page
- **THEN** each shows the identical 已退回 tag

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