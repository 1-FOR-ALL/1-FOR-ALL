## Purpose

Defines how the file management module reads and writes through the backend `/api/files` API when a backend URL is configured, so that files, folders and documents are shared between users and devices. Demo mode without a backend URL keeps the browser-only behavior.

## ADDED Requirements

### Requirement: Backend mode selection

When `VITE_API_BASE_URL` is set (`isApiEnabled()` returns true), the file management module SHALL read and write file areas only through the backend API and SHALL NOT read or write `eip.files.v1`, the IndexedDB database `eip-files-meta` or the IndexedDB database `eip-files`. When it is not set, the module SHALL send no request to the backend and SHALL behave as the existing file-browsing, file-upload, file-operations and file-documents requirements describe. Pages and the project page 「檔案」 tab SHALL use the same components in both modes.

#### Scenario: Demo mode sends no request

- **WHEN** `VITE_API_BASE_URL` is not set and the user opens `/files`, uploads a file and renames it
- **THEN** no request is sent to the backend and the items are stored in the browser as before

#### Scenario: Backend mode ignores demo data

- **WHEN** `VITE_API_BASE_URL` is set, `eip.files.v1` holds demo items, and the backend personal area of the user is empty
- **THEN** the personal file area shows no items

### Requirement: Loading file areas from the backend

In backend mode the module SHALL load, for the signed-in user, the personal area, the department areas the user can enter (the own department; every department for an administrator) and the area of every project listed for the user, each with one `GET /api/files` request carrying `area` and, for department and project areas, `department_id` or `project_id`. Department ids SHALL be resolved from `GET /api/departments` by matching the lower-cased `name` to the frontend department code. The items of all loaded areas SHALL be merged into one list used by every page. Each area SHALL have a load status of loading, ready, failed or unavailable. An area that is loading SHALL show 「載入中…」; an area that failed SHALL show 「無法載入檔案資料」 with a 「重新載入」 button and SHALL keep previously loaded items. Areas SHALL be reloaded when the browser tab becomes visible again, when 「重新載入」 is pressed, and after a successful write of the current user that affects them.

#### Scenario: Areas loaded for an employee

- **WHEN** an employee of the sales department who is a member of projects 5 and 8 opens `/files`
- **THEN** requests are sent for `area=personal`, `area=department&department_id=<sales id>`, `area=project&project_id=5` and `area=project&project_id=8`, and the project cards show the item count of each project

#### Scenario: Failed area keeps old items

- **WHEN** the personal area was loaded with 3 items and the reload after the tab becomes visible fails
- **THEN** the 3 items remain, the personal area shows 「無法載入檔案資料」 and pressing 「重新載入」 sends the request again

### Requirement: Switching users clears loaded files

When the signed-in user changes, the module SHALL clear every loaded item, status and uploader name before loading the areas of the new user. A response to a request sent for the previous user SHALL be discarded.

#### Scenario: Late response of the previous user

- **WHEN** user A opens `/files`, signs out before the personal area response arrives, and user B signs in
- **THEN** the late response for user A is discarded and only user B's items are shown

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

### Requirement: Project areas before the project backend is connected

In backend mode, a project whose id is not a decimal positive integer SHALL have the load status unavailable: no request SHALL be sent for it, its file area SHALL show 「專案尚未連接後端」, and upload, new folder and new document SHALL be disabled with that reason. Once project ids are numeric, the area SHALL load without further code changes.

#### Scenario: Demo project id

- **WHEN** backend mode is on and the project list still contains the project `website-refresh`
- **THEN** no `GET /api/files?area=project&project_id=website-refresh` request is sent and its file area shows 「專案尚未連接後端」

### Requirement: Write actions call the backend

In backend mode, new folder, rename, delete, new document, edit document and dispatch SHALL call `POST /api/files/folders`, `PATCH /api/files/:id`, `DELETE /api/files/:id`, `POST /api/files/documents`, `PUT /api/files/documents/:id` and `POST /api/files/dispatch` respectively. Area-scoped requests SHALL carry `area` and `department_id` or `project_id`, and `parent_id` for the target folder. On success the list SHALL show the result at once from the response (the created or changed item, or the removed items gone), the existing success notices SHALL be shown, and the affected areas SHALL be reloaded in the background without delaying the notice; delete SHALL report the number of removed items counted from the loaded list. On failure the list SHALL stay unchanged and the message SHALL follow Backend error messages. Dispatch SHALL send `notify` as chosen and SHALL be blocked before sending, with 「一次最多派發 20 個檔案、200 位對象」, when more than 20 files or 200 recipients are selected.

#### Scenario: Rename conflict

- **WHEN** the user renames 報告.pdf to 計畫 and the backend answers 409 `NAME_TAKEN`
- **THEN** the rename dialog shows 「檔名已存在，請改用其他名稱」 and the list keeps 報告.pdf

#### Scenario: Result shown before the reload

- **WHEN** the user renames 報告.pdf to 計畫 and the backend answers with the renamed item while the area reload has not finished
- **THEN** the list shows 計畫.pdf right away and the area is still reloaded

#### Scenario: Delete a folder

- **WHEN** the user deletes a folder holding 2 files and the backend answers 204
- **THEN** the notice reports 3 removed items and the area is reloaded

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
| 400 with field errors | 資料格式不正確：<first field message> |
| status 0 (no connection, timeout, bad response) | 無法連線到伺服器，請稍後再試 |
| any other | 操作失敗，請稍後再試 |

### Requirement: Uploading files to the backend

In backend mode each selected file SHALL be uploaded with its own `POST /api/files/upload` request, one after another in the order shown, with the target `area`, `department_id` or `project_id` and `parent_id` in the query string and the form fields `file`, `name`, `category`, `version` and `date`. A 409 `NAME_TAKEN` SHALL put the file in the conflicts list, any other failure SHALL put it in the failed list, and the upload result page SHALL offer retrying only the failed files as in demo mode. After all requests finish, the target areas SHALL be reloaded.

#### Scenario: One file fails

- **WHEN** three files are uploaded and the second request times out
- **THEN** the first and third files are listed as uploaded, the second is listed as failed with 「無法連線到伺服器，請稍後再試」, and retrying sends only the second file

### Requirement: Document content on demand

In backend mode the document body SHALL be read with `GET /api/files/:id` only when the edit page, preview, Word download or print needs it, and SHALL be cached per item id and version. The edit page SHALL show 「載入中…」 while reading and 「無法載入文件」 with 「重新載入」 when reading fails. Saving SHALL send the version the editing started from; a 409 `STALE_DATA` SHALL show 「這份文件已在其他地方儲存了新版本」 and SHALL keep the form content.

#### Scenario: Someone else saved first

- **WHEN** two users open the same document at v1.0, the first saves (v1.1) and the second then saves
- **THEN** the second user sees 「這份文件已在其他地方儲存了新版本」 and the typed content remains in the form

### Requirement: Download, preview and print in backend mode

In backend mode every download, preview and print of an uploaded file SHALL request a new short-lived URL with `GET /api/files/:id/download` and SHALL NOT store it. Download SHALL use `inline=false` and open the URL so the browser saves the file. Preview of images and PDFs SHALL use `inline=true` and show the URL directly; other formats keep 「無法預覽」. Printing an image SHALL show the `inline=true` URL in the print page. Printing a PDF SHALL read the URL into a Blob and print it; when the read fails it SHALL show 「無法直接列印，請下載後列印」. When requesting the URL fails, download and print SHALL show 「無法下載檔案，請稍後再試」 and preview SHALL show 「無法載入預覽」. Word download and print of documents SHALL keep being produced in the browser from the document body.

#### Scenario: Download after the URL expired

- **WHEN** the user previews a PDF, waits 10 minutes and presses 下載
- **THEN** a new download URL is requested and the file downloads

### Requirement: Dispatch recipients from the directory

In backend mode the dispatch people dialog SHALL list the active employees returned by `GET /api/directory`, excluding the current user, and SHALL show 「無法載入人員名單」 with 「重新載入」 when the request fails. Uploader names SHALL come from `uploader_name` in the area responses, then from the directory, and otherwise SHALL be 「未知使用者」. The notification bell SHALL show no file dispatch notifications in backend mode.

#### Scenario: Directory unavailable

- **WHEN** the user opens the dispatch people dialog and `GET /api/directory` fails
- **THEN** the dialog shows 「無法載入人員名單」 and pressing 「重新載入」 requests the directory again
