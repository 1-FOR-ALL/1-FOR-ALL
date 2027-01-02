# approval-backend Specification

## Purpose

Defines how the document approval module reads and writes its data through the backend API when a backend URL is configured, including the API call behind each action, version conflicts, partial failures, attachment upload and download, the approver directory and the sidebar pending count. Without a backend URL the module keeps using its local demo data.

## Requirements

### Requirement: Backend mode selection

When `isApiEnabled()` is true, every approval list, request, action, attachment and pending count SHALL come from the backend API, and the module SHALL NOT read or write the approval demo data in IndexedDB `eip-approvals` or localStorage `eip.approvals.v1`, and SHALL NOT seed demo requests. When `isApiEnabled()` is false, the module SHALL behave as before this change and SHALL NOT send any approval request to the backend. In backend mode no page SHALL show the warning that changes are kept in memory only.

#### Scenario: Demo mode sends no request

- **WHEN** `VITE_API_BASE_URL` is not set and a user opens 文件簽核 and approves a demo request
- **THEN** no request is sent to `/api/approvals` and the demo request is approved locally

#### Scenario: Backend mode ignores demo data

- **WHEN** `VITE_API_BASE_URL` is set and localStorage `eip.approvals.v1` holds demo requests
- **THEN** the lists show only requests returned by the backend and `eip.approvals.v1` is not written


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/store/approvalStore.ts
  - src/features/approvals/store/apiApprovalStore.ts
tests:
  - src/features/approvals/store/storeSelection.test.tsx
-->

---
### Requirement: Loading approval lists from the backend

In backend mode the module SHALL load the signed-in user's requests with `GET /api/approvals?box=mine`, `GET /api/approvals?box=pending` and `GET /api/approvals?box=reviewed`, and SHALL merge the three results into one list in which each request id appears once, so the existing home, my requests and pending pages keep filtering that list. The lists SHALL be loaded when the signed-in user first uses the module, again when the browser tab becomes visible after being hidden, and again when the user presses the retry button. While the first load is in progress the pages SHALL show 載入中; when it fails they SHALL show 無法載入簽核資料 with a 重新載入 button, and a later failed reload SHALL keep the data already shown. When the signed-in user changes, the previous user's requests SHALL be removed before the new user's requests are shown. The change of user SHALL also be detected outside the approval pages (the sidebar runs on every page): the previous user's lists SHALL then be cleared and every request still in flight discarded, without loading the three lists until the new user opens 文件簽核, so a reload when the tab becomes visible never stores data read with the new user's credentials as the previous user's.

When several loads of the lists overlap, only the result of the load started last SHALL be used. When the load returns a request at a different revision from the one in the list, the higher revision SHALL be kept; at the same revision (attachment calls do not change the revision) a request saved, created or acted on after a load started SHALL keep the state from that action when the older load answers, and a request created during the load SHALL stay in the list even if the load did not include it; a request the backend no longer lists SHALL leave the list.

A request opened by URL that is not in the merged list SHALL be loaded with `GET /api/approvals/:id`; a 404 response SHALL show the existing not-found page. Each later load of the lists SHALL read such a request again with `GET /api/approvals/:id`: the latest content SHALL replace the copy shown, a 404 SHALL remove it and show the not-found page, and any other failure SHALL keep the copy shown.

A request in a list that cannot be converted (see Mapping backend requests) SHALL be left out while the other requests of that list are shown, and the pages SHALL show 有申請的資料格式不正確，暫時無法顯示；其他申請照常顯示，請稍後重新載入或聯絡系統管理員 until a later load has no such request. A list response that is not an array SHALL fail the whole load.

#### Scenario: A request in two boxes appears once

- **WHEN** the backend returns request 7 both in `box=mine` and in `box=reviewed`
- **THEN** the merged list contains request 7 once

#### Scenario: Switching users clears the previous lists

- **WHEN** user A signs out and user B signs in on the same tab
- **THEN** none of user A's requests is shown while user B's lists are loading

#### Scenario: Another user signs in without opening 文件簽核

- **WHEN** user A has opened 文件簽核, signs out, and user B signs in and stays in another module
- **THEN** user A's requests are cleared, and making the tab visible again does not load any approval list

#### Scenario: An older load answers last

- **WHEN** two loads of the lists overlap and the one started first answers last with a request that the second one no longer lists
- **THEN** the older answer is discarded and the request stays out of the list

#### Scenario: A draft created during a load

- **WHEN** the applicant creates a draft while a load of the lists is in progress and that load answers without the draft
- **THEN** the draft stays in 我的申請

#### Scenario: A load answers with a later revision than an action

- **WHEN** a load of the lists is in progress, the first of two stages is approved (revision 4), and the load then answers with the request approved at the second stage (revision 5)
- **THEN** the request shows revision 5 as 已核准

#### Scenario: A request opened by URL is read again

- **WHEN** a request opened by URL is not in any list and a later load runs after it was changed
- **THEN** the page shows the changed request, and when it was deleted (404) the not-found page

#### Scenario: One request in the wrong format

- **WHEN** `box=mine` returns three requests and one of them lacks `stages`
- **THEN** the other two requests are shown with the notice that some requests cannot be shown

#### Scenario: Opening an unknown request id

- **WHEN** the user opens `/approvals/requests/999` and `GET /api/approvals/999` returns 404
- **THEN** the not-found page is shown


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/store/apiApprovalStore.ts
  - src/features/approvals/api/approvalsApi.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/components/LoadState.tsx
tests:
  - src/features/approvals/store/apiApprovalStore.test.ts
  - src/features/approvals/pages/backendLoad.dom.test.tsx
  - src/features/approvals/api/approvalsApi.test.ts
  - src/features/approvals/store/storeSelection.test.tsx
  - src/features/approvals/store/pendingCountHook.dom.test.tsx
-->

---
### Requirement: Mapping backend requests

Each request object returned by the backend SHALL be converted to the module's `ApprovalRequest` shape: `id` as a string, `subject`, `description`, `form_type` as `formType`, `status`, `number`, `applicant_id` as a number `applicantId`, `current_stage_index` as `currentStageIndex` (null when absent), `stages` with numeric `approverId`, `attachments` with `file_name`, `mime_type` and `file_size` as `name`, `mimeType` and `size`, `history` with numeric `actorId`, `at`, `stage_index` as `stageIndex`, `stage_name`, `comment` and `notify_applicant`, `submitted_at` and `updated_at`. The backend `revision` SHALL be kept with the request and used as its version. The names `applicant_name`, `approver_name` and `actor_name` SHALL be kept so that pages show them. A response that lacks a required field or has a field of the wrong type SHALL be treated as a failed request with the message 伺服器回應的格式不正確.

#### Scenario: Backend request is converted

- **WHEN** the backend returns a request in review at its second stage
- **THEN** the page shows the same number, subject, stages, current stage and history as the backend returned

##### Example: field conversion

| Backend field | Value | Module value |
| --- | --- | --- |
| `id` | `"12"` | `id: "12"` |
| `applicant_id` | `"5"` | `applicantId: 5` |
| `current_stage_index` | `1` | `currentStageIndex: 1` |
| `current_stage_index` | `null` | `currentStageIndex: null` |
| `stages[0].approver_id` | `"8"` | `stages[0].approverId: 8` |
| `attachments[0].file_size` | `1229` | `attachments[0].size: 1229` |
| `revision` | `4` | version `4` |


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/api/approvalDto.ts
  - src/features/approvals/store/validateRequests.ts
  - src/features/approvals/api/approvalsApi.ts
tests:
  - src/features/approvals/api/approvalDto.test.ts
  - src/features/approvals/api/approvalsApi.test.ts
-->

---
### Requirement: Approval actions call the backend

In backend mode each action SHALL send the request's `revision` as last seen by the page and SHALL call:

| Action | Backend calls |
| --- | --- |
| save draft of a new request | `POST /api/approvals`, then attachment uploads |
| save draft of an existing draft or returned request | `PATCH /api/approvals/:id` with only the changed fields, then attachment deletions and uploads |
| submit or resubmit | the save draft calls above, then `PUT /api/approvals/:id/submit` with `attachment_ids` |
| approve, return, reject | `PUT /api/approvals/:id/review` with `action`, `comment`, `notify_applicant` |
| withdraw | `PUT /api/approvals/:id/withdraw` |

Stages SHALL be sent in order as `{ name, approver_id }`. After every successful call the module SHALL replace the request in its list with the request in the response, so every open page shows the new state without a reload, and the sidebar pending count SHALL be reloaded after approve, return, reject and withdraw.

#### Scenario: Approving the last stage

- **WHEN** the approver of the last stage approves with an empty comment
- **THEN** `PUT /api/approvals/:id/review` is sent with `action: "approve"` and the request's revision, and the request shows 已核准

#### Scenario: Editing a returned request sends only changed fields

- **WHEN** the applicant changes only the subject of a returned request and saves the draft
- **THEN** the `PATCH` body contains `subject` and `revision` and no other field


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/api/approvalsApi.ts
  - src/features/approvals/store/apiApprovalStore.ts
  - src/features/approvals/store/pendingCount.ts
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/pages/RequestDetailPage.tsx
tests:
  - src/features/approvals/api/approvalsApi.test.ts
  - src/features/approvals/store/apiApprovalStore.test.ts
  - src/features/approvals/store/pendingCountHook.dom.test.tsx
-->

---
### Requirement: Version conflicts in backend mode

When the backend answers an action with HTTP 409 and code `STALE_DATA`, the action SHALL be reported as not applied with 這筆申請已在其他分頁更新，這次的操作沒有送出，請確認最新內容後再操作, the module SHALL load the latest request with `GET /api/approvals/:id` and show it, and the page SHALL remember the latest revision so that a second action is sent with it. On the review page, the entered review comment SHALL be kept. On the draft edit form, when the latest request is loaded successfully, its fields SHALL replace the unsaved edits, and the page SHALL show 這筆申請已在其他分頁更新，這次的修改沒有儲存。表單已換成最新內容，請重新修改後再儲存 so the applicant knows the edits were not saved and must be reapplied. This SHALL apply to every call of an action, including the final `PUT /api/approvals/:id/submit` of submit and resubmit: such a conflict SHALL NOT report the request as a saved draft. When the latest request cannot be loaded, the page SHALL show 這筆申請已在其他地方更新，但目前讀不到最新內容，這次的操作沒有送出，請稍後重新載入再操作.

#### Scenario: Another approver acted first

- **WHEN** the page shows a request at revision 3 and the backend answers the approve call with 409 `STALE_DATA` because the request is at revision 4
- **THEN** the update message is shown with the request at revision 4, and approving again sends revision 4

#### Scenario: Submitting an unchanged draft that another tab changed

- **WHEN** the form shows a draft at revision 3 without changes, another tab saved it as revision 4, and the submit call answers 409 `STALE_DATA`
- **THEN** the form shows the request at revision 4 with the message that the edits were not saved, and submitting again sends revision 4

#### Scenario: Saving a draft with unsaved edits that another tab changed

- **WHEN** tab A edits the description of a draft at revision 3, tab B saves a new subject (revision 4), and tab A saves and receives 409 `STALE_DATA` and the latest request loads
- **THEN** tab A shows tab B's subject and the backend's latest description with 這筆申請已在其他分頁更新，這次的修改沒有儲存。表單已換成最新內容，請重新修改後再儲存, and when tab A edits the description again and saves, the save is sent with revision 4 and both changes are kept

#### Scenario: The review comment is kept after a conflict

- **WHEN** the approver has typed a review comment and the approve call answers 409 `STALE_DATA`
- **THEN** the update message is shown with the latest request and the review comment is still in its field


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/api/approvalsApi.ts
  - src/features/approvals/store/apiApprovalStore.ts
  - src/features/approvals/store/seenVersion.ts
  - src/features/approvals/domain/draftFields.ts
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
tests:
  - src/features/approvals/store/apiApprovalStore.test.ts
  - src/features/approvals/store/seenVersion.test.ts
  - src/features/approvals/domain/draftFields.test.ts
-->

---
### Requirement: Partial failure while submitting

Because submit and resubmit take several backend calls, the module SHALL stop at the first failed call and SHALL report which part was saved. When the draft was created or updated but an attachment call or the submit call failed, the page SHALL show 已存成草稿，尚未送出：<reason>, SHALL keep the form open on the saved draft (a new request becomes an existing draft, so retrying does not create a second draft), and SHALL list the attachments that were not uploaded. When the first call fails, nothing is saved and the page SHALL show the reason and keep the form unchanged.

The files to upload SHALL be taken when the save starts, so leaving the form while the save is in progress still uploads them and finishes the save; the form SHALL then not navigate or show the result. After every call the module SHALL check that the signed-in user has not changed; when it has, it SHALL stop without sending the next call and without putting the previous user's draft into the list. While a save, submit or resubmit is in progress the form fields, attachments and stages SHALL be locked. After a successful save the form SHALL show the attachments of the saved request, so saving again neither deletes nor uploads them again. An attachment carried to the form whose file is no longer in the browser (for example after a page reload) SHALL NOT be kept on the form; 找不到「<file name>」的檔案，請移除後重新選擇 SHALL be shown under 附件, the carried messages SHALL be shown only once, and an upload whose file is missing SHALL report the same message.

#### Scenario: Upload fails after the draft is created

- **WHEN** the applicant submits a new request with two attachments and the second upload fails
- **THEN** the page shows 已存成草稿，尚未送出 with the reason, the request appears in 我的申請 as 草稿 with the first attachment, and submitting again from the form uploads only the second attachment and does not create another draft

#### Scenario: Switching users while an upload is pending

- **WHEN** user A submits a new request with two attachments, user B signs in while the first upload is pending, and that upload then fails or succeeds
- **THEN** user B's list does not contain user A's draft and the second attachment is not uploaded

#### Scenario: Leaving the form while submitting

- **WHEN** the applicant submits a new request with one attachment and leaves 文件簽核 before the draft is created
- **THEN** the attachment is uploaded once, the request is submitted, the file is released, and the user stays on the page they went to

#### Scenario: Saving a draft twice

- **WHEN** the applicant adds a PDF to a saved draft, saves the draft, and saves it again without changes
- **THEN** the PDF is uploaded once and no attachment is deleted

#### Scenario: Reloading after a partial failure

- **WHEN** a submit stopped after saving the draft with one attachment not uploaded, and the user reloads the edit page
- **THEN** that attachment is not on the form, 找不到「<file name>」的檔案，請移除後重新選擇 is shown, and submitting does not try to upload it

#### Scenario: Submit call fails after the draft is saved

- **WHEN** the save calls succeed and `PUT /api/approvals/:id/submit` fails because the server cannot be reached
- **THEN** the page shows 已存成草稿，尚未送出：無法連線到伺服器 and the request stays 草稿


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/store/apiApprovalStore.ts
  - src/features/approvals/api/approvalsApi.ts
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/store/attachmentFiles.ts
tests:
  - src/features/approvals/store/apiApprovalStore.test.ts
  - src/features/approvals/pages/backendForm.dom.test.tsx
-->

---
### Requirement: Backend error messages

Backend errors SHALL be shown as follows, and in every case the action SHALL NOT be shown as successful and what the user entered SHALL be kept:

| Backend answer | Shown |
| --- | --- |
| 400 `INCOMPLETE` with `data.fields` | the existing required-field message under each listed field (`subject`, `description`, `stages`) |
| 400 `INVALID_APPROVER` with `data.employee_ids` | 簽核人帳號已停用或不符合資格，請重新選擇 under the stages, marking the affected stages |
| 409 `INVALID_STATUS`, 403 `NOT_CURRENT_APPROVER`, 403 `NOT_APPLICANT` | 這筆申請的狀態已改變，請確認最新內容後再操作, then the latest request is loaded |
| 409 `ATTACHMENTS_CHANGED` from submit | the latest request is loaded, then the deleted and added file names as in Attachments in backend mode |
| 409 `TOO_MANY_ATTACHMENTS` | 每筆申請最多 10 個附件 |
| 415 `UNSUPPORTED_FILE_TYPE` | 僅接受 PDF / JPG / PNG，單檔 10MB 以內 |
| 404 | the existing not-found page for the request |
| status 0 (cannot connect, timeout) | 無法連線到伺服器，這次的操作沒有送出，請稍後再試 |
| any other failure | 操作失敗，請稍後再試 |

A 401 answer SHALL be left to the shared sign-in handling and SHALL NOT show an approval message of its own.

#### Scenario: A disabled approver blocks submit

- **WHEN** the applicant submits and the backend answers 400 `INVALID_APPROVER` with `employee_ids: ["8"]`
- **THEN** the stages show 簽核人帳號已停用或不符合資格，請重新選擇 and the stage whose approver is 8 is marked

#### Scenario: Server cannot be reached while rejecting

- **WHEN** the approver confirms a reject with a comment and the request fails with status 0
- **THEN** 無法連線到伺服器，這次的操作沒有送出，請稍後再試 is shown and the reject dialog keeps the comment


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/api/approvalsApi.ts
  - src/features/approvals/store/apiApprovalStore.ts
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/pages/ReviewDetailPage.tsx
  - src/features/approvals/components/StageList.tsx
tests:
  - src/features/approvals/api/approvalsApi.test.ts
  - src/features/approvals/store/apiApprovalStore.test.ts
  - src/features/approvals/pages/backendForm.dom.test.tsx
  - src/features/approvals/pages/backendReview.dom.test.tsx
-->

---
### Requirement: Attachments in backend mode

In backend mode a file chosen in the form SHALL be kept in the browser until the draft is saved, and SHALL then be uploaded with `POST /api/approvals/:id/attachments` as multipart form data with the field `file`, one file per call in the order the files were added. An attachment removed in the form SHALL be deleted with `DELETE /api/approvals/:id/attachments/:attachmentId` when the draft is saved. Only attachments that the form showed when it was opened or last saved SHALL be deleted, so an attachment added in another tab afterwards is kept. Because the attachment calls do not check the revision, when no field changed (so no `PATCH` is sent) and attachments are to be deleted or uploaded, or the request is to be submitted or resubmitted, the module SHALL first load the request with `GET /api/approvals/:id`; when that load fails, nothing SHALL be changed or submitted and the page SHALL show 無法確認這筆申請的最新內容（<reason>），這次沒有異動附件，也沒有送出，請稍後再操作一次 (without ，也沒有送出 when saving a draft); when its revision differs from the form's, no attachment SHALL be changed and the version conflict handling SHALL apply. An attachment the form showed that is no longer in the latest request (from that `GET` or from the `PATCH` response, because another tab deleted it) SHALL NOT be treated as a file to upload: no attachment SHALL be deleted or uploaded and nothing SHALL be submitted, the page SHALL show 附件「<file name>」已在其他地方刪除，表單已移除。這次沒有異動附件，請確認後再操作一次 (with 其他修改已存成草稿， when changed fields were saved, and ，也沒有送出 for submit), and the form SHALL remove that attachment while keeping the files not uploaded yet and the other edits. An attachment the applicant removed in the form that is still in the latest request SHALL NOT be put back on the form, and SHALL still be deleted when the applicant saves or submits again. When submitting or resubmitting, an attachment in the latest request that the form never showed (another tab added it) SHALL NOT be sent to the approvers unseen: no attachment SHALL be deleted or uploaded and nothing SHALL be submitted, the page SHALL show 其他地方新增了附件「<file name>」，已加到表單上。 followed by the same ending as above, and the form SHALL show that attachment while keeping the applicant's removals and the files not uploaded yet; saving a draft SHALL NOT stop for it. Because another tab may still delete or add an attachment while this form deletes or uploads attachments, after any attachment was deleted or uploaded for a submit or resubmit the module SHALL load the request again before submitting; when its attachments differ from the expected ones, nothing SHALL be submitted, the page SHALL show the deleted and added file names as above followed by 附件的異動已存成草稿，這次沒有送出，請確認後再操作一次 (其他修改與附件的異動已存成草稿， when fields were also saved), and the uploaded attachments SHALL stay in the draft so submitting again does not upload them again; when that load fails, the partial failure handling SHALL apply (已存成草稿，尚未送出：<reason of the load>), except that a 404 SHALL remove the request from the lists and show the not-found message, and a 401 SHALL be left to the shared sign-in handling. To cover the time between the last load and the submit, `PUT /api/approvals/:id/submit` SHALL send `attachment_ids`: the IDs of the attachments the applicant confirmed, which are the attachments of the latest request that the form kept plus the ones uploaded this time, and `[]` when there are none. When the backend answers 409 `ATTACHMENTS_CHANGED`, nothing was submitted, and the module SHALL load the request again and handle it like the check before submitting: when the revision differs the version conflict handling SHALL apply; when the attachments differ the page SHALL show the deleted and added file names followed by the same ending as above (這次沒有異動附件，也沒有送出 when no attachment was deleted or uploaded this time, 附件的異動已存成草稿，這次沒有送出 when one was), the form SHALL show the latest attachments, and the uploaded attachments SHALL stay in the draft so submitting again does not upload them again. When that load fails it SHALL be handled like a failed load before submitting (the reason of the load, 404 and 401 as above). When the loaded attachments are the same as the ones sent (another tab changed them back), nothing was submitted and the form already shows the latest request, so the partial failure handling SHALL apply with the reason 送出時附件有異動，表單已換成最新內容，請確認後再送出一次. The loads before deleting, uploading and submitting SHALL be kept, so the applicant learns about a changed attachment before any attachment is deleted or uploaded.

A chosen file and its object URL SHALL be released (`URL.revokeObjectURL`) when the attachment is removed from the form before it was saved, when it has been uploaded, and when the form closes with attachments that were never saved; files of attachments saved in the local demo data SHALL be kept for download.

Downloading an attachment SHALL request `GET /api/approvals/:id/attachments/:attachmentId/download` and open the returned `url`; the URL SHALL NOT be stored or reused, and a failed request SHALL show 無法下載附件，請稍後再試. Because the backend may answer slowly after being idle, the new tab SHALL be opened when the user clicks 下載 and sent to the URL when it arrives; while waiting the button SHALL show 準備下載中… and be disabled, a failed request SHALL close that tab, and when the browser does not allow opening the tab first the URL SHALL be opened when it arrives. Attachments of requests loaded from the backend SHALL be downloadable after a page reload.

#### Scenario: Download after reload

- **WHEN** the user reloads the page and clicks an attachment of a submitted request
- **THEN** the download URL is requested from the backend and the file opens

#### Scenario: Removing an attachment from a draft

- **WHEN** the applicant removes one of two attachments from a saved draft and saves the draft
- **THEN** a `DELETE` is sent for that attachment and the draft keeps the other one

#### Scenario: An attachment added in another tab

- **WHEN** a draft has attachments 41 and 42, the form was opened when it had only 41, and the applicant submits from that form
- **THEN** no `DELETE` is sent and the request keeps 41 and 42

#### Scenario: Removing an attachment from an out-of-date form

- **WHEN** the form shows a draft at revision 3, another tab saved it as revision 4, and the applicant removes an attachment without changing any field and saves
- **THEN** no `DELETE` is sent and the form shows the request at revision 4 with the update message

#### Scenario: An attachment deleted in another tab

- **WHEN** a draft at revision 3 had attachment 41, another tab deleted 41, and the applicant keeps 41 on the form, adds new.pdf and saves
- **THEN** nothing is uploaded or deleted, the page says 41 was deleted, the form shows only new.pdf, and saving again uploads new.pdf once

#### Scenario: Submitting unchanged after another tab deleted an attachment

- **WHEN** a draft at revision 3 shows attachment 41, another tab deleted 41, and the applicant submits without changing anything
- **THEN** only `GET /api/approvals/:id` is sent, nothing is deleted, uploaded or submitted, the page says 41 was deleted, and submitting again submits once

#### Scenario: Submitting after another tab added an attachment

- **WHEN** the applicant's draft has quote.pdf, another tab adds internal.pdf, and the applicant submits without seeing it
- **THEN** nothing is submitted, the page shows 其他地方新增了附件「internal.pdf」，已加到表單上。這次沒有異動附件，也沒有送出，請確認後再操作一次 with internal.pdf on the form, and submitting again sends one `PUT /api/approvals/:id/submit`

#### Scenario: Another tab deleted an attachment while this form uploaded

- **WHEN** the applicant adds c.pdf and submits, and another tab deletes quote.pdf while c.pdf uploads
- **THEN** the request is read again after the upload, nothing is submitted, the page shows 附件「quote.pdf」已在其他地方刪除，表單已移除。附件的異動已存成草稿，這次沒有送出，請確認後再操作一次, and submitting again does not upload c.pdf again

#### Scenario: Another tab deleted an attachment right before the submit

- **WHEN** a draft at revision 3 shows quote.pdf, the load before submitting still has it, and another tab deletes quote.pdf before `PUT /api/approvals/:id/submit` arrives
- **THEN** the submit sends `attachment_ids` with quote.pdf, the backend answers 409 `ATTACHMENTS_CHANGED`, the request is read again, the page shows 附件「quote.pdf」已在其他地方刪除，表單已移除。這次沒有異動附件，也沒有送出，請確認後再操作一次, and submitting again sends `attachment_ids` `[]` and submits once

#### Scenario: Another tab added an attachment right before the submit

- **WHEN** the applicant adds c.pdf and submits, the load after the upload matches, and another tab adds internal.pdf before the submit arrives
- **THEN** nothing is submitted, the page shows 其他地方新增了附件「internal.pdf」，已加到表單上。附件的異動已存成草稿，這次沒有送出，請確認後再操作一次 with internal.pdf on the form, and submitting again does not upload c.pdf again

#### Scenario: Each tab removed a different attachment

- **WHEN** a draft has attachments 41 and 42, the applicant removes 42 in this form, another tab deleted 41, and the applicant saves
- **THEN** nothing is deleted, the form shows neither 41 nor 42, and saving again sends only `DELETE /api/approvals/:id/attachments/42`

#### Scenario: Download while the backend wakes up

- **WHEN** the user clicks 下載 and the download URL takes 40 seconds to arrive
- **THEN** a tab opens at once, the button shows 準備下載中…, and the tab goes to the file when the URL arrives


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/store/apiApprovalStore.ts
  - src/features/approvals/api/approvalsApi.ts
  - src/features/approvals/store/attachmentFiles.ts
  - src/features/approvals/components/AttachmentChip.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
tests:
  - src/features/approvals/pages/backendAttachments.dom.test.tsx
  - src/features/approvals/pages/backendForm.dom.test.tsx
  - src/features/approvals/store/apiApprovalStore.test.ts
  - src/features/approvals/store/attachmentFiles.test.ts
-->

---
### Requirement: Approver directory and default stages in backend mode

In backend mode the approver choices in the add stage dialog and the default stages SHALL come from `GET /api/directory`, which lists active employees. The applicant SHALL NOT be offered as an approver. Each directory entry SHALL be read like a signed-in user: `job_grade` `admin` or `manager` gives that role and any other grade is an employee, and `department` is used only when it is one of `hr`, `finance`, `sales`, `marketing`, `it`. The default stages SHALL follow the existing default approval chain rule using these entries. Names shown for applicants, approvers and history actors SHALL use the names in the request response, and SHALL fall back to the directory, then to 未知使用者. When the directory cannot be loaded, the add stage dialog SHALL show 無法載入人員名單 with a 重新載入 button and no default stages SHALL be added. The directory SHALL be loaded again, keeping the current list shown while loading and when that load fails, when the backend answers `INVALID_APPROVER`, and when the form or the add stage dialog is opened more than 5 minutes after the directory was last loaded.

#### Scenario: Default stages from the directory

- **WHEN** a sales employee chooses 採購申請 and the directory contains the sales manager 8 and the finance manager 5
- **THEN** the form proposes 部門主管 with approver 8 and 財務審核 with approver 5

#### Scenario: The directory after a disabled approver

- **WHEN** submit answers 400 `INVALID_APPROVER` because approver 8 was disabled
- **THEN** the directory is loaded again and approver 8 is no longer offered in the add stage dialog

#### Scenario: Name of a disabled actor

- **WHEN** a history entry's actor is no longer in the directory because the account was disabled
- **THEN** the timeline shows the `actor_name` from the request response


<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/store/directory.ts
  - src/features/approvals/api/approvalsApi.ts
  - src/features/approvals/domain/defaultChain.ts
  - src/features/approvals/components/AddStageDialog.tsx
  - src/features/approvals/pages/RequestFormPage.tsx
  - src/features/approvals/format.ts
  - src/features/approvals/store/personNames.ts
tests:
  - src/features/approvals/store/directory.test.ts
  - src/features/approvals/pages/backendForm.dom.test.tsx
  - src/features/approvals/api/approvalsApi.test.ts
  - src/features/approvals/domain/defaultChain.test.ts
-->

---
### Requirement: Pending count in backend mode

In backend mode the sidebar dot for 文件簽核 SHALL show `count` from `GET /api/approvals/pending-count`. The count SHALL be loaded when the user signs in, when the browser tab becomes visible after being hidden, and after each approve, return, reject or withdraw. When the count cannot be loaded, the sidebar SHALL keep the last loaded count, or show no dot when none was loaded.

#### Scenario: Count after approving

- **WHEN** the user has 3 requests to review and approves one
- **THEN** the pending count is reloaded and the sidebar shows 2

<!-- @trace
source: approvals-api
updated: 2026-12-31
code:
  - src/features/approvals/store/pendingCount.ts
  - src/features/approvals/store/hooks.ts
  - src/features/approvals/module.tsx
  - src/features/approvals/api/approvalsApi.ts
tests:
  - src/features/approvals/store/pendingCount.test.ts
  - src/features/approvals/store/pendingCountHook.dom.test.tsx
-->

---
### Requirement: Review notifications in the bell

The approvals module SHALL register display functions for the backend notification types `approval_returned` and `approval_rejected` through `featureModule.notificationTypes`. The title SHALL be `<actor name> 退回了你的申請「<title>」` for `approval_returned` and `<actor name> 駁回了你的申請「<title>」` for `approval_rejected`, where the actor name is 「有人」 when the notification has no actor. The detail SHALL be `文件簽核｜<data.number>` when `data.number` is a non-empty string and 「文件簽核」 otherwise. The message SHALL be `退回意見：<data.comment>` for `approval_returned` and `駁回原因：<data.comment>` for `approval_rejected` when `data.comment` is a non-empty string after trimming, and SHALL be omitted otherwise. Demo mode SHALL keep showing no approval notifications in the bell.

#### Scenario: Returned and rejected notification text

- **WHEN** the bell receives an `approval_returned` or `approval_rejected` notification
- **THEN** it shows the title, detail and message built from the actor, `title`, `data.number` and `data.comment`

##### Example: notification values

| type | actor | title | data.number | data.comment | Shown title | Shown detail | Shown message |
| ---- | ----- | ----- | ----------- | ------------ | ----------- | ------------ | ------------- |
| approval_returned | 林雅婷 | 出差申請 | SF-20261231-001 | 請補附件 | 林雅婷 退回了你的申請「出差申請」 | 文件簽核｜SF-20261231-001 | 退回意見：請補附件 |
| approval_rejected | 林雅婷 | 出差申請 | SF-20261231-001 | 預算不足 | 林雅婷 駁回了你的申請「出差申請」 | 文件簽核｜SF-20261231-001 | 駁回原因：預算不足 |
| approval_returned | none | 出差申請 | SF-20261231-001 | 請補附件 | 有人 退回了你的申請「出差申請」 | 文件簽核｜SF-20261231-001 | 退回意見：請補附件 |
| approval_rejected | 林雅婷 | 出差申請 | missing | blank | 林雅婷 駁回了你的申請「出差申請」 | 文件簽核 | none |

<!-- @trace
source: approvals-notification-types
updated: 2027-01-02
code:
  - src/features/approvals/module.tsx
  - src/features/approvals/notifications.ts
tests:
  - src/features/approvals/notifications.test.ts
-->