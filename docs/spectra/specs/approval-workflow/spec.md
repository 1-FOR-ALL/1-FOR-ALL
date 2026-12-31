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
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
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
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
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
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
-->

---
### Requirement: Default approval chain

When an applicant selects a form type, the system SHALL build the default stage list from the applicant and the form type. The people the rule chooses from SHALL depend on the mode:

- When `isApiEnabled()` is false, the mock users in `src/mocks/users.ts`.
- When `isApiEnabled()` is true, the active employees from `GET /api/directory`. When the directory has not been loaded yet (its first load is in progress or failed), no default stage SHALL be added. Reloading a directory that is already loaded SHALL follow the approval-backend capability (Approver directory and default stages in backend mode).

The rule is the same in both modes:

1. Stage "部門主管": the manager of the applicant's department.
2. For form types 採購申請, 請款申請, 出差申請 only: stage "財務審核": the manager of the finance department.
3. A stage whose approver is the applicant SHALL be removed.
4. When two stages resolve to the same approver, only the first SHALL be kept.
5. An applicant with no department (admin) SHALL receive no department stage.

The applicant SHALL be able to insert additional stages at any position and remove stages before submitting.

#### Scenario: Default chain per applicant and form type

- **WHEN** the applicant chooses a form type on the create form
- **THEN** the stage list is replaced by the default chain for that applicant and form type

##### Example: default chains (demo mode, `src/mocks/users.ts`)

| Applicant | Form type | Default stages |
| --- | --- | --- |
| 王小明 (sales employee) | 採購申請 | 1 部門主管 陳志豪, 2 財務審核 劉建宏 |
| 王小明 (sales employee) | 用印申請 | 1 部門主管 陳志豪 |
| 陳志豪 (sales manager) | 請款申請 | 1 財務審核 劉建宏 |
| 蔡佩珊 (finance employee) | 採購申請 | 1 部門主管 劉建宏 |
| 劉建宏 (finance manager) | 採購申請 | (none) |
| 張雅婷 (admin) | 用印申請 | (none) |

#### Scenario: Default chain from the directory in backend mode

- **WHEN** `isApiEnabled()` is true, a sales employee chooses 採購申請, and `GET /api/directory` lists the sales manager 8 and the finance manager 5
- **THEN** the stage list is 部門主管 with approver 8 and 財務審核 with approver 5, and no one from `src/mocks/users.ts` is used

#### Scenario: Directory not loaded in backend mode

- **WHEN** `isApiEnabled()` is true and the first load of `GET /api/directory` fails, and the applicant chooses 採購申請
- **THEN** the stage list stays empty and the applicant can add stages after reloading the directory in the add stage dialog


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
  - src/features/approvals/store/directory.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/features/approvals/store/directory.test.ts
  - src/features/approvals/pages/backendForm.dom.test.tsx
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
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
-->

---
### Requirement: Request fields and validation

A request SHALL contain form type, subject (主旨), description (內容說明), attachments, and stages. Form type SHALL be one of 採購申請, 請款申請, 用印申請, 出差申請. Leave requests (請假) SHALL NOT be offered here: they are filed and approved in the attendance module, which updates the attendance record. Leave requests saved by earlier versions SHALL be kept and shown as 請假申請 in read-only form: they SHALL NOT be counted as pending for anyone, and approve, return, reject, edit, resubmit and withdraw SHALL be refused for them. Form type, subject and description SHALL be required for submit; save draft SHALL require only form type. Attachments SHALL accept only PDF, JPG and PNG files of at most 10 MB each.

The following limits SHALL match the backend and SHALL be checked in demo mode and in backend mode, counting characters after trimming leading and trailing spaces: subject at most 100 characters (主旨最多 100 字), description at most 2000 characters (內容說明最多 2000 字), each stage name at most 50 characters (關卡名稱最多 50 字), at most 10 stages (最多 10 個簽核關卡), a review comment at most 1000 characters (意見最多 1000 字), and at most 10 attachments per request (每筆申請最多 10 個附件). A value over a limit SHALL block both save draft and submit and SHALL show the message under its field; adding an eleventh attachment or stage SHALL be refused with its message.

#### Scenario: Missing subject blocks submit

- **WHEN** the applicant submits with an empty subject
- **THEN** the submission is refused and the subject field shows 請填寫主旨

#### Scenario: Oversized or wrong-type attachment is rejected

- **WHEN** the applicant adds a 12 MB PDF or a .docx file
- **THEN** the file is not attached and the message 僅接受 PDF / JPG / PNG，單檔 10MB 以內 is shown

#### Scenario: Field limits

- **WHEN** the applicant saves a draft or submits with a value at or over a limit
- **THEN** a value at the limit is accepted and a value over it is refused with its message

##### Example: limit boundaries

| Field | Value | Result |
| --- | --- | --- |
| subject | 100 characters | accepted |
| subject | 101 characters | refused, 主旨最多 100 字 |
| subject | 100 characters plus 3 trailing spaces | accepted |
| description | 2001 characters | refused, 內容說明最多 2000 字 |
| stage name | 51 characters | refused, 關卡名稱最多 50 字 |
| stages | adding an 11th stage | refused, 最多 10 個簽核關卡 |
| attachments | adding an 11th file | refused, 每筆申請最多 10 個附件 |
| return comment | 1001 characters | refused, 意見最多 1000 字 |


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
  - src/features/approvals/domain/limits.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/features/approvals/pages/submitDialog.dom.test.tsx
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
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
-->

---
### Requirement: Approval history

Each submit, approve, return, reject, resubmit and withdraw SHALL append a history entry with actor, action, timestamp, stage index and stage name (when applicable) and comment. The stage name SHALL be the name of the stage at the time of the action, and the history view SHALL show that name for completed entries even after a resubmit changes the stages; entries stored without a stage name SHALL fall back to the current stage list. History entries SHALL never be edited or removed. The history view SHALL list completed entries followed by the remaining stages marked 未開始（尚未通知）, with the current stage marked 待簽核.

#### Scenario: History after one approval

- **WHEN** a three-stage request is submitted and stage 1 approves
- **THEN** the history shows 申請送出, 第 1 關 已核准, 第 2 關 待簽核, 第 3 關 未開始（尚未通知）

#### Scenario: Earlier entries keep their stage name after resubmit

- **WHEN** 部門主管 approves stage 1, stage 2 returns the request, and the applicant inserts 行政覆核 before the first stage and resubmits
- **THEN** the earlier approval still shows 第 1 關・部門主管 and the new current stage shows 第 1 關・行政覆核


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
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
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
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
-->

---
### Requirement: Local persistence

This requirement SHALL apply only when no backend URL is configured (`isApiEnabled()` is false); with a backend URL, storage follows the approval-backend capability.

All requests SHALL be stored in localStorage under the key `eip.approvals.v1`. When the key is absent, its content fails to parse, or any stored request is missing a required field or has a field of the wrong type (including a current stage index that points to no stage), the store SHALL load the bundled demo requests and write them to the key. Changes SHALL be visible to every page immediately and SHALL survive a page reload. Attachment file content SHALL NOT be persisted; only name, type and size SHALL be stored.

When the browser offers IndexedDB, the requests SHALL be stored in IndexedDB (database `eip-approvals`) and `eip.approvals.v1` SHALL be kept as a copy that renders the page before IndexedDB has loaded; when IndexedDB holds no data, the current requests (including data saved by earlier versions under `eip.approvals.v1`) SHALL be written to it. Every action SHALL read the latest requests, apply the action and write them back within one IndexedDB readwrite transaction, so actions saved in different browser tabs SHALL all be kept. After each successful write, other open tabs SHALL be told to reload the requests through a `BroadcastChannel` named `eip-approvals`, so they update even when the localStorage copy cannot be written (for example when its quota is full); the `storage` event of the copy SHALL remain as a fallback. When a storage is available but a write fails, the action SHALL NOT be applied: the request SHALL stay at its current stage, the page SHALL show 儲存失敗，這次的操作沒有送出，請稍後再試 and keep what the user entered, so the same action can be retried. When IndexedDB cannot be opened at startup, localStorage SHALL be used instead; with localStorage only, every action SHALL read the latest copy, apply the action and write it back while holding the cross-tab lock `eip-approvals` (`navigator.locks`, when the browser offers it). Every action on an existing request SHALL carry the version of the request the page showed when the user opened it; when the stored request has changed since then (another tab approved, returned or rejected it, or the applicant withdrew, edited or resubmitted it), the action SHALL NOT be applied, the page SHALL show 這筆申請已在其他分頁更新，這次的操作沒有送出，請確認最新內容後再操作 together with the latest request, and only a second action after that SHALL be applied. When neither storage is available, the requests SHALL live in memory only and the page SHALL show the save warning.

#### Scenario: A failed save can be retried

- **WHEN** an approver approves a request and the write fails
- **THEN** the request stays at the same stage, the approve button and the entered comment remain, and approving again after storage recovers succeeds

#### Scenario: Earlier leave requests are kept

- **WHEN** storage holds a leave request saved by an earlier version together with a purchase request
- **THEN** both requests are kept, and the leave request can only be viewed

#### Scenario: Data survives reload

- **WHEN** a user approves a request and reloads the page
- **THEN** the request still shows the approved stage

#### Scenario: Two tabs approve different requests

- **WHEN** two tabs that have not yet received each other's changes each approve a different request
- **THEN** after a reload both approvals are kept, also when only localStorage is available

#### Scenario: A tab showing an older version cannot act on a later stage

- **WHEN** one approver handles two stages in a row, has the request open in two tabs on stage 1, and approves in both tabs
- **THEN** only stage 1 is approved, the second tab shows the update message and the request at stage 2, and approving stage 2 needs another click

#### Scenario: An open reject dialog cannot reject a resubmitted request

- **WHEN** an approver leaves the reject dialog open while another tab returns the request and the applicant resubmits it
- **THEN** confirming the dialog rejects nothing, the dialog closes and the page shows the update message with the resubmitted request

#### Scenario: Corrupt storage falls back to demo data

- **WHEN** `eip.approvals.v1` contains invalid JSON at startup
- **THEN** the store loads the demo requests and overwrites the key

#### Scenario: Malformed requests fall back to demo data

- **WHEN** `eip.approvals.v1` is a JSON array containing an invalid item such as `null` at startup
- **THEN** the store loads the demo requests and overwrites the key, and the sidebar pending dot does not throw

<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - package.json
  - src/features/approvals/components/StageList.tsx
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/approvalRoutes.tsx
  - src/features/approvals/components/Pagination.tsx
  - src/features/approvals/pages/ApprovalHomePage.tsx
  - src/features/approvals/domain/listFilters.ts
  - src/features/approvals/components/RequestTable.tsx
  - src/features/approvals/ApprovalTabsOutlet.tsx
  - src/features/approvals/domain/selectors.ts
  - src/features/approvals/mocks/demoRequests.ts
  - src/features/approvals/components/ui.tsx
  - src/features/approvals/routes.ts
  - src/features/approvals/domain/homeRows.ts
  - src/features/approvals/components/StatusTag.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/MyRequestsPage.tsx
  - src/features/approvals/domain/numbering.ts
  - src/features/approvals/domain/timeline.ts
  - src/features/approvals/domain/outcomes.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/domain/workflow.ts
  - src/features/approvals/pages/RequestDetailPage.tsx
  - src/features/approvals/tabs/openTabs.ts
  - src/features/approvals/components/RequestSummary.tsx
  - src/features/approvals/components/statusTagContent.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/domain/types.ts
  - CLAUDE.md
  - src/features/approvals/components/paging.ts
  - .spectra.yaml
  - src/features/approvals/domain/stageEditing.ts
  - src/features/approvals/components/UploadArea.tsx
  - src/features/approvals/pages/ApprovalNotFound.tsx
  - src/features/approvals/pages/PendingListPage.tsx
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/tabs/activeTab.ts
  - src/features/approvals/format.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/Dialog.tsx
  - src/features/approvals/components/Timeline.tsx
  - src/features/approvals/domain/attachments.ts
  - src/features/approvals/tabs/useOpenTabs.ts
  - src/features/approvals/store/saveFeedback.ts
tests:
  - src/features/approvals/store/approvalStore.test.ts
  - src/features/approvals/store/saveFeedback.test.ts
  - src/features/approvals/components/statusTagContent.test.ts
  - src/features/approvals/pages/pages.render.test.tsx
  - src/features/approvals/domain/outcomes.test.ts
  - src/features/approvals/tabs/useOpenTabs.test.ts
  - src/features/approvals/components/paging.test.ts
  - src/features/approvals/domain/numbering.test.ts
  - src/features/approvals/tabs/openTabs.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
  - src/features/approvals/domain/workflow.test.ts
  - src/features/approvals/domain/listFilters.test.ts
  - src/features/approvals/domain/homeRows.test.ts
  - src/features/approvals/domain/stageEditing.test.ts
  - src/features/approvals/mocks/demoRequests.test.ts
  - src/features/approvals/store/storeSelection.test.tsx
-->