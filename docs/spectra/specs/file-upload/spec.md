# file-upload Specification

## Purpose

File upload lets a user add up to 10 files at a time to a file area in two steps: choose files, then fill in each file's information. File contents are kept in the browser (IndexedDB) so they can be downloaded again.

## Requirements

### Requirement: Choose files with size and count limits

Step 1 「步驟 1／2 選擇檔案」 at `/files/upload` SHALL accept files by drag-and-drop or the 「選擇檔案」 button, with the note 「不限檔案格式，單檔大小上限 50MB，一次最多 10 個檔案」. Selected files SHALL be listed (name, size, remove button) 5 per page with 「已選 N 個檔案」. A file larger than 52,428,800 bytes SHALL NOT be added and SHALL show 「檔案過大，無法上傳：單檔上限 50MB，此檔案為 <size>。請壓縮或分割檔案後再重新選擇。」. When more than 10 files are selected, the page SHALL show 「已選擇 N 個檔案，超過一次最多 10 個的上限。請移除 M 個檔案後再繼續。」 and 「下一步」 SHALL be disabled until the count is 10 or fewer. 「下一步」 SHALL also be disabled with no files.

#### Scenario: Limits

- **WHEN** the user selects files
- **THEN** the result follows the table

##### Example: selection outcomes

| Selection | Result |
| --- | --- |
| 1 file of 12.4 MB | listed, 下一步 enabled |
| 1 file of 128 MB | not listed, 檔案過大 error with 「此檔案為 128MB」 |
| 12 files of 1 MB | listed, error 「請移除 2 個檔案後再繼續」, 下一步 disabled |
| 10 files of 1 MB | listed, 下一步 enabled |
| 0 files | 下一步 disabled |

#### Scenario: Remove a selected file

- **WHEN** the user clicks the remove button of one of 12 selected files twice on two files
- **THEN** 「已選 10 個檔案」 is shown, the error disappears and 下一步 is enabled


<!-- @trace
source: file-management
updated: 2026-12-07
code:
  - src/features/files/domain/listing.ts
  - src/features/files/pages/EditDocumentPage.tsx
  - src/features/files/components/MessageDialogs.tsx
  - src/features/files/components/FileDialogs.tsx
  - src/features/files/domain/availability.ts
  - src/features/files/domain/types.ts
  - src/features/files/components/DispatchPeopleDialog.tsx
  - src/features/files/store/upload.ts
  - src/features/files/components/UploadCard.tsx
  - src/features/files/FilesLayout.tsx
  - src/features/files/store/fileStore.ts
  - src/features/files/components/NewFolderDialog.tsx
  - src/features/files/store/download.ts
  - src/features/files/domain/demoData.ts
  - src/features/files/domain/locations.ts
  - src/features/files/domain/docs.ts
  - src/features/files/tabs/openTabs.ts
  - src/features/files/domain/docx.ts
  - src/features/files/components/PreviewDialog.tsx
  - src/features/files/components/FileTable.tsx
  - src/features/files/domain/messages.ts
  - src/features/files/components/Dropzone.tsx
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/components/DocumentForm.tsx
  - src/features/files/store/print.ts
  - src/features/files/components/Browsing.tsx
  - src/features/files/pages/DispatchPage.tsx
  - src/features/files/tabs/useFilesTabs.ts
  - src/features/files/routes.ts
  - src/features/files/store/actions.ts
  - src/features/files/childRoutes.tsx
  - src/features/files/domain/permissions.ts
  - src/features/files/components/TabDialog.tsx
  - src/features/files/domain/upload.ts
  - src/features/files/domain/menu.ts
  - src/features/files/module.tsx
  - src/features/files/components/ProjectCards.tsx
  - src/features/files/components/Breadcrumb.tsx
  - src/features/files/FilesTabsOutlet.tsx
  - src/features/files/domain/users.ts
  - src/features/files/store/blobStore.ts
  - src/features/files/store/hooks.ts
  - src/features/files/pages/ProjectLinkPage.tsx
  - src/features/files/pages/UploadPage.tsx
  - src/features/files/domain/format.ts
  - src/features/files/pages/NewDocumentPage.tsx
  - package.json
  - src/features/files/tabs/activeTab.ts
  - src/features/files/components/ui.tsx
  - src/features/files/tabs/topBarTabs.ts
  - src/features/files/components/RenameDialog.tsx
  - src/features/files/components/RowMenu.tsx
tests:
  - src/features/files/tabs/topBarTabs.test.ts
  - src/features/files/domain/docx.test.ts
  - src/features/files/store/actions.test.ts
  - src/features/files/domain/demoData.test.ts
  - src/features/files/pages/dispatch.dom.test.tsx
  - src/features/files/store/fileStore.test.ts
  - src/features/files/test/renderApp.tsx
  - src/features/files/store/blobStore.test.ts
  - src/features/files/pages/folders.dom.test.tsx
  - src/features/files/pages/reviewFixes2.dom.test.tsx
  - src/features/files/pages/documents.dom.test.tsx
  - src/features/files/store/upload.test.ts
  - src/features/files/domain/menu.test.ts
  - src/features/files/pages/home.render.test.tsx
  - src/features/files/pages/preview.dom.test.tsx
  - src/features/files/pages/reviewFixes.dom.test.tsx
  - src/features/files/domain/upload.test.ts
  - src/features/files/pages/upload.dom.test.tsx
  - src/features/files/pages/search.dom.test.tsx
  - src/features/files/domain/permissions.test.ts
  - src/features/files/pages/projectLink.dom.test.tsx
  - src/features/files/domain/format.test.ts
  - src/features/files/test/mountApp.tsx
  - src/features/files/pages/operations.dom.test.tsx
  - src/features/files/domain/listing.test.ts
  - src/features/files/domain/docs.test.ts
  - src/features/files/tabs/tabs.dom.test.tsx
-->

---
### Requirement: Fill in information per file

Step 2 「填寫文件資訊」 (「步驟 2／2」) SHALL show one card per file, 3 per page, titled 「檔案 i／N」 with the original name and size. Each card SHALL require 檔案名稱 (prefilled with the name without extension), 存放位置 (prefilled with the area and folder the user came from; options are the personal area, every project and, when the user may create there, the department area), 分類, 日期 (default today), and SHALL offer an optional 版本號. A filled-in 版本號 SHALL match `v<major>.<minor>`; an empty 版本號 SHALL be accepted and shown as 「—」 in the table and show the hint 「格式：v主版本.次版本，例：v1.0、v2.1」. A name that already exists (same name and extension) in the chosen location SHALL be rejected with 「檔名已存在，請改用其他名稱」. Pressing 「上傳」 with any invalid card SHALL show the field errors and move to the first page containing an error. 「上一步」 SHALL return to step 1 keeping the selection.

#### Scenario: Version format

- **WHEN** the user enters a version
- **THEN** validation follows the table

##### Example: version values

| Input | Valid |
| --- | --- |
| (empty) | yes |
| v1.0 | yes |
| v12.3 | yes |
| 1.0 | no |
| v1 | no |
| v1.0.2 | no |

#### Scenario: Missing required field

- **WHEN** card 5 of 10 has an empty 分類 and the user presses 上傳 while on page 1
- **THEN** page 2 is shown and card 5 displays the 分類 error


<!-- @trace
source: file-management
updated: 2026-12-07
code:
  - src/features/files/domain/listing.ts
  - src/features/files/pages/EditDocumentPage.tsx
  - src/features/files/components/MessageDialogs.tsx
  - src/features/files/components/FileDialogs.tsx
  - src/features/files/domain/availability.ts
  - src/features/files/domain/types.ts
  - src/features/files/components/DispatchPeopleDialog.tsx
  - src/features/files/store/upload.ts
  - src/features/files/components/UploadCard.tsx
  - src/features/files/FilesLayout.tsx
  - src/features/files/store/fileStore.ts
  - src/features/files/components/NewFolderDialog.tsx
  - src/features/files/store/download.ts
  - src/features/files/domain/demoData.ts
  - src/features/files/domain/locations.ts
  - src/features/files/domain/docs.ts
  - src/features/files/tabs/openTabs.ts
  - src/features/files/domain/docx.ts
  - src/features/files/components/PreviewDialog.tsx
  - src/features/files/components/FileTable.tsx
  - src/features/files/domain/messages.ts
  - src/features/files/components/Dropzone.tsx
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/components/DocumentForm.tsx
  - src/features/files/store/print.ts
  - src/features/files/components/Browsing.tsx
  - src/features/files/pages/DispatchPage.tsx
  - src/features/files/tabs/useFilesTabs.ts
  - src/features/files/routes.ts
  - src/features/files/store/actions.ts
  - src/features/files/childRoutes.tsx
  - src/features/files/domain/permissions.ts
  - src/features/files/components/TabDialog.tsx
  - src/features/files/domain/upload.ts
  - src/features/files/domain/menu.ts
  - src/features/files/module.tsx
  - src/features/files/components/ProjectCards.tsx
  - src/features/files/components/Breadcrumb.tsx
  - src/features/files/FilesTabsOutlet.tsx
  - src/features/files/domain/users.ts
  - src/features/files/store/blobStore.ts
  - src/features/files/store/hooks.ts
  - src/features/files/pages/ProjectLinkPage.tsx
  - src/features/files/pages/UploadPage.tsx
  - src/features/files/domain/format.ts
  - src/features/files/pages/NewDocumentPage.tsx
  - package.json
  - src/features/files/tabs/activeTab.ts
  - src/features/files/components/ui.tsx
  - src/features/files/tabs/topBarTabs.ts
  - src/features/files/components/RenameDialog.tsx
  - src/features/files/components/RowMenu.tsx
tests:
  - src/features/files/tabs/topBarTabs.test.ts
  - src/features/files/domain/docx.test.ts
  - src/features/files/store/actions.test.ts
  - src/features/files/domain/demoData.test.ts
  - src/features/files/pages/dispatch.dom.test.tsx
  - src/features/files/store/fileStore.test.ts
  - src/features/files/test/renderApp.tsx
  - src/features/files/store/blobStore.test.ts
  - src/features/files/pages/folders.dom.test.tsx
  - src/features/files/pages/reviewFixes2.dom.test.tsx
  - src/features/files/pages/documents.dom.test.tsx
  - src/features/files/store/upload.test.ts
  - src/features/files/domain/menu.test.ts
  - src/features/files/pages/home.render.test.tsx
  - src/features/files/pages/preview.dom.test.tsx
  - src/features/files/pages/reviewFixes.dom.test.tsx
  - src/features/files/domain/upload.test.ts
  - src/features/files/pages/upload.dom.test.tsx
  - src/features/files/pages/search.dom.test.tsx
  - src/features/files/domain/permissions.test.ts
  - src/features/files/pages/projectLink.dom.test.tsx
  - src/features/files/domain/format.test.ts
  - src/features/files/test/mountApp.tsx
  - src/features/files/pages/operations.dom.test.tsx
  - src/features/files/domain/listing.test.ts
  - src/features/files/domain/docs.test.ts
  - src/features/files/tabs/tabs.dom.test.tsx
-->

---
### Requirement: Upload result

On 「上傳」 every file's content SHALL be written to IndexedDB `eip-files` and its metadata saved. When all succeed, the 「上傳完成」 dialog SHALL read 「N 個檔案已上傳至<location>。」 with 「返回檔案列表」, which navigates to that location. When some writes fail, the 「上傳失敗」 dialog SHALL name each failed file and state how many succeeded; succeeded files SHALL be kept and 「重新上傳」 SHALL retry only the failed files.

#### Scenario: All succeed

- **WHEN** 10 files are uploaded to 專案檔案區／Q4 行銷活動
- **THEN** the dialog reads 「10 個檔案已上傳至專案檔案區／Q4 行銷活動。」 and the project table lists the 10 files

#### Scenario: Partial failure

- **WHEN** the IndexedDB write for 「團隊預算追蹤.xlsx」 fails and 9 others succeed
- **THEN** the dialog names 「團隊預算追蹤.xlsx」 and says the other 9 were uploaded, and retry uploads only that file

#### Scenario: Downloaded content equals the original

- **WHEN** an uploaded file is downloaded
- **THEN** the downloaded bytes equal the uploaded bytes

<!-- @trace
source: file-management
updated: 2026-12-07
code:
  - src/features/files/domain/listing.ts
  - src/features/files/pages/EditDocumentPage.tsx
  - src/features/files/components/MessageDialogs.tsx
  - src/features/files/components/FileDialogs.tsx
  - src/features/files/domain/availability.ts
  - src/features/files/domain/types.ts
  - src/features/files/components/DispatchPeopleDialog.tsx
  - src/features/files/store/upload.ts
  - src/features/files/components/UploadCard.tsx
  - src/features/files/FilesLayout.tsx
  - src/features/files/store/fileStore.ts
  - src/features/files/components/NewFolderDialog.tsx
  - src/features/files/store/download.ts
  - src/features/files/domain/demoData.ts
  - src/features/files/domain/locations.ts
  - src/features/files/domain/docs.ts
  - src/features/files/tabs/openTabs.ts
  - src/features/files/domain/docx.ts
  - src/features/files/components/PreviewDialog.tsx
  - src/features/files/components/FileTable.tsx
  - src/features/files/domain/messages.ts
  - src/features/files/components/Dropzone.tsx
  - src/features/files/pages/FilesHomePage.tsx
  - src/features/files/components/DocumentForm.tsx
  - src/features/files/store/print.ts
  - src/features/files/components/Browsing.tsx
  - src/features/files/pages/DispatchPage.tsx
  - src/features/files/tabs/useFilesTabs.ts
  - src/features/files/routes.ts
  - src/features/files/store/actions.ts
  - src/features/files/childRoutes.tsx
  - src/features/files/domain/permissions.ts
  - src/features/files/components/TabDialog.tsx
  - src/features/files/domain/upload.ts
  - src/features/files/domain/menu.ts
  - src/features/files/module.tsx
  - src/features/files/components/ProjectCards.tsx
  - src/features/files/components/Breadcrumb.tsx
  - src/features/files/FilesTabsOutlet.tsx
  - src/features/files/domain/users.ts
  - src/features/files/store/blobStore.ts
  - src/features/files/store/hooks.ts
  - src/features/files/pages/ProjectLinkPage.tsx
  - src/features/files/pages/UploadPage.tsx
  - src/features/files/domain/format.ts
  - src/features/files/pages/NewDocumentPage.tsx
  - package.json
  - src/features/files/tabs/activeTab.ts
  - src/features/files/components/ui.tsx
  - src/features/files/tabs/topBarTabs.ts
  - src/features/files/components/RenameDialog.tsx
  - src/features/files/components/RowMenu.tsx
tests:
  - src/features/files/tabs/topBarTabs.test.ts
  - src/features/files/domain/docx.test.ts
  - src/features/files/store/actions.test.ts
  - src/features/files/domain/demoData.test.ts
  - src/features/files/pages/dispatch.dom.test.tsx
  - src/features/files/store/fileStore.test.ts
  - src/features/files/test/renderApp.tsx
  - src/features/files/store/blobStore.test.ts
  - src/features/files/pages/folders.dom.test.tsx
  - src/features/files/pages/reviewFixes2.dom.test.tsx
  - src/features/files/pages/documents.dom.test.tsx
  - src/features/files/store/upload.test.ts
  - src/features/files/domain/menu.test.ts
  - src/features/files/pages/home.render.test.tsx
  - src/features/files/pages/preview.dom.test.tsx
  - src/features/files/pages/reviewFixes.dom.test.tsx
  - src/features/files/domain/upload.test.ts
  - src/features/files/pages/upload.dom.test.tsx
  - src/features/files/pages/search.dom.test.tsx
  - src/features/files/domain/permissions.test.ts
  - src/features/files/pages/projectLink.dom.test.tsx
  - src/features/files/domain/format.test.ts
  - src/features/files/test/mountApp.tsx
  - src/features/files/pages/operations.dom.test.tsx
  - src/features/files/domain/listing.test.ts
  - src/features/files/domain/docs.test.ts
  - src/features/files/tabs/tabs.dom.test.tsx
-->