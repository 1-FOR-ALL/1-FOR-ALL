# file-browsing Specification

## Purpose

File browsing is the 檔案管理 home at `/files`: three file areas (personal, project, department), project cards, folders, keyword search with category filter, pagination, and the permission rules that decide which actions each user can take. It replaces the shared "建置中" placeholder through the feature module registry.

## Requirements

### Requirement: Module registration and top-bar tabs

The files module SHALL register `/files` through `featureModule` in `src/features/files/module.tsx` and SHALL provide top-bar tabs only through `useTopBarTabs()`. The tab list SHALL always start with a non-closable 「檔案管理」 tab, followed by one closable tab per sub-page opened in this browser tab, in opening order; several sub-page tabs MAY be open at once (for example 上傳檔案 and two 編輯文件 tabs). The home page and every open sub-page SHALL stay mounted while only the selected tab is shown, so switching tabs SHALL keep search, page, selection and unsaved form input. Closing a tab SHALL unmount it; closing the selected tab SHALL navigate to the tab on its left (or `/files`). Open tabs SHALL be remembered in sessionStorage `eip.files.openTabs.v1`. Pages in a background tab SHALL NOT show dialogs or react to global keys.

#### Scenario: Home shows the module instead of the placeholder

- **WHEN** any role opens `/files`
- **THEN** the page shows the h1 「檔案管理」 and the content tabs, and does not show 「建置中」

#### Scenario: Unsaved input survives switching tabs

- **WHEN** the user types 「季度報告」 as 主題名稱 on 新增文件, selects the 「檔案管理」 tab and then selects the 「新增文件」 tab again
- **THEN** 主題名稱 still reads 「季度報告」

#### Scenario: Closing the selected tab

- **WHEN** the tabs are 檔案管理, 上傳檔案, 派發檔案 and the user closes the selected 「派發檔案」 tab
- **THEN** the app shows 上傳檔案 and the 派發檔案 page is unmounted

##### Example: tab labels per route

| Path | Tabs |
| --- | --- |
| `/files` | 檔案管理 |
| `/files/upload` | 檔案管理, 上傳檔案 (closable) |
| `/files/new-document` | 檔案管理, 新增文件 (closable) |
| `/files/documents/doc-1/edit` | 檔案管理, 編輯文件 (closable) |
| `/files/dispatch` | 檔案管理, 派發檔案 (closable) |
| `/files/projects/q4-campaign` | 檔案管理, Q4 行銷活動 (closable) |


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
### Requirement: Three file areas as content tabs

The home page SHALL show the shared `ContentTabs` with 「個人檔案區」, 「專案檔案區」 and the department area labelled with the current user's department name followed by 「檔案區」. For the admin (no department) the third tab SHALL read 「部門檔案區」 and SHALL first show one card per department (人資部, 財務部, 業務部, 行銷部, 資訊部, same layout as the project cards); clicking a card SHALL open that department's file table (`?area=department&dept=<department>`) with a breadcrumb back to the department list. The selected area SHALL be kept in the URL query parameter `area` (`personal`, `project`, `department`), defaulting to `personal`.

#### Scenario: Department tab label follows the current user

- **WHEN** 王小明 (業務部 employee) opens `/files`
- **THEN** the third tab reads 「業務部檔案區」

#### Scenario: Admin sees every department

- **WHEN** 張雅婷 (admin, no department) opens the 「部門檔案區」 tab and clicks the 「業務部」 card
- **THEN** five department cards were listed and the table now lists 業務部's files including 「2027_人事預算.xlsx」

#### Scenario: Personal area only lists the current user's items

- **WHEN** the current user switches from 王小明 to 林冠宇 on the personal area
- **THEN** the table lists 林冠宇's personal items and none of 王小明's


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
### Requirement: File table with pagination

Personal, department and project-folder areas SHALL list the items of the current folder in a table with columns 檔名, 分類, 版本, 日期, 大小, 操作; the department area SHALL add 上傳者 between 版本 and 日期. Folders SHALL be listed before files, each group ordered by date descending; folders show 「資料夾」 as category and 「—」 for version and size. The table SHALL show 10 rows per page with 「共 N 筆」 and the shared `Pagination`. An empty folder SHALL show the shared `EmptyState`.

#### Scenario: Sizes and ordering

- **WHEN** a folder contains files of 9,017,754 bytes dated 2026/11/20 and 319,488 bytes dated 2026/11/18 and one folder
- **THEN** rows are: the folder, then 「8.6 MB」 dated 2026/11/20, then 「312 KB」 dated 2026/11/18

##### Example: size formatting

| Bytes | Shown |
| --- | --- |
| 90,112 | 88 KB |
| 319,488 | 312 KB |
| 2,516,582 | 2.4 MB |
| 13,107,200 | 12.5 MB |

#### Scenario: Pagination

- **WHEN** the personal area has 15 items and the user clicks page 2
- **THEN** rows 11–15 are shown and the footer reads 「共 15 筆」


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
### Requirement: Project cards

The project area SHALL show one card per demo project (6 projects) with the project name, 「N 個檔案・更新 MM/DD」 and an arrow, followed by 「共 6 個專案」. Clicking a card SHALL open `/files/projects/<id>`, a waiting page for the project management link that shows the project name, 「此專案將連接專案管理，待專案管理完成後進行連接。」 and 「回到專案清單」. The project file table (`?area=project&project=<id>`) SHALL remain reachable from upload and new-document results, and the dispatch page's project cards SHALL still open that table.

#### Scenario: Card counts

- **WHEN** the project 「Q4 行銷活動」 contains 24 files, the latest dated 2026/11/24
- **THEN** its card reads 「24 個檔案・更新 11/24」

#### Scenario: Card goes to the project management waiting page

- **WHEN** the user clicks the 「Q4 行銷活動」 card on the home page
- **THEN** `/files/projects/q4-campaign` shows 「此專案將連接專案管理，待專案管理完成後進行連接。」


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
### Requirement: Folders

Users with permission SHALL create a folder in the current location through the 「新增資料夾」 dialog showing 「建立在：<area> / <path>」. The name SHALL be required and SHALL NOT equal (case-insensitive, trimmed) another folder in the same location. On success the dialog closes, the table shows the folder, and a notice 「已建立資料夾「<name>」。」 appears. Clicking a folder SHALL open it (`folder` query parameter) and show a breadcrumb from the area root. A `folder` parameter naming a folder outside the current area (for example a link left from another account) SHALL be treated as the area root, and creating a folder SHALL be refused with 「存放位置的資料夾已不存在，請重新選擇存放位置」 when the parent folder is not in that area.

#### Scenario: Duplicate folder name

- **WHEN** the user creates 「會議資料」 where a folder 「會議資料」 already exists
- **THEN** the field shows 「此位置已有同名資料夾，請改用其他名稱」 and nothing is created

#### Scenario: Nested folder

- **WHEN** the user opens folder 「2026 專案資料」 and creates 「Q1」
- **THEN** 「Q1」 is listed inside 「2026 專案資料」 and the breadcrumb reads 「個人檔案區 / 2026 專案資料」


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
### Requirement: Keyword search and category filter

The search box (placeholder 「搜尋檔名或關鍵字」) and the category select (「全部分類」 plus every category used in the area) SHALL work as follows: the keyword SHALL apply when the user presses 「搜尋」 or Enter, and choosing a category SHALL apply the filter immediately and return to page 1 without pressing 「搜尋」. Choosing 「全部分類」 with no keyword SHALL clear the search. Without a keyword the summary SHALL use the category name in place of the keyword. Matching SHALL be case-insensitive on the file name including extension, across the whole current area including sub-folders, and SHALL exclude folders. While a search is active the page SHALL show 「找到 N 筆符合「<keyword>」的檔案（<area name>）」 and 「清除搜尋」; with zero results it SHALL show 「查無符合「<keyword>」的檔案」 and the hint 「請確認關鍵字是否正確，或改用其他關鍵字、調整分類篩選。」.

#### Scenario: Search results

- **WHEN** the personal area holds 12 files whose names contain 「企劃」 and the user searches 「企劃」
- **THEN** the summary reads 「找到 12 筆符合「企劃」的檔案（個人檔案區）」

##### Example: matching rules

| Keyword | Category | File | Match |
| --- | --- | --- | --- |
| 企劃 | 全部分類 | Q4_行銷企劃_v2.pptx | yes |
| PPTX | 全部分類 | Q4_行銷企劃_v2.pptx | yes |
| 企劃 | 報表 | Q4_行銷企劃_v2.pptx (分類 企劃) | no |
| (empty) | 報表 | 團隊預算追蹤.xlsx (分類 報表) | yes |

#### Scenario: Category applies on selection

- **WHEN** the user chooses 「報表」 in the category select on the personal area without pressing 「搜尋」
- **THEN** the table lists only files of category 報表 and the summary reads 「找到 N 筆符合「報表」的檔案（個人檔案區）」

#### Scenario: Clear search

- **WHEN** the user clicks 「清除搜尋」
- **THEN** the keyword and category reset and the current folder's table returns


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
### Requirement: Permission rules

Every action SHALL be allowed or denied by one permission function of (user, item, area). Personal area: only the owner. Project area: everyone may open, upload, create folders and dispatch; only the uploader may rename, delete or edit. The admin SHALL be treated as the department manager of every department area. Department area: members may open and dispatch non-confidential items; confidential items may be opened only by the uploader and the department manager and dispatched only by the department manager; rename and delete only by the department manager or the uploader; creating folders only by the department manager. Denied menu items SHALL render disabled (ink-3, not clickable) with the denial reason as their hint. File names (files and DOCS) SHALL be plain text that cannot be clicked; every file action SHALL go through the 「⋯」 row menu. Folder names SHALL stay clickable to enter the folder. A non-manager in the department area SHALL see 「新增資料夾」 disabled with the hint 「僅負責人／主管可新增」.

#### Scenario: Permission matrix

- **WHEN** permissions are evaluated in the 業務部 area
- **THEN** results match the table

##### Example: department area

| User | Item | Rename/Delete | Open | Dispatch |
| --- | --- | --- | --- | --- |
| 陳志豪 (業務部 manager) | uploaded by 林冠宇 | yes | yes | yes |
| 王小明 (業務部 employee) | uploaded by 王小明 | yes | yes | yes |
| 王小明 | uploaded by 林冠宇 | no | yes | yes |
| 王小明 | confidential, uploaded by 林冠宇 | no | no | no |
| 林冠宇 | confidential, uploaded by 林冠宇 | yes | yes | no |

#### Scenario: A confidential file without permission

- **WHEN** 王小明 opens the 「⋯」 menu of the confidential 「2027_人事預算.xlsx」 uploaded by 陳志豪
- **THEN** 預覽, 下載 and 列印 are disabled with the reason 「部門機密檔案僅限上傳者與部門主管開啟」

#### Scenario: File names are not clickable

- **WHEN** the personal area lists 「11/18 產品週會會議記錄.docx」 and a folder 「會議資料」
- **THEN** the file name is not a button or link, and clicking the folder name enters the folder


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
### Requirement: Data persistence in the browser

File, folder and document metadata SHALL be stored in IndexedDB (database `eip-files-meta`) as `{ version: 1, items }` and SHALL survive a page reload. A copy SHALL be kept in localStorage under `eip.files.v1` so the page can render before IndexedDB has loaded; when IndexedDB holds no data, the copy (including data saved by earlier versions) or else the demo data SHALL be written to it. When the stored value is missing, unparsable or of another version, the demo data SHALL be loaded without throwing. Every change SHALL read the latest list, validate and write it back within one IndexedDB readwrite transaction, so changes saved at the same time in different browser tabs SHALL all be kept. After each successful write, other open tabs SHALL be told to reload the list through a `BroadcastChannel` named `eip-files`, so they update even when the localStorage copy cannot be written (for example when its quota is full); the `storage` event of the copy SHALL remain as a fallback.

#### Scenario: Corrupted storage

- **WHEN** `eip.files.v1` contains `not json` and the user opens `/files`
- **THEN** the demo data is shown and `eip.files.v1` is overwritten with valid data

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