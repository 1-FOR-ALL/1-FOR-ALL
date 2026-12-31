# attendance-management Specification

## Purpose

The attendance prototype lets employees, managers, and administrators inspect their attendance and request leave. All three roles can request punch corrections. HR managers review leave and corrections from employees, non-HR managers, and administrators. Administrators review HR managers' leave and corrections and can monitor attendance and request status across the company, including requests from administrators.

## Requirements

### Requirement: Role-scoped attendance entry
The `/attendance` page SHALL use the active demo identity. It SHALL offer personal attendance to employees and managers, and review and personal tabs to HR managers and administrators. Administrators SHALL also have a read-only company-wide attendance overview as their default tab. A role switch SHALL close dialogs and recalculate what the new identity can see and do.

#### Scenario: Switch from an employee form to the manager view
- **WHEN** the development identity switches from an employee with a leave draft open to an HR manager
- **THEN** the draft closes without creating an application and the HR manager sees the review queue

#### Scenario: Open attendance as an administrator
- **WHEN** an administrator opens the attendance menu
- **THEN** the department, employee, and month filters start empty, and the attendance totals, records, and request list are hidden until all three selections are valid
- **AND** while results are hidden, a hint explains which filters are needed and identifies the demo data month
- **AND** the overview is read-only, with separate tabs for personal attendance and review

#### Scenario: Filter the administrator overview
- **WHEN** an administrator selects a department, an employee in that department, and a month
- **THEN** the totals, attendance records, and requests reflect the selected employee and month
- **AND** the administrator can explicitly select the entire company or all employees in the selected scope to see aggregate totals and requests
- **AND** the entire-company scope includes administrators in the employee selector, totals, and application list
- **AND** switching attendance tabs preserves the selected department, employee, and month for the same identity
- **AND** changing the department clears the employee selection and hides the results until an employee option is selected again
- **AND** clearing the month or entering an invalid month hides the results until a valid month is selected


<!-- @trace
source: attendance-management
updated: 2026-12-04
code:
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/ProfileArea.tsx
  - src/features/attendance/AdminAttendance.tsx
  - src/features/attendance/AttendanceDialog.tsx
  - src/features/attendance/AttendancePage.tsx
  - src/features/attendance/AttendanceProvider.tsx
  - src/features/attendance/AttendanceRecords.tsx
  - src/features/attendance/AttendanceTag.tsx
  - src/features/attendance/CorrectionDialog.tsx
  - src/features/attendance/EmployeeAttendance.tsx
  - src/features/attendance/LeaveDialog.tsx
  - src/features/attendance/ManagerAttendance.tsx
  - src/features/attendance/ProofButton.tsx
  - src/features/attendance/actions.ts
  - src/features/attendance/attendance.css
  - src/features/attendance/attendanceContext.ts
  - src/features/attendance/format.ts
  - src/features/attendance/model.ts
  - src/features/attendance/proof.ts
  - src/features/attendance/queries.ts
  - src/features/attendance/storage.ts
  - src/main.tsx
  - src/router.tsx
  - tests/attendance-browser.test.mts
  - tests/attendance.test.mts
-->

---
### Requirement: Employee attendance and pending list
The employee view SHALL show the active employee's monthly attendance summary, own records in descending local date order, and own pending applications. It SHALL paginate records at five entries per page and display empty states when the relevant list is empty.

#### Scenario: Read a later page of attendance
- **WHEN** an employee with eight attendance records opens page two
- **THEN** the three older records are shown and the page reports entries six through eight of eight

#### Scenario: Inspect pending applications
- **WHEN** an employee opens the pending-request summary
- **THEN** the list shows that employee's pending leave and missed-punch requests, and the displayed count equals the number of listed requests


<!-- @trace
source: attendance-management
updated: 2026-12-04
code:
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/ProfileArea.tsx
  - src/features/attendance/AttendanceDialog.tsx
  - src/features/attendance/AttendancePage.tsx
  - src/features/attendance/AttendanceProvider.tsx
  - src/features/attendance/AttendanceRecords.tsx
  - src/features/attendance/AttendanceTag.tsx
  - src/features/attendance/CorrectionDialog.tsx
  - src/features/attendance/EmployeeAttendance.tsx
  - src/features/attendance/LeaveDialog.tsx
  - src/features/attendance/ManagerAttendance.tsx
  - src/features/attendance/ProofButton.tsx
  - src/features/attendance/actions.ts
  - src/features/attendance/attendance.css
  - src/features/attendance/attendanceContext.ts
  - src/features/attendance/format.ts
  - src/features/attendance/model.ts
  - src/features/attendance/proof.ts
  - src/features/attendance/queries.ts
  - src/features/attendance/storage.ts
  - src/main.tsx
  - src/router.tsx
  - tests/attendance-browser.test.mts
  - tests/attendance.test.mts
-->

---
### Requirement: Missed-punch request
Employees, managers, and administrators SHALL be able to open a correction form for a missing clock-in or clock-out. The form SHALL have a read-only attendance date, show the selected punch direction, and require a valid time. A successful submit SHALL create one pending request and show a success message. A second pending request for the same missing punch SHALL be blocked, and no recorded time SHALL change during submission.

#### Scenario: Submit a missing clock-in
- **WHEN** 王小明 opens the 2026-11-19 missing clock-in and submits 09:00
- **THEN** the date stays fixed, one pending correction appears, and the clock-in remains missing until approval

#### Scenario: Duplicate submission and opposite punch direction
- **WHEN** the employee returns after submitting one correction and opens the missing punch for the other record
- **THEN** the employee can apply for the other missing punch and cannot submit another pending correction for the first punch

##### Example: Two eligible dates with one pending correction
- **GIVEN** 王小明 has requested a 09:00 clock-in for November 19 and has no pending correction for the missing clock-out on November 18
- **WHEN** he tries to request both corrections
- **THEN** November 19 is blocked as a duplicate and November 18 accepts a clock-out request for 18:05


<!-- @trace
source: attendance-management
updated: 2026-12-04
code:
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/ProfileArea.tsx
  - src/features/attendance/AttendanceDialog.tsx
  - src/features/attendance/AttendancePage.tsx
  - src/features/attendance/AttendanceProvider.tsx
  - src/features/attendance/AttendanceRecords.tsx
  - src/features/attendance/AttendanceTag.tsx
  - src/features/attendance/CorrectionDialog.tsx
  - src/features/attendance/EmployeeAttendance.tsx
  - src/features/attendance/LeaveDialog.tsx
  - src/features/attendance/ManagerAttendance.tsx
  - src/features/attendance/ProofButton.tsx
  - src/features/attendance/actions.ts
  - src/features/attendance/attendance.css
  - src/features/attendance/attendanceContext.ts
  - src/features/attendance/format.ts
  - src/features/attendance/model.ts
  - src/features/attendance/proof.ts
  - src/features/attendance/queries.ts
  - src/features/attendance/storage.ts
  - src/main.tsx
  - src/router.tsx
  - tests/attendance-browser.test.mts
  - tests/attendance.test.mts
-->

---
### Requirement: Leave request and local proof
The leave form SHALL require a supported leave type and start and end times with the start before the end. It SHALL accept an optional reason and one optional local PDF, PNG, or JPEG proof file up to 256 KiB. Applicants SHALL be able to preview and remove the selected proof. Existing local requests with a valid proof file up to the previous 1 MiB limit SHALL remain readable and their proof files SHALL remain available for preview. Whether or not a file is attached, the flow SHALL validate the form, request confirmation, show success on commit, and return to personal attendance with the new pending request.

#### Scenario: Reopen the time picker
- **WHEN** the applicant opens or reopens the time-period menu for either endpoint
- **THEN** the menu lists 上午 above 下午 regardless of the selected period
- **AND** both endpoints show their date and time in separate rows
- **AND** each period control exposes its start or end label and its selected period to assistive technology

#### Scenario: Confirm leave with proof
- **WHEN** an employee submits a valid 事假 form with a supported proof file and confirms it
- **THEN** the submission succeeds and the pending entry shows its leave type and period
- **AND** the proof is available by filename to its applicant in pending details and to the eligible manager in review details

#### Scenario: Confirm leave with no proof
- **WHEN** an employee submits a valid form without proof and confirms it
- **THEN** the same success and pending-list updates occur

#### Scenario: Reject overlapping leave
- **WHEN** an employee confirms a leave period that overlaps their own pending or approved leave
- **THEN** the submission is rejected with an explanation and the draft is retained
- **AND** adjacent periods, rejected requests, and requests from other employees do not prevent submission

#### Scenario: Correct invalid leave data or return from confirmation
- **WHEN** the end time is at or before the start, the selected proof is unsupported or exceeds the prototype limit, or the employee cancels confirmation
- **THEN** no request is created and the form remains available with its draft values
- **AND** an invalid input displays field feedback

##### Example: Zero-duration leave
- **GIVEN** 王小明 enters 2026-11-27 13:00 for both the start and end of 事假
- **WHEN** he submits the form
- **THEN** the form explains that the end must follow the start and retains both values for editing


<!-- @trace
source: attendance-management
updated: 2026-12-04
code:
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/ProfileArea.tsx
  - src/features/attendance/AttendanceDialog.tsx
  - src/features/attendance/AttendancePage.tsx
  - src/features/attendance/AttendanceProvider.tsx
  - src/features/attendance/AttendanceRecords.tsx
  - src/features/attendance/AttendanceTag.tsx
  - src/features/attendance/CorrectionDialog.tsx
  - src/features/attendance/EmployeeAttendance.tsx
  - src/features/attendance/LeaveDialog.tsx
  - src/features/attendance/ManagerAttendance.tsx
  - src/features/attendance/ProofButton.tsx
  - src/features/attendance/actions.ts
  - src/features/attendance/attendance.css
  - src/features/attendance/attendanceContext.ts
  - src/features/attendance/format.ts
  - src/features/attendance/model.ts
  - src/features/attendance/proof.ts
  - src/features/attendance/queries.ts
  - src/features/attendance/storage.ts
  - src/main.tsx
  - src/router.tsx
  - tests/attendance-browser.test.mts
  - tests/attendance.test.mts
-->

---
### Requirement: Attendance review
HR managers SHALL review punch corrections and leave from employees, managers outside HR, and administrators. Administrators SHALL review punch corrections and leave from HR managers. Eligible reviewers SHALL be able to open pending request details, confirm an approval, or enter a nonblank rejection reason and confirm the rejection in a separate step. The system SHALL record one final decision per request, move it from the pending queue into history, and allow the reviewer to view rejection reasons and read-only approved attendance results. A reviewer's own requests SHALL be available in their personal attendance and excluded from their review queue and decision actions.

#### Scenario: Reject with a documented reason
- **WHEN** the manager rejects a pending request, first trying an empty or whitespace-only reason and then confirming a nonblank reason
- **THEN** the first attempt displays a required-field error and leaves the request pending
- **AND** the confirmed rejection removes it from the pending queue and puts the reason in review history

#### Scenario: Employee and department manager leave goes to HR managers
- **GIVEN** sales employee 王小明 and sales manager 陳志豪 have submitted leave
- **WHEN** HR manager 李美玲 opens 出缺勤審核
- **THEN** both requests are available for review
- **AND** 陳志豪 sees his own request in personal attendance and has no access to the review queue

#### Scenario: Route administrator and HR manager leave for cross-review
- **WHEN** HR manager 李美玲 and administrator 張雅婷 submit leave from their respective personal attendance tabs
- **THEN** 李美玲's request appears for 張雅婷 to review, and 張雅婷's request appears for 李美玲 to review
- **AND** each applicant can track their own request from the home page, which identifies the reviewing role

#### Scenario: Approve and inspect the result
- **WHEN** a manager confirms approval and uses the approved history entry to view the employee's attendance
- **THEN** the request appears as approved in history and the preview shows the relevant attendance result without changing the manager's identity or providing employee request actions

#### Scenario: Repeat the same review confirmation
- **WHEN** a decision is submitted for a request that already has an approved or rejected outcome
- **THEN** the previous decision remains and the system reports that the request is already decided


<!-- @trace
source: attendance-management
updated: 2026-12-04
code:
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/ProfileArea.tsx
  - src/features/attendance/AttendanceDialog.tsx
  - src/features/attendance/AttendancePage.tsx
  - src/features/attendance/AttendanceProvider.tsx
  - src/features/attendance/AttendanceRecords.tsx
  - src/features/attendance/AttendanceTag.tsx
  - src/features/attendance/CorrectionDialog.tsx
  - src/features/attendance/EmployeeAttendance.tsx
  - src/features/attendance/LeaveDialog.tsx
  - src/features/attendance/ManagerAttendance.tsx
  - src/features/attendance/ProofButton.tsx
  - src/features/attendance/actions.ts
  - src/features/attendance/attendance.css
  - src/features/attendance/attendanceContext.ts
  - src/features/attendance/format.ts
  - src/features/attendance/model.ts
  - src/features/attendance/proof.ts
  - src/features/attendance/queries.ts
  - src/features/attendance/storage.ts
  - src/main.tsx
  - src/router.tsx
  - tests/attendance-browser.test.mts
  - tests/attendance.test.mts
-->

---
### Requirement: Attendance projection and applicant notices
On approval of a missed-punch request the system SHALL fill only the referenced punch. On leave approval it SHALL show the approved leave on the covered dates, preserving existing punches and other leave intervals. The system SHALL update counts from the current attendance and requests. A rejection SHALL leave the attendance records unchanged. The notification bell SHALL show the outcome to the applicant and include the reason for rejections.

#### Scenario: Approved correction updates only the missing punch
- **WHEN** the HR manager approves 王小明's 2026-11-19 correction for a missing clock-in
- **THEN** 王小明 sees the requested clock-in time, the original clock-out and the approved correction marker
- **AND** the pending count decreases, and the anomaly count decreases if the correction resolves the row's last missing punch

#### Scenario: Approved leave is visible in attendance
- **WHEN** the manager approves 事假 for 2026-11-25 from 09:00 to 18:00
- **THEN** the employee sees the approved interval and leave type on November 25 and any recorded punch time remains intact

#### Scenario: Reject without changing attendance
- **WHEN** a manager confirms a rejection with a reason
- **THEN** the applicant's pending count decreases, their attendance records are unchanged, and their notification includes the reason
- **AND** switching to a different employee does not reveal the notification


<!-- @trace
source: attendance-management
updated: 2026-12-04
code:
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/ProfileArea.tsx
  - src/features/attendance/AttendanceDialog.tsx
  - src/features/attendance/AttendancePage.tsx
  - src/features/attendance/AttendanceProvider.tsx
  - src/features/attendance/AttendanceRecords.tsx
  - src/features/attendance/AttendanceTag.tsx
  - src/features/attendance/CorrectionDialog.tsx
  - src/features/attendance/EmployeeAttendance.tsx
  - src/features/attendance/LeaveDialog.tsx
  - src/features/attendance/ManagerAttendance.tsx
  - src/features/attendance/ProofButton.tsx
  - src/features/attendance/actions.ts
  - src/features/attendance/attendance.css
  - src/features/attendance/attendanceContext.ts
  - src/features/attendance/format.ts
  - src/features/attendance/model.ts
  - src/features/attendance/proof.ts
  - src/features/attendance/queries.ts
  - src/features/attendance/storage.ts
  - src/main.tsx
  - src/router.tsx
  - tests/attendance-browser.test.mts
  - tests/attendance.test.mts
-->

---
### Requirement: Same-browser prototype persistence
The prototype SHALL preserve requests, proofs, and decisions in IndexedDB across demo identity switches, browser reloads, and tabs sharing the same origin and browser profile. It SHALL migrate valid legacy localStorage data and remove the corresponding legacy entry only after IndexedDB commits the migration. A failed save SHALL report the failure, retain the prior committed records, and withhold success feedback. An unreadable or unsupported snapshot SHALL open the demo fixtures and show a local data error.

#### Scenario: Use the prototype without localStorage
- **WHEN** localStorage is inaccessible and IndexedDB remains available
- **THEN** an employee can submit leave with a proof file and an eligible manager can open and review it in another tab sharing the same browser profile

#### Scenario: Reload an approved request
- **WHEN** the employee reloads the same browser after a manager has approved the employee's correction
- **THEN** the approved correction remains in attendance, it is absent from the pending list, and the outcome is available in the employee's notifications

#### Scenario: Save failure leaves the request uncommitted
- **WHEN** browser storage rejects an attempted submission or decision
- **THEN** the user sees an error and the current persisted status is preserved without a success message

<!-- @trace
source: attendance-management
updated: 2026-12-04
code:
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/ProfileArea.tsx
  - src/features/attendance/AttendanceDialog.tsx
  - src/features/attendance/AttendancePage.tsx
  - src/features/attendance/AttendanceProvider.tsx
  - src/features/attendance/AttendanceRecords.tsx
  - src/features/attendance/AttendanceTag.tsx
  - src/features/attendance/CorrectionDialog.tsx
  - src/features/attendance/EmployeeAttendance.tsx
  - src/features/attendance/LeaveDialog.tsx
  - src/features/attendance/ManagerAttendance.tsx
  - src/features/attendance/ProofButton.tsx
  - src/features/attendance/actions.ts
  - src/features/attendance/attendance.css
  - src/features/attendance/attendanceContext.ts
  - src/features/attendance/format.ts
  - src/features/attendance/model.ts
  - src/features/attendance/proof.ts
  - src/features/attendance/queries.ts
  - src/features/attendance/storage.ts
  - src/main.tsx
  - src/router.tsx
  - tests/attendance-browser.test.mts
  - tests/attendance.test.mts
-->
