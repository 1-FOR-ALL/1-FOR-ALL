# task-dispatch Specification

## Purpose

Task Dispatch allows department managers to assign and review work and lets employees act on their own assignments. It provides a shared demo workflow from task creation to completed review.

## Requirements

### Requirement: Role-scoped task access

The system SHALL show a manager the tasks and available employee assignees in their department. It SHALL show an employee only tasks assigned to their own identity. Employees SHALL NOT be able to create tasks, including tasks assigned to themselves, or edit, delete, or review assignments. Administrators SHALL see a read-only empty task view. The system SHALL enforce these permissions when reading task details and applying changes, and SHALL close open task dialogs and clear drafts when the demo identity changes.

#### Scenario: Employee cannot create a self-assigned task

- **WHEN** an employee opens their task list or invokes task creation with their own identity as assignee
- **THEN** no create control is present and the operation does not add a task

#### Scenario: Department and assignment boundaries

- **WHEN** a manager from another department or an employee other than the assignee attempts to open or change a task
- **THEN** its details remain unavailable and the task remains unchanged

#### Scenario: Switch identities with an open form

- **WHEN** a manager switches to an employee while a create draft is open
- **THEN** the draft closes without creating a task and the list contains only that employee's assignments


<!-- @trace
source: task-dispatch
updated: 2026-12-06
code:
  - .agents/skills/spectra-verify/SKILL.md
  - src/features/task-dispatch/model.ts
  - src/lib/localPreferences.ts
  - .agents/skills/spectra-debug/SKILL.md
  - src/features/task-dispatch/TaskSubmissionForm.tsx
  - src/features/task-dispatch/list.ts
  - .agents/skills/spectra-ingest/SKILL.md
  - .agents/skills/spectra-propose/SKILL.md
  - .agents/skills/spectra-analyze/SKILL.md
  - .agents/skills/spectra-drift/SKILL.md
  - AGENTS.md
  - CLAUDE.md
  - src/features/task-dispatch/directory.ts
  - src/router.tsx
  - .agents/skills/spectra-commit/SKILL.md
  - src/features/task-dispatch/TaskDialog.tsx
  - src/auth/CurrentUserProvider.tsx
  - src/features/task-dispatch/TaskList.tsx
  - .agents/skills/spectra-discuss/SKILL.md
  - src/features/task-dispatch/TaskDetails.tsx
  - src/features/task-dispatch/TaskReviewDialog.tsx
  - .spectra.yaml
  - src/layouts/AppLayout.tsx
  - src/features/task-dispatch/storage.ts
  - src/features/task-dispatch/TaskDispatchPage.tsx
  - src/features/task-dispatch/actions.ts
  - .agents/skills/spectra-apply/SKILL.md
  - .agents/skills/spectra-archive/SKILL.md
  - src/features/task-dispatch/access.ts
  - src/features/task-dispatch/write.ts
  - tests/task-dispatch-browser.test.mts
  - src/features/task-dispatch/TaskForm.tsx
  - src/features/task-dispatch/demo.ts
  - tests/task-dispatch.test.mts
  - .agents/skills/spectra-review/SKILL.md
  - .agents/skills/spectra-audit/SKILL.md
  - task-dispatch-wireframe-v2.json
-->

---
### Requirement: Manager task management

The system SHALL let managers create, edit, change the status of, and delete their department's tasks. A valid title and department assignee SHALL be required. The system SHALL accept a task description and an optional valid deadline. General tasks SHALL have no project, and project tasks SHALL require a project available to the department. The system SHALL validate the create form before opening a confirmation dialog and SHALL create the task only after confirmation. Canceling the confirmation SHALL return to the form with the draft preserved. A created task SHALL start in 「待執行」. The system SHALL confirm deletion and require confirmation before discarding a changed create form. A manager SHALL be able to set non-review statuses through task details. Setting 「待審核」 SHALL require a live employee submission. Completing or returning a pending submission SHALL use the review flow. Every 「退回修改」 task SHALL have a reason visible to the employee.

#### Scenario: Create a project task

- **WHEN** a manager enters a valid task title, assigns a department employee, selects 「專案任務」, and confirms with a department project selected
- **THEN** the new task appears in the department list and the assignee's list with the selected project and status 「待執行」

#### Scenario: Project selection is required

- **WHEN** a manager attempts to create a project task without a valid department project
- **THEN** the system displays a project field error, retains the draft, and creates no task

#### Scenario: Confirm a new task before saving

- **WHEN** a manager submits a valid create form and cancels the confirmation
- **THEN** the form reopens with the original draft and no task is created
- **WHEN** the manager submits the form again and confirms creation
- **THEN** exactly one task is created from the preserved draft

#### Scenario: Cancel or confirm deletion

- **WHEN** a manager closes a delete confirmation without confirming
- **THEN** the task remains in both lists
- **WHEN** the manager confirms deletion
- **THEN** the task disappears from both lists and their counts update


<!-- @trace
source: task-dispatch
updated: 2026-12-06
code:
  - .agents/skills/spectra-verify/SKILL.md
  - src/features/task-dispatch/model.ts
  - src/lib/localPreferences.ts
  - .agents/skills/spectra-debug/SKILL.md
  - src/features/task-dispatch/TaskSubmissionForm.tsx
  - src/features/task-dispatch/list.ts
  - .agents/skills/spectra-ingest/SKILL.md
  - .agents/skills/spectra-propose/SKILL.md
  - .agents/skills/spectra-analyze/SKILL.md
  - .agents/skills/spectra-drift/SKILL.md
  - AGENTS.md
  - CLAUDE.md
  - src/features/task-dispatch/directory.ts
  - src/router.tsx
  - .agents/skills/spectra-commit/SKILL.md
  - src/features/task-dispatch/TaskDialog.tsx
  - src/auth/CurrentUserProvider.tsx
  - src/features/task-dispatch/TaskList.tsx
  - .agents/skills/spectra-discuss/SKILL.md
  - src/features/task-dispatch/TaskDetails.tsx
  - src/features/task-dispatch/TaskReviewDialog.tsx
  - .spectra.yaml
  - src/layouts/AppLayout.tsx
  - src/features/task-dispatch/storage.ts
  - src/features/task-dispatch/TaskDispatchPage.tsx
  - src/features/task-dispatch/actions.ts
  - .agents/skills/spectra-apply/SKILL.md
  - .agents/skills/spectra-archive/SKILL.md
  - src/features/task-dispatch/access.ts
  - src/features/task-dispatch/write.ts
  - tests/task-dispatch-browser.test.mts
  - src/features/task-dispatch/TaskForm.tsx
  - src/features/task-dispatch/demo.ts
  - tests/task-dispatch.test.mts
  - .agents/skills/spectra-review/SKILL.md
  - .agents/skills/spectra-audit/SKILL.md
  - task-dispatch-wireframe-v2.json
-->

---
### Requirement: Task list counts, filters, sorting, and pagination

The system SHALL show each role's visible tasks in a list with status, title, kind, project, assignee, and deadline. Both roles SHALL be able to open task details from the task title and status. The employee list SHALL omit the actions column. The manager list SHALL display only the delete action in that column. The system SHALL offer 「全部」 and each status as filters with counts from the full role-visible list. It SHALL sort the filtered list by deadline in either direction, keep undated tasks last, and paginate the sorted result at ten tasks per page. When a filter changes it SHALL return to the first page. When an update leaves the current page out of range it SHALL show the last available page or an empty state.

#### Scenario: Open task details without a row menu

- **WHEN** an employee or manager opens their task list
- **THEN** the employee list has no actions column, the manager actions column contains only delete, and both roles can open details from the title or status

#### Scenario: Filter and sort tasks before pagination

- **WHEN** a manager filters to 「待審核」 and changes the deadline sort direction
- **THEN** only matching department tasks appear in the selected order and the filter counts still describe the full department list

##### Example: Descending deadlines

- **GIVEN** three matching tasks have deadlines 2026-12-21, 2026-12-30, and no date
- **WHEN** the manager sorts by deadline from latest to earliest
- **THEN** the tasks appear in order 2026-12-30, 2026-12-21, and no date

#### Scenario: Remove the final row on a later page

- **WHEN** a manager deletes the only remaining row on the second page
- **THEN** the list returns to the first page with its existing filter and sort


<!-- @trace
source: task-dispatch
updated: 2026-12-06
code:
  - .agents/skills/spectra-verify/SKILL.md
  - src/features/task-dispatch/model.ts
  - src/lib/localPreferences.ts
  - .agents/skills/spectra-debug/SKILL.md
  - src/features/task-dispatch/TaskSubmissionForm.tsx
  - src/features/task-dispatch/list.ts
  - .agents/skills/spectra-ingest/SKILL.md
  - .agents/skills/spectra-propose/SKILL.md
  - .agents/skills/spectra-analyze/SKILL.md
  - .agents/skills/spectra-drift/SKILL.md
  - AGENTS.md
  - CLAUDE.md
  - src/features/task-dispatch/directory.ts
  - src/router.tsx
  - .agents/skills/spectra-commit/SKILL.md
  - src/features/task-dispatch/TaskDialog.tsx
  - src/auth/CurrentUserProvider.tsx
  - src/features/task-dispatch/TaskList.tsx
  - .agents/skills/spectra-discuss/SKILL.md
  - src/features/task-dispatch/TaskDetails.tsx
  - src/features/task-dispatch/TaskReviewDialog.tsx
  - .spectra.yaml
  - src/layouts/AppLayout.tsx
  - src/features/task-dispatch/storage.ts
  - src/features/task-dispatch/TaskDispatchPage.tsx
  - src/features/task-dispatch/actions.ts
  - .agents/skills/spectra-apply/SKILL.md
  - .agents/skills/spectra-archive/SKILL.md
  - src/features/task-dispatch/access.ts
  - src/features/task-dispatch/write.ts
  - tests/task-dispatch-browser.test.mts
  - src/features/task-dispatch/TaskForm.tsx
  - src/features/task-dispatch/demo.ts
  - tests/task-dispatch.test.mts
  - .agents/skills/spectra-review/SKILL.md
  - .agents/skills/spectra-audit/SKILL.md
  - task-dispatch-wireframe-v2.json
-->

---
### Requirement: Employee execution and result submission

The system SHALL let the assignee start a 「待執行」 task, changing it to 「進行中」. The assignee SHALL be able to submit results from 「進行中」 and to read the reason and resubmit from 「退回修改」. Each submission SHALL require a nonblank result description and support one optional PDF, PNG, or JPEG attachment up to 1 MiB. A successful submission SHALL change the task to 「待審核」 and make its description and attachment available to the department reviewer. A duplicate or ineligible submission SHALL leave the stored task intact. After a successful retry of starting work, the system SHALL clear the prior start error from the open task details.

#### Scenario: Start and submit a result

- **WHEN** an assignee starts their 「待執行」 task and submits a valid description with or without a supported attachment
- **THEN** the status changes first to 「進行中」 and then to 「待審核」, and the manager can open the submitted result

#### Scenario: Reject an empty description or invalid attachment

- **WHEN** an assignee tries to submit with a blank description or a selected attachment exceeding the supported limit or format
- **THEN** the system presents the field error, keeps the draft, and leaves the task outside 「待審核」

#### Scenario: Successful start retry clears its previous error

- **WHEN** an employee attempts to start work, the write fails, and the employee successfully retries from the same dialog
- **THEN** the task is 「進行中」, submission is available, and the previous error is cleared


<!-- @trace
source: task-dispatch
updated: 2026-12-06
code:
  - .agents/skills/spectra-verify/SKILL.md
  - src/features/task-dispatch/model.ts
  - src/lib/localPreferences.ts
  - .agents/skills/spectra-debug/SKILL.md
  - src/features/task-dispatch/TaskSubmissionForm.tsx
  - src/features/task-dispatch/list.ts
  - .agents/skills/spectra-ingest/SKILL.md
  - .agents/skills/spectra-propose/SKILL.md
  - .agents/skills/spectra-analyze/SKILL.md
  - .agents/skills/spectra-drift/SKILL.md
  - AGENTS.md
  - CLAUDE.md
  - src/features/task-dispatch/directory.ts
  - src/router.tsx
  - .agents/skills/spectra-commit/SKILL.md
  - src/features/task-dispatch/TaskDialog.tsx
  - src/auth/CurrentUserProvider.tsx
  - src/features/task-dispatch/TaskList.tsx
  - .agents/skills/spectra-discuss/SKILL.md
  - src/features/task-dispatch/TaskDetails.tsx
  - src/features/task-dispatch/TaskReviewDialog.tsx
  - .spectra.yaml
  - src/layouts/AppLayout.tsx
  - src/features/task-dispatch/storage.ts
  - src/features/task-dispatch/TaskDispatchPage.tsx
  - src/features/task-dispatch/actions.ts
  - .agents/skills/spectra-apply/SKILL.md
  - .agents/skills/spectra-archive/SKILL.md
  - src/features/task-dispatch/access.ts
  - src/features/task-dispatch/write.ts
  - tests/task-dispatch-browser.test.mts
  - src/features/task-dispatch/TaskForm.tsx
  - src/features/task-dispatch/demo.ts
  - tests/task-dispatch.test.mts
  - .agents/skills/spectra-review/SKILL.md
  - .agents/skills/spectra-audit/SKILL.md
  - task-dispatch-wireframe-v2.json
-->

---
### Requirement: Manager review and employee resubmission

The system SHALL let a department manager open a 「待審核」 submission, read its result description, and preview its attachment when present. The system SHALL confirm approval or return before recording the result. Approval SHALL move the task to 「已完成」 even when no opinion is supplied. Return SHALL require a nonblank reason and move the task to 「退回修改」. The assignee SHALL see that reason and be able to submit revised work for a fresh review. A confirmation for a submission already resolved or withdrawn from review SHALL have no effect. The department manager SHALL be able to view the latest submission for a completed task, preview its attachment when present, and read its recorded review outcome and opinion in a read-only view. A completed task without a submission SHALL have no result-view action.

#### Scenario: Return and approve a revised submission

- **WHEN** a manager returns 「檢查行動版導覽」 with the reason 「請補上窄螢幕的驗收截圖」, the assignee resubmits revised work, and the manager confirms approval of the new submission
- **THEN** the assignee sees the reason while the task is returned, the revised submission enters 「待審核」, and both identities see 「已完成」 after approval

#### Scenario: Require a return reason

- **WHEN** a manager attempts to return a submission with a blank opinion
- **THEN** the system displays a validation error and keeps the task 「待審核」

#### Scenario: Reopen a completed submission as a manager

- **WHEN** a department manager reopens a completed task with a submission
- **THEN** the manager can view the result description, preview any attachment, and read the review outcome and opinion when recorded, without any review action


<!-- @trace
source: task-dispatch
updated: 2026-12-06
code:
  - .agents/skills/spectra-verify/SKILL.md
  - src/features/task-dispatch/model.ts
  - src/lib/localPreferences.ts
  - .agents/skills/spectra-debug/SKILL.md
  - src/features/task-dispatch/TaskSubmissionForm.tsx
  - src/features/task-dispatch/list.ts
  - .agents/skills/spectra-ingest/SKILL.md
  - .agents/skills/spectra-propose/SKILL.md
  - .agents/skills/spectra-analyze/SKILL.md
  - .agents/skills/spectra-drift/SKILL.md
  - AGENTS.md
  - CLAUDE.md
  - src/features/task-dispatch/directory.ts
  - src/router.tsx
  - .agents/skills/spectra-commit/SKILL.md
  - src/features/task-dispatch/TaskDialog.tsx
  - src/auth/CurrentUserProvider.tsx
  - src/features/task-dispatch/TaskList.tsx
  - .agents/skills/spectra-discuss/SKILL.md
  - src/features/task-dispatch/TaskDetails.tsx
  - src/features/task-dispatch/TaskReviewDialog.tsx
  - .spectra.yaml
  - src/layouts/AppLayout.tsx
  - src/features/task-dispatch/storage.ts
  - src/features/task-dispatch/TaskDispatchPage.tsx
  - src/features/task-dispatch/actions.ts
  - .agents/skills/spectra-apply/SKILL.md
  - .agents/skills/spectra-archive/SKILL.md
  - src/features/task-dispatch/access.ts
  - src/features/task-dispatch/write.ts
  - tests/task-dispatch-browser.test.mts
  - src/features/task-dispatch/TaskForm.tsx
  - src/features/task-dispatch/demo.ts
  - tests/task-dispatch.test.mts
  - .agents/skills/spectra-review/SKILL.md
  - .agents/skills/spectra-audit/SKILL.md
  - task-dispatch-wireframe-v2.json
-->

---
### Requirement: Browser persistence and failed saves

The system SHALL retain tasks, submissions, attachments, and review outcomes when the user switches demo identities and reloads the same browser. It SHALL show write failures without publishing unsaved changes or clearing the active draft. If saved data cannot be read or validated, the system SHALL preserve the original data, show demo tasks in a read-only state, and offer to retry reading. The system SHALL prevent writes until it successfully reads a valid snapshot or confirms that no snapshot exists. When browser storage is unavailable during startup, the shared application SHALL open with default preferences and the Task Dispatch page SHALL display its read-only fallback. If another tab has updated the saved snapshot before a write, the system SHALL stop the stale write, retain the active draft, and show a conflict message. For a valid updated snapshot, the system SHALL reload the latest tasks in place and let the user retry against that snapshot.

#### Scenario: Unreadable stored data is preserved

- **WHEN** the system cannot read or validate saved task data
- **THEN** it displays read-only demo tasks without overwriting the original saved data
- **WHEN** the user retries and the saved data can be read and validated
- **THEN** the saved tasks and their permitted actions are available again

#### Scenario: Continue the workflow after reload

- **WHEN** a manager reloads after an employee has submitted an attachment
- **THEN** the task remains 「待審核」 with its result description and attachment available to review

#### Scenario: Open the task page when browser storage is blocked

- **WHEN** the browser denies local storage access at application startup
- **THEN** the task page opens with default preferences and shows the read-only task fallback

#### Scenario: A stale tab cannot overwrite newer tasks

- **WHEN** one tab saves a task and a second tab attempts to write from the earlier snapshot
- **THEN** the first save remains intact, the second tab shows the latest tasks and a conflict message, and the second draft can be retried

#### Scenario: Storage write fails

- **WHEN** the browser rejects a save during task creation or result submission
- **THEN** the system shows a retryable error, retains the draft, and leaves the list and counts at the last saved state

<!-- @trace
source: task-dispatch
updated: 2026-12-06
code:
  - .agents/skills/spectra-verify/SKILL.md
  - src/features/task-dispatch/model.ts
  - src/lib/localPreferences.ts
  - .agents/skills/spectra-debug/SKILL.md
  - src/features/task-dispatch/TaskSubmissionForm.tsx
  - src/features/task-dispatch/list.ts
  - .agents/skills/spectra-ingest/SKILL.md
  - .agents/skills/spectra-propose/SKILL.md
  - .agents/skills/spectra-analyze/SKILL.md
  - .agents/skills/spectra-drift/SKILL.md
  - AGENTS.md
  - CLAUDE.md
  - src/features/task-dispatch/directory.ts
  - src/router.tsx
  - .agents/skills/spectra-commit/SKILL.md
  - src/features/task-dispatch/TaskDialog.tsx
  - src/auth/CurrentUserProvider.tsx
  - src/features/task-dispatch/TaskList.tsx
  - .agents/skills/spectra-discuss/SKILL.md
  - src/features/task-dispatch/TaskDetails.tsx
  - src/features/task-dispatch/TaskReviewDialog.tsx
  - .spectra.yaml
  - src/layouts/AppLayout.tsx
  - src/features/task-dispatch/storage.ts
  - src/features/task-dispatch/TaskDispatchPage.tsx
  - src/features/task-dispatch/actions.ts
  - .agents/skills/spectra-apply/SKILL.md
  - .agents/skills/spectra-archive/SKILL.md
  - src/features/task-dispatch/access.ts
  - src/features/task-dispatch/write.ts
  - tests/task-dispatch-browser.test.mts
  - src/features/task-dispatch/TaskForm.tsx
  - src/features/task-dispatch/demo.ts
  - tests/task-dispatch.test.mts
  - .agents/skills/spectra-review/SKILL.md
  - .agents/skills/spectra-audit/SKILL.md
  - task-dispatch-wireframe-v2.json
-->