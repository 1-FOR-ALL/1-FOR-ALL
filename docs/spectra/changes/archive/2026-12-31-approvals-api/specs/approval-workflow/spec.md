## MODIFIED Requirements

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
