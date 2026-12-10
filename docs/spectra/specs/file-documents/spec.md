# file-documents Specification

## Purpose

File documents covers documents written inside the app from templates (DOCS), the preview dialog for any file, downloading (including Word and PDF for DOCS), and printing through the browser's built-in print dialog.

## Requirements

### Requirement: Create a document from a template

`/files/new-document` step 1 「步驟 1／2 選擇文件模板」 SHALL offer four template cards — 空白文件 「從空白頁開始撰寫」, 會議記錄 「時間、出席、討論、決議」, 工作報告 「進度、成果、問題、計畫」, 公告通知 「標題、對象、內容、聯絡人」 — exactly one selected at a time, plus a 存放位置 select defaulting to the location the user came from. Step 2 「填寫文件｜<template>」 SHALL require 主題名稱 and 日期 and offer a 內文 text area prefilled with the template outline (empty for 空白文件), with 「存放位置：<location>」 shown beside the buttons. 「儲存」 SHALL create a `doc` item named after 主題名稱 with extension `.docx`, category equal to the template name (空白文件 → 文件), version v1.0, and the size of the UTF-8 body. The location chosen when entering step 2 SHALL be kept: if that folder no longer exists when saving (for example deleted in another tab), the document SHALL NOT be saved anywhere else; a 「存放位置已不存在」 dialog SHALL say the content is kept, and 「重新選擇存放位置」 SHALL return to step 1 with every field unchanged.

#### Scenario: Template outline

- **WHEN** the user picks 會議記錄 and continues
- **THEN** 內文 starts with 「會議時間：」 and contains 「出席人員：」, 「一、討論事項」 and 「二、決議事項」

#### Scenario: Saved

- **WHEN** the user saves 「11/25 產品週會會議記錄」 to the personal area
- **THEN** the 「文件已儲存」 dialog reads 「「11/25 產品週會會議記錄」已存至個人檔案區。」 and 「返回檔案管理頁」 shows the document in the personal area

#### Scenario: Save failure keeps the content

- **WHEN** writing the file list fails on 儲存
- **THEN** the 「儲存失敗」 dialog says the content is kept, and 「重回填寫文件」 returns to the form with all fields unchanged

#### Scenario: Chosen folder deleted before saving

- **WHEN** the user continues to step 2 with folder 會議資料 chosen, another tab deletes that folder, and the user presses 儲存
- **THEN** no document is created, the 「存放位置已不存在」 dialog is shown, and 「重新選擇存放位置」 returns to step 1 with the title and body kept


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
### Requirement: Edit a document

The 「編輯」 menu item SHALL exist only for `doc` items and open `/files/documents/<id>/edit`, the step 2 form prefilled with the saved values. Saving SHALL update the same item, bump the minor version (v1.0 → v1.1) and set 日期 to today. Saving SHALL first check, in the same write, that the document still has the version it had when editing started; if it was saved elsewhere in the meantime (for example another tab), nothing SHALL be written and a 「文件已被更新」 dialog SHALL offer 「繼續編輯」 (keep the form as is) and 「重新載入」 (replace the form with the latest saved values and continue from that version). Renaming does not change the version and SHALL NOT count as a conflict. Opening the edit route for a non-document or an item the user may not edit SHALL show 「找不到此文件」 with a link back to `/files`.

#### Scenario: Version bump

- **WHEN** a document at v1.4 is edited and saved
- **THEN** its version becomes v1.5

#### Scenario: Saved elsewhere while editing

- **WHEN** tabs A and B open the same document, A changes the body and saves, then B changes only the title and saves
- **THEN** B sees 「文件已被更新」, nothing is written, and A's body is kept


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
### Requirement: Preview dialog

「預覽」 in the row menu SHALL open a 960px dialog titled with the full file name, showing 版本, 上傳日期, 上傳者, 大小, a preview area with 「第 i / n 頁」 paging, and 「列印」 and 「下載」 buttons. DOCS SHALL be split into pages of 20 lines with the title and date on page 1; a page SHALL grow to show all of its text (title, date and 20 lines on page 1, or wrapped long lines) and SHALL NOT clip it. Uploaded images and PDFs SHALL render from their stored content. Other uploaded formats SHALL show 「此格式無法預覽，請下載後開啟」. Demo items without content SHALL show a placeholder page and disable 下載 with the title 「示範資料，無實際檔案」.


#### Scenario: DOCS paging

- **WHEN** a document body has 45 lines
- **THEN** the preview shows 「第 1 / 3 頁」 and the next button moves to page 2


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
### Requirement: Download

「下載」 SHALL save the stored content with the item's full name. For DOCS the menu SHALL open a submenu 「Word (.docx)」 and 「PDF」: Word SHALL produce a valid `.docx` package containing the title, date and body paragraphs; PDF SHALL use the same browser print as 列印 (see Browser print) so the user can choose 「另存為 PDF」 in the browser dialog, and SHALL NOT show the 「下載完成」 dialog. On success the 「下載完成」 dialog SHALL read 「已將「<name>」（<size>）儲存至「下載」資料夾。」. When reading the content fails, the 「下載失敗」 dialog SHALL offer 「重新下載」.

#### Scenario: Word package

- **WHEN** the user downloads a DOCS item as Word
- **THEN** the file is a ZIP containing `[Content_Types].xml`, `_rels/.rels` and `word/document.xml`, and `word/document.xml` contains the document title

#### Scenario: Demo file

- **WHEN** the user opens the menu of a demo file without content
- **THEN** 下載 is disabled with the title 「示範資料，無實際檔案」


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
### Requirement: Browser print

「列印」 (in the row menu and in the preview dialog) SHALL use the browser's built-in print: the module SHALL render the file's printable content into a print-only container and call `window.print()`, so printer, copies, page range, colour and orientation are chosen in the browser's own print dialog. While printing, a print stylesheet rendered by the files module (not `src/index.css`) SHALL hide everything except that container, and the container SHALL be removed after the `afterprint` event. The module SHALL NOT show its own 「列印設定」 or 「列印完成」 dialog. Printable content SHALL be: for DOCS, the title, date and the whole body (all pages); for uploaded images, the image; for uploaded PDFs, the PDF loaded in a hidden frame whose own print is invoked. Other formats and demo items without content SHALL have 列印 disabled with the title 「此格式無法列印，請下載後列印」 or 「示範資料，無實際檔案」 respectively.

#### Scenario: Print a document

- **WHEN** the user chooses 列印 on the DOCS item 「11/18 產品週會會議記錄.docx」
- **THEN** `window.print()` is called once while the print container holds the title 「11/18 產品週會會議記錄」 and the full body, and no module print dialog is shown

#### Scenario: Printable formats

- **WHEN** the row menu is opened for different items
- **THEN** 列印 is enabled or disabled per the table

##### Example: print availability

| Item | 列印 |
| --- | --- |
| DOCS (新增文件建立) | enabled, prints the document text |
| uploaded `.png` / `.jpg` | enabled, prints the image |
| uploaded `.pdf` | enabled, prints the PDF |
| uploaded `.xlsx` | disabled, title 「此格式無法列印，請下載後列印」 |
| demo item without content | disabled, title 「示範資料，無實際檔案」 |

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