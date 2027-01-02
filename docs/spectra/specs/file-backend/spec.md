# file-backend Specification

## Purpose

Defines how the file management module reads and writes through the backend `/api/files` API when a backend URL is configured, so that files, folders and documents are shared between users and devices. Demo mode without a backend URL keeps the browser-only behavior.

## Requirements

### Requirement: Backend mode selection

When `VITE_API_BASE_URL` is set (`isApiEnabled()` returns true), the file management module SHALL read and write file areas only through the backend API and SHALL NOT read or write `eip.files.v1`, the IndexedDB database `eip-files-meta` or the IndexedDB database `eip-files`. When it is not set, the module SHALL send no request to the backend and SHALL behave as the existing file-browsing, file-upload, file-operations and file-documents requirements describe. Pages and the project page 「檔案」 tab SHALL use the same components in both modes.

#### Scenario: Demo mode sends no request

- **WHEN** `VITE_API_BASE_URL` is not set and the user opens `/files`, uploads a file and renames it
- **THEN** no request is sent to the backend and the items are stored in the browser as before

#### Scenario: Backend mode ignores demo data

- **WHEN** `VITE_API_BASE_URL` is set, `eip.files.v1` holds demo items, and the backend personal area of the user is empty
- **THEN** the personal file area shows no items


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Loading file areas from the backend

In backend mode the module SHALL load, for the signed-in user, the personal area, the department areas the user can enter (the own department; every department for an administrator) and the area of every project listed for the user, each with one `GET /api/files` request carrying `area` and, for department and project areas, `department_id` or `project_id`. When a page shows a project area that is not among the projects listed for the user, such as the 「檔案」 tab of an archived project (only administrators can see archived projects), the area of that project SHALL also be loaded the same way, and SHALL stay loaded until the signed-in user changes. Department ids SHALL be resolved from `GET /api/departments` by matching the lower-cased `name` to the frontend department code. The items of all loaded areas SHALL be merged into one list used by every page. Each area SHALL have a load status of loading, ready, failed or unavailable. An area that is loading SHALL show 「載入中…」; an area that failed SHALL show 「無法載入檔案資料」 with a 「重新載入」 button and SHALL keep previously loaded items. Areas SHALL be reloaded when the browser tab becomes visible again, when 「重新載入」 is pressed, and after a successful write of the current user that affects them.

#### Scenario: Areas loaded for an employee

- **WHEN** an employee of the sales department who is a member of projects 5 and 8 opens `/files`
- **THEN** requests are sent for `area=personal`, `area=department&department_id=<sales id>`, `area=project&project_id=5` and `area=project&project_id=8`, and the project cards show the item count of each project

#### Scenario: Failed area keeps old items

- **WHEN** the personal area was loaded with 3 items and the reload after the tab becomes visible fails
- **THEN** the 3 items remain, the personal area shows 「無法載入檔案資料」 and pressing 「重新載入」 sends the request again

#### Scenario: Files tab of an archived project

- **WHEN** an administrator opens 歷史專案, opens archived project 4 and selects its 「檔案」 tab
- **THEN** `GET /api/files?area=project&project_id=4` is sent and the tab shows the items of project 4 instead of staying at 「載入中…」


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Switching users clears loaded files

When the signed-in user changes, the module SHALL clear every loaded item, status and uploader name before loading the areas of the new user. A response to a request sent for the previous user SHALL be discarded. Every write (new folder, rename, copy, delete, new document, edit document, dispatch, upload) SHALL record the sign-in it started under (the user whose files are loaded and the current access token) and SHALL check it before each request and when each response arrives: after signing out, switching users or signing in again (also as the same user), it SHALL send no further request, SHALL NOT put the response into the list, record uploader names or reload any area, and SHALL show no message. An upload batch SHALL stop at that point and count the remaining files as not uploaded.

The loaded list SHALL be cleared as soon as the access token is removed or belongs to another user, also when no `/files` page is open. While the access token belongs to a user other than the one whose files are loaded, the module SHALL send no area request and every write SHALL stop before its first request. A read SHALL be discarded when the access token changes before its response arrives; when the new access token belongs to the same user, the loaded items SHALL be kept and every area still waiting for such a read, or whose response was discarded because the access token had already changed before this tab was notified, SHALL be read again with the new access token (a repeated notice with the same access token SHALL send nothing). Reloading when the tab becomes visible SHALL only happen while a page shows the file list; otherwise the module SHALL remember it and read every loaded area once when a page showing the file list opens again for the same user. Signing out or switching users SHALL forget these pending reads.

#### Scenario: Background reload after switching users off the files page

- **WHEN** user A opens `/files`, leaves for another module and signs out, user B signs in on the same tab and stays in another module, the tab becomes visible again, then user B signs out and user A signs in and opens `/files`
- **THEN** no area request is sent while user B is signed in, and user A's list and uploader names contain none of user B's personal files

#### Scenario: Read response after the access token changed

- **WHEN** the personal area request was sent with user A's access token, and user B signs in (or user A signs in again) before the response arrives
- **THEN** the response is discarded

#### Scenario: Signing in again as the same user during the first load

- **WHEN** user A opens `/files` and, before the personal area response arrives, user A signs in again in another tab
- **THEN** the personal area is read again with the new access token without switching tabs or pressing 「重新載入」, also when the old response arrives before this tab is notified of the new access token; the old response is discarded, the department area is not read again, and a failure of the new read shows 「重新載入」

#### Scenario: Returning to the files page after the tab was hidden

- **WHEN** user A leaves `/files`, the tab becomes visible again while user A is in another module, and a colleague has changed a department file
- **THEN** nothing is read until user A opens `/files` again, and then every loaded area is read once and the new list is shown

#### Scenario: Late response of the previous user

- **WHEN** user A opens `/files`, signs out before the personal area response arrives, and user B signs in
- **THEN** the late response for user A is discarded and only user B's items are shown

#### Scenario: Upload batch when the user changes

- **WHEN** user A uploads two files, and user B signs in on the same tab while the first request is pending, and that request then succeeds or fails
- **THEN** the second file is not sent and user B's list does not contain user A's file

#### Scenario: Late write response of the previous user

- **WHEN** user A creates a document, and user B signs in and opens `/files` before the response arrives
- **THEN** user B's list and uploader names contain nothing from that response and no area is reloaded for it


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Mapping backend items

Backend items SHALL be converted to `FileItem` as follows and marked with `remote: true`. A response with a missing or wrongly typed required field (`id`, `kind`, `name`, `ext`, `uploader_id`) SHALL be treated as a failed load with the message 「伺服器回應的格式不正確」.

#### Scenario: Field conversion

- **WHEN** an area response is converted
- **THEN** each field maps as in the table

##### Example: field conversion

| Backend value | FileItem value | Notes |
| --- | --- | --- |
| `id: "12"`, `parent_id: null` | `id: "12"`, `parentId: null` | |
| `kind: "doc"`, `ext: ""` | `kind: "doc"`, `ext: ".docx"` | documents always show `.docx` |
| `kind: "folder"`, `category: null`, `date: null`, `created_at: "2026-12-30T17:30:00Z"` | `category: "資料夾"`, `date: "2026-12-31"` | folder date in Asia/Taipei |
| `version: null`, `size: null` | `version: ""`, `size: 0` | |
| `uploader_id: "7"`, `uploader_name: "陳志豪"` | `uploaderId: 7`; uploader shown as 陳志豪 | |
| `mime_type: "application/pdf"` | `mimeType: "application/pdf"` | |
| `can_open: false`, `can_edit: false`, `can_dispatch: false` | kept with the item for Project area permissions from the backend | a missing flag counts as `true`; a flag that is present but not a boolean counts as `false` |

The area response fields `can_upload` and `can_create_folder` SHALL be kept with the loaded area for Project area permissions from the backend.


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Project area permissions from the backend

In backend mode, an action in a project area SHALL be allowed only when the existing permission rules allow it and the backend allows it: `can_open` of the item for preview, download, print and copy; `can_edit` of the item for rename, delete and edit; `can_dispatch` of the item for dispatch; `can_upload` of the area for upload, new document and copy; `can_create_folder` of the area for new folder. Entering a folder and viewing the list SHALL stay allowed. Until `can_upload` and `can_create_folder` of a project area have been read, upload, new document and new folder in it SHALL be denied with 「還沒讀到這個專案的檔案權限，請稍後再試」. The 存放位置 options of 上傳檔案 and 新增文件 SHALL list a project only when upload is allowed there; when it becomes denied while the form is open, saving SHALL send no request, keep the files and the filled-in content, and ask the user to choose another location. A denied action SHALL be shown disabled and no request SHALL be sent for it. This applies to the file management pages and to the row menu of the project page 「檔案」 tab; the 「上傳檔案」 and 「＋ 新增文件」 buttons of the project page 「檔案」 tab belong to the project management module and are handled by issue #153. Its reason SHALL be, in this order: 「只有專案成員可以使用這個專案的檔案」 when the user is an administrator who is not a member of the project; the reason of the existing rule when the existing rules deny it; 「專案已封存，檔案只能檢視；復原專案後才能異動。」 when the project is archived; 「您沒有權限執行此操作」 otherwise. Personal and department areas, and demo mode, SHALL keep the existing permission rules.

#### Scenario: Administrator who is not a project member

- **WHEN** an administrator who is not a member of project 4 opens its file area in 檔案管理 (`/files?area=project&project=4`), where the backend answers `can_upload: false`, `can_create_folder: false` and `can_open: false` for 報告.pdf
- **THEN** the list shows 報告.pdf; 預覽, 下載, 複製, 列印, 重新命名 and 刪除檔案 are disabled with 「只有專案成員可以使用這個專案的檔案」; 上傳檔案, 新增文件 and 新增資料夾 are disabled with the same reason; and no download, copy or upload request is sent

#### Scenario: Administrator enters a folder of a project

- **WHEN** an administrator who is not a member of project 4 clicks the folder 會議紀錄 in its file area
- **THEN** the folder opens and shows its items


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Project areas before the project backend is connected

In backend mode, a project whose id is not a decimal positive integer SHALL have the load status unavailable: no request SHALL be sent for it, its file area SHALL show 「專案尚未連接後端」, and upload, new folder and new document SHALL be disabled with that reason. Once project ids are numeric, the area SHALL load without further code changes.

#### Scenario: Demo project id

- **WHEN** backend mode is on and the project list still contains the project `website-refresh`
- **THEN** no `GET /api/files?area=project&project_id=website-refresh` request is sent and its file area shows 「專案尚未連接後端」


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Write actions call the backend

In backend mode, new folder, rename, delete, new document, edit document and dispatch SHALL call `POST /api/files/folders`, `PATCH /api/files/:id`, `DELETE /api/files/:id`, `POST /api/files/documents`, `PUT /api/files/documents/:id` and `POST /api/files/dispatch` respectively. Area-scoped requests SHALL carry `area` and `department_id` or `project_id`, and `parent_id` for the target folder. On success the list SHALL show the result at once from the response (the created or changed item, or the removed items gone), the existing success notices SHALL be shown, and the affected areas SHALL be reloaded in the background without delaying the notice; delete SHALL report the number of removed items counted from the loaded list. On failure the list SHALL stay unchanged and the message SHALL follow Backend error messages. Dispatch SHALL send `notify` as chosen and SHALL be blocked before sending, with 「一次最多派發 20 個檔案、200 位對象」, when more than 20 files or 200 recipients are selected. When dispatch fails because a source file no longer exists (404), only the areas of the selected source files SHALL be reloaded before the message is shown; other failures SHALL show the message without reloading.

#### Scenario: Rename conflict

- **WHEN** the user renames 報告.pdf to 計畫 and the backend answers 409 `NAME_TAKEN`
- **THEN** the rename dialog shows 「檔名已存在，請改用其他名稱」 and the list keeps 報告.pdf

#### Scenario: Result shown before the reload

- **WHEN** the user renames 報告.pdf to 計畫 and the backend answers with the renamed item while the area reload has not finished
- **THEN** the list shows 計畫.pdf right away and the area is still reloaded

#### Scenario: Delete a folder

- **WHEN** the user deletes a folder holding 2 files and the backend answers 204
- **THEN** the notice reports 3 removed items and the area is reloaded


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Backend error messages

Backend errors SHALL be shown with these messages; a 401 SHALL produce no file management message and is left to the sign-in handling.

#### Scenario: Error message mapping

- **WHEN** a backend request fails
- **THEN** the message follows the table

##### Example: error messages

| Backend response | Message |
| --- | --- |
| 409 `NAME_TAKEN` on a folder | 此位置已有同名資料夾，請改用其他名稱 |
| 409 `NAME_TAKEN` on a file or document | 檔名已存在，請改用其他名稱 |
| 404 `FOLDER_NOT_FOUND` | 存放位置的資料夾已不存在，請重新選擇存放位置 |
| 409 `PROJECT_ARCHIVED` | 專案已封存，檔案只能檢視；復原專案後才能異動。 |
| 409 `STALE_DATA` | 這份文件已在其他地方儲存了新版本 |
| 403 `NOT_ALLOWED` | 您沒有權限執行此操作 |
| 403 `FOLDER_NOT_DELETABLE` | 資料夾內有您無法刪除的項目，無法刪除整個資料夾 |
| 400 `FOLDER_NOT_COPYABLE` | 資料夾不能複製 |
| 400 `INVALID_RECIPIENT` | 部分對象已停用或不存在，請重新選擇派發對象 |
| 404 other, during dispatch | 部分檔案已不存在，請重新選取要派發的檔案 |
| 404 other | 找不到此項目，可能已被刪除 |
| 400 with field errors | 資料格式不正確：<field label>不符合規定，請檢查後再試 (資料格式不正確，請檢查後再試 for an unknown field) |
| status 0 (no connection, timeout, bad response) | 無法連線到伺服器，請稍後再試 |
| any other | 操作失敗，請稍後再試 |


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Uploading files to the backend

In backend mode each selected file SHALL be uploaded with its own `POST /api/files/upload` request, one after another in the order shown, with the target `area`, `department_id` or `project_id` and `parent_id` in the query string and the form fields `file`, `name`, `category`, `version` and `date`. A 409 `NAME_TAKEN` SHALL put the file in the conflicts list, any other failure SHALL put it in the failed list, and the upload result page SHALL offer retrying only the failed files as in demo mode. After all requests finish, the target areas SHALL be reloaded.

#### Scenario: One file fails

- **WHEN** three files are uploaded and the second request times out
- **THEN** the first and third files are listed as uploaded, the second is listed as failed with 「無法連線到伺服器，請稍後再試」, and retrying sends only the second file


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Document content on demand

In backend mode the document body SHALL be read with `GET /api/files/:id` only when the edit page, preview, Word download or print needs it, and SHALL be cached per item id and version. The edit page SHALL show 「載入中…」 while reading and 「無法載入文件」 with 「重新載入」 when reading fails. Saving SHALL send the version the editing started from; a 409 `STALE_DATA` SHALL show 「這份文件已在其他地方儲存了新版本」 and SHALL keep the form content. 「重新載入」 in that dialog SHALL read the latest body and version with `GET /api/files/:id` and SHALL replace the form and the version to save from only when that read succeeds; while reading, both buttons SHALL be disabled, 「重新載入」 SHALL show 「載入中…」 and pressing Esc SHALL NOT close the dialog; when the read fails, the dialog SHALL show 「無法載入最新內容，您填寫的內容仍保留，請稍後再按「重新載入」」 and keep the form. 「繼續編輯」 SHALL keep the typed content and the version. Because renaming does not change the version, the document title used by the edit page, preview, Word download and print SHALL be the current item name, not the name read with the cached body.

#### Scenario: Someone else saved first

- **WHEN** two users open the same document at v1.0, the first saves (v1.1) and the second then saves
- **THEN** the second user sees 「這份文件已在其他地方儲存了新版本」 and the typed content remains in the form

#### Scenario: Reloading after a conflict while the new body is still loading

- **WHEN** the list already shows v1.1 but the v1.1 body has not arrived, and the user presses 「重新載入」
- **THEN** the typed content stays until the body arrives, then the form shows the v1.1 body and the next save sends v1.1

#### Scenario: Renamed after the body was read

- **WHEN** the body of 週會 was read, the document is renamed to 週會紀錄 (version unchanged), and the user opens the edit page and saves
- **THEN** the title field shows 週會紀錄 and the save sends 週會紀錄 as the title


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Field limits checked before sending

Both modes SHALL check the backend limits before sending: a file, folder or document name longer than 100 characters SHALL show 「名稱最多 100 字」, a document body longer than 20,000 characters SHALL show 「內文最多 20,000 字」 under 內文, a date outside 1900-01-01 to 2100-12-31 SHALL show 「日期需介於 1900-01-01 到 2100-12-31」, and a version SHALL have 1–4 digits in each part (格式：v主版本.次版本（每段最多 4 位數），例：v1.0、v2.1).

#### Scenario: Body over the limit

- **WHEN** the user types 20,001 characters into 內文 and saves
- **THEN** 「內文最多 20,000 字」 is shown under 內文 and nothing is sent


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Download, preview and print in backend mode

In backend mode every download, preview and print of an uploaded file SHALL request a new short-lived URL with `GET /api/files/:id/download` and SHALL NOT store it. Download SHALL use `inline=false` and open the URL so the browser saves the file. Preview of images and PDFs SHALL use `inline=true` and show the URL directly; other formats keep 「無法預覽」. Printing an image SHALL show the `inline=true` URL in the print page. Printing a PDF SHALL read the URL into a Blob and print it; when the read fails it SHALL show 「無法直接列印，請下載後列印」. When requesting the URL fails, download and print SHALL show 「無法下載檔案，請稍後再試」 and preview SHALL show 「無法載入預覽」. Word download and print of documents SHALL keep being produced in the browser from the document body.

#### Scenario: Download after the URL expired

- **WHEN** the user previews a PDF, waits 10 minutes and presses 下載
- **THEN** a new download URL is requested and the file downloads


<!-- @trace
source: files-api
updated: 2026-12-31
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
-->

---
### Requirement: Dispatch recipients from the directory

In backend mode the dispatch people dialog SHALL list the active employees returned by `GET /api/directory`, excluding the current user, and SHALL show 「無法載入人員名單」 with 「重新載入」 when the request fails. Uploader names SHALL come from `uploader_name` in the area responses, then from the directory, and otherwise SHALL be 「未知使用者」. In backend mode the file module's `useNotifications` SHALL report no dispatch notifications; dispatch notifications SHALL appear in the notification bell only through the shared backend notifications, formatted as described in Dispatch notifications in backend mode.

#### Scenario: Directory unavailable

- **WHEN** the user opens the dispatch people dialog and `GET /api/directory` fails
- **THEN** the dialog shows 「無法載入人員名單」 and pressing 「重新載入」 requests the directory again


<!-- @trace
source: files-notification-types
updated: 2027-01-02
code:
  - src/features/files/domain/permissions.ts
  - src/features/files/domain/projects.ts
  - src/features/files/domain/types.ts
  - src/features/files/module.tsx
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/store/apiFileStore.ts
  - src/features/files/store/apiFiles.ts
  - src/features/files/store/fileStore.ts
  - src/features/files/store/hooks.ts
  - src/features/files/store/notifications.ts
tests:
  - src/features/files/domain/backendPermissions.test.ts
  - src/features/files/pages/archivedProjectFiles.dom.test.tsx
  - src/features/files/pages/projectPermissions.dom.test.tsx
  - src/features/files/store/apiFiles.test.ts
  - src/features/files/store/notifications.test.ts
-->

---
### Requirement: Dispatch notifications in backend mode

The file module SHALL register a display function for the backend notification type `file_dispatched` through `featureModule.notificationTypes`. The title SHALL be `<actor name> 派發了 <count> 個檔案給你`, where the actor name is 「有人」 when the notification has no actor and `count` is `data.count` when it is a positive integer and 1 otherwise. The detail SHALL be 「檔案管理｜個人檔案區」. The message SHALL be the notification `title` when `count` is 1, and `<title> 等 <count> 個檔案` when `count` is greater than 1.

#### Scenario: Dispatch notification text

- **WHEN** the bell receives a `file_dispatched` notification
- **THEN** it shows the title, detail and message built from the actor, `data.count` and `title`

##### Example: notification values

| actor | data.count | title | Shown title | Shown message |
| ----- | ---------- | ----- | ----------- | ------------- |
| 王小明 | 1 | 報告.pdf | 王小明 派發了 1 個檔案給你 | 報告.pdf |
| 王小明 | 3 | 報告.pdf | 王小明 派發了 3 個檔案給你 | 報告.pdf 等 3 個檔案 |
| none | 1 | 報告.pdf | 有人 派發了 1 個檔案給你 | 報告.pdf |
| 王小明 | missing | 報告.pdf | 王小明 派發了 1 個檔案給你 | 報告.pdf |
| 王小明 | 0 | 報告.pdf | 王小明 派發了 1 個檔案給你 | 報告.pdf |

#### Scenario: Backend mode reports no module dispatch notifications

- **WHEN** the backend is enabled and the current user has dispatched files in the personal area
- **THEN** `useFilesNotifications` returns an empty list, so each dispatch appears in the bell only once

<!-- @trace
source: files-notification-types
updated: 2027-01-02
code:
  - src/features/files/module.tsx
  - src/features/files/store/notifications.ts
tests:
  - src/features/files/store/notifications.test.ts
-->