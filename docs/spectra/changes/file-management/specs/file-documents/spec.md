## Purpose

File documents covers documents written inside the app from templates (DOCS), the preview dialog for any file, downloading (including Word and PDF for DOCS), and printing through the browser's built-in print dialog.

## ADDED Requirements

### Requirement: Create a document from a template

`/files/new-document` step 1 「步驟 1／2 選擇文件模板」 SHALL offer four template cards — 空白文件 「從空白頁開始撰寫」, 會議記錄 「時間、出席、討論、決議」, 工作報告 「進度、成果、問題、計畫」, 公告通知 「標題、對象、內容、聯絡人」 — exactly one selected at a time, plus a 存放位置 select defaulting to the location the user came from. Step 2 「填寫文件｜<template>」 SHALL require 主題名稱 and 日期 and offer a 內文 text area prefilled with the template outline (empty for 空白文件), with 「存放位置：<location>」 shown beside the buttons. 「儲存」 SHALL create a `doc` item named after 主題名稱 with extension `.docx`, category equal to the template name (空白文件 → 文件), version v1.0, and the size of the UTF-8 body.

#### Scenario: Template outline

- **WHEN** the user picks 會議記錄 and continues
- **THEN** 內文 starts with 「會議時間：」 and contains 「出席人員：」, 「一、討論事項」 and 「二、決議事項」

#### Scenario: Saved

- **WHEN** the user saves 「11/25 產品週會會議記錄」 to the personal area
- **THEN** the 「文件已儲存」 dialog reads 「「11/25 產品週會會議記錄」已存至個人檔案區。」 and 「返回檔案管理頁」 shows the document in the personal area

#### Scenario: Save failure keeps the content

- **WHEN** writing localStorage fails on 儲存
- **THEN** the 「儲存失敗」 dialog says the content is kept, and 「重回填寫文件」 returns to the form with all fields unchanged

### Requirement: Edit a document

The 「編輯」 menu item SHALL exist only for `doc` items and open `/files/documents/<id>/edit`, the step 2 form prefilled with the saved values. Saving SHALL update the same item, bump the minor version (v1.0 → v1.1) and set 日期 to today. Opening the edit route for a non-document or an item the user may not edit SHALL show 「找不到此文件」 with a link back to `/files`.

#### Scenario: Version bump

- **WHEN** a document at v1.4 is edited and saved
- **THEN** its version becomes v1.5

### Requirement: Preview dialog

「預覽」 in the row menu SHALL open a 960px dialog titled with the full file name, showing 版本, 上傳日期, 上傳者, 大小, a preview area with 「第 i / n 頁」 paging, and 「列印」 and 「下載」 buttons. DOCS SHALL be split into pages of 20 lines with the title and date on page 1. Uploaded images and PDFs SHALL render from their stored content. Other uploaded formats SHALL show 「此格式無法預覽，請下載後開啟」. Demo items without content SHALL show a placeholder page and disable 下載 with the title 「示範資料，無實際檔案」.

Clicking a file name the user may open SHALL open `/files/preview/<id>` in a new browser tab, showing the same file information, preview area with paging, 「列印」 and 「下載」 as a full page; when the user may not open it, the 「權限不足」 dialog SHALL show in the current tab and no browser tab SHALL open. The preview page SHALL show 「找不到此檔案」 for a missing item or one the user may not open.

#### Scenario: File name opens a browser tab

- **WHEN** 王小明 clicks 「11/18 產品週會會議記錄.docx」
- **THEN** `window.open` is called once with `/files/preview/demo-u9-2` and a new browser tab target, and no dialog opens

#### Scenario: DOCS paging

- **WHEN** a document body has 45 lines
- **THEN** the preview shows 「第 1 / 3 頁」 and the next button moves to page 2

### Requirement: Download

「下載」 SHALL save the stored content with the item's full name. For DOCS the menu SHALL open a submenu 「Word (.docx)」 and 「PDF」: Word SHALL produce a valid `.docx` package containing the title, date and body paragraphs; PDF SHALL use the same browser print as 列印 (see Browser print) so the user can choose 「另存為 PDF」 in the browser dialog, and SHALL NOT show the 「下載完成」 dialog. On success the 「下載完成」 dialog SHALL read 「已將「<name>」（<size>）儲存至「下載」資料夾。」. When reading the content fails, the 「下載失敗」 dialog SHALL offer 「重新下載」.

#### Scenario: Word package

- **WHEN** the user downloads a DOCS item as Word
- **THEN** the file is a ZIP containing `[Content_Types].xml`, `_rels/.rels` and `word/document.xml`, and `word/document.xml` contains the document title

#### Scenario: Demo file

- **WHEN** the user opens the menu of a demo file without content
- **THEN** 下載 is disabled with the title 「示範資料，無實際檔案」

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
