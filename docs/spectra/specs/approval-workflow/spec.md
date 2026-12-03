# approval-workflow Specification

## Purpose

Defines the data model and rules of the document approval workflow: request statuses, sequential stage approval, default approval chains, request numbering, approval history, and how the front-end mock store persists them until a backend API exists.

## Requirements

### Requirement: Request status model

Every approval request SHALL have exactly one status from: `draft`, `in_review`, `returned`, `approved`, `rejected`, `withdrawn`. A request in `in_review` SHALL also carry the index of its current stage. The UI labels SHALL be: draft 草稿, in_review 簽核中 (lists that show progress — 我的申請 and the 已簽核 tab — append ・第 N 關, giving 簽核中・第 N 關; 待簽核 when shown to the current stage's approver), returned 已退回, approved 已核准, rejected 已駁回, withdrawn 已撤銷.

#### Scenario: Status transitions are limited to the allowed table

- **WHEN** any action is applied to a request
- **THEN** the resulting status follows the transition table, and an action not listed for the current status is refused without changing the request

##### Example: transition table

| Current status | Action | Actor | Result |
| --- | --- | --- | --- |
| (new) | save draft | applicant | draft |
| (new) or draft | submit | applicant | in_review, stage 1 |
| in_review, stage N, N < last | approve | stage N approver | in_review, stage N+1 |
| in_review, last stage | approve | last stage approver | approved |
| in_review | return | current stage approver | returned |
| in_review | reject | current stage approver | rejected |
| returned | resubmit | applicant | in_review, stage 1 |
| in_review or returned | withdraw | applicant | withdrawn |
| draft | edit and save draft | applicant | draft |
| approved, rejected, withdrawn | any | anyone | refused |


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
### Requirement: Only the current stage approver can act

Approve, return and reject SHALL be accepted only from the user assigned to the request's current stage. Save draft, submit, resubmit and withdraw SHALL be accepted only from the request's applicant.

#### Scenario: Approver of a later stage cannot act early

- **WHEN** the stage 2 approver attempts to approve a request whose current stage is 1
- **THEN** the action is refused and the request is unchanged

#### Scenario: Another user cannot withdraw a request

- **WHEN** a user who is not the applicant attempts to withdraw a returned request
- **THEN** the action is refused and the request is unchanged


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
### Requirement: Comment is required for return and reject

Return and reject SHALL require a non-blank comment. Approve SHALL accept an empty comment.

#### Scenario: Blank return reason is refused

- **WHEN** the current approver submits a return with a comment containing only whitespace
- **THEN** the action is refused with the message 請填寫退回原因 and the request stays in_review

#### Scenario: Approve without comment succeeds

- **WHEN** the current approver approves with an empty comment
- **THEN** the request moves to the next stage or to approved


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
### Requirement: Default approval chain

When an applicant selects a form type, the system SHALL build the default stage list from the applicant and the form type, using the mock users in `src/mocks/users.ts`:

1. Stage "部門主管": the manager of the applicant's department.
2. For form types 採購申請, 請款申請, 出差申請 only: stage "財務審核": the manager of the finance department.
3. A stage whose approver is the applicant SHALL be removed.
4. When two stages resolve to the same approver, only the first SHALL be kept.
5. An applicant with no department (admin) SHALL receive no department stage.

The applicant SHALL be able to insert additional stages at any position and remove stages before submitting.

#### Scenario: Default chain per applicant and form type

- **WHEN** the applicant chooses a form type on the create form
- **THEN** the stage list is replaced by the default chain for that applicant and form type

##### Example: default chains

| Applicant | Form type | Default stages |
| --- | --- | --- |
| 王小明 (sales employee) | 採購申請 | 1 部門主管 陳志豪, 2 財務審核 劉建宏 |
| 王小明 (sales employee) | 請假申請 | 1 部門主管 陳志豪 |
| 陳志豪 (sales manager) | 請款申請 | 1 財務審核 劉建宏 |
| 蔡佩珊 (finance employee) | 採購申請 | 1 部門主管 劉建宏 |
| 劉建宏 (finance manager) | 採購申請 | (none) |
| 張雅婷 (admin) | 用印申請 | (none) |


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
### Requirement: Submit requires at least one stage

Submit and resubmit SHALL be refused when the stage list is empty, and the form SHALL show the message 請至少新增一個簽核關卡. Save draft SHALL be allowed with an empty stage list.

#### Scenario: Empty chain blocks submit

- **WHEN** 劉建宏 submits a 採購申請 without adding any stage
- **THEN** the submission is refused and the message 請至少新增一個簽核關卡 is shown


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
### Requirement: Request fields and validation

A request SHALL contain form type, subject (主旨), description (內容說明), attachments, and stages. Form type SHALL be one of 採購申請, 請款申請, 用印申請, 出差申請, 請假申請. Form type, subject and description SHALL be required for submit; save draft SHALL require only form type. Attachments SHALL accept only PDF, JPG and PNG files of at most 10 MB each.

#### Scenario: Missing subject blocks submit

- **WHEN** the applicant submits with an empty subject
- **THEN** the submission is refused and the subject field shows 請填寫主旨

#### Scenario: Oversized or wrong-type attachment is rejected

- **WHEN** the applicant adds a 12 MB PDF or a .docx file
- **THEN** the file is not attached and the message 僅接受 PDF / JPG / PNG，單檔 10MB 以內 is shown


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
### Requirement: Request numbering

On first submit, the request SHALL receive a number `SF-YYYYMMDD-NNN`, where YYYYMMDD is the local submit date and NNN is a zero-padded sequence starting at 001 that increases per date across all requests in the store. A draft SHALL have no number. A resubmitted request SHALL keep its number.

#### Scenario: Sequence continues within a day

- **WHEN** a request is submitted on 2026-12-04 and the store already holds SF-20261204-001 and SF-20261204-002
- **THEN** the new request number is SF-20261204-003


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
### Requirement: Approval history

Each submit, approve, return, reject, resubmit and withdraw SHALL append a history entry with actor, action, timestamp, stage index (when applicable) and comment. History entries SHALL never be edited or removed. The history view SHALL list completed entries followed by the remaining stages marked 未開始（尚未通知）, with the current stage marked 待簽核.

#### Scenario: History after one approval

- **WHEN** a three-stage request is submitted and stage 1 approves
- **THEN** the history shows 申請送出, 第 1 關 已核准, 第 2 關 待簽核, 第 3 關 未開始（尚未通知）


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
### Requirement: Resubmit restarts approval

Resubmitting a returned request SHALL allow editing form fields, attachments and stages, SHALL set the current stage to 1, and SHALL keep the earlier history entries.

#### Scenario: Resubmit goes back to stage 1

- **WHEN** a request returned at stage 2 is edited and resubmitted
- **THEN** its status is in_review at stage 1 and the history still contains the earlier return entry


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
### Requirement: Local persistence

All requests SHALL be stored in localStorage under the key `eip.approvals.v1`. When the key is absent or its content fails to parse, the store SHALL load the bundled demo requests and write them to the key. Changes SHALL be visible to every page immediately and SHALL survive a page reload. Attachment file content SHALL NOT be persisted; only name, type and size SHALL be stored.

#### Scenario: Data survives reload

- **WHEN** a user approves a request and reloads the page
- **THEN** the request still shows the approved stage

#### Scenario: Corrupt storage falls back to demo data

- **WHEN** `eip.approvals.v1` contains invalid JSON at startup
- **THEN** the store loads the demo requests and overwrites the key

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