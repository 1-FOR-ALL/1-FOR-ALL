## Purpose

File operations covers the row action menu (⋯) and the actions that change items: rename, copy, delete, and dispatching files to colleagues' personal areas.

## ADDED Requirements

### Requirement: Row action menu

Each file row's 「⋯」 button SHALL open a menu with, in order: 編輯 (DOCS only), 預覽, 下載, 重新命名, 複製, 列印, a divider, and 刪除檔案 (warning colour with a trash icon). Folder rows SHALL offer only 重新命名 and 刪除資料夾. Items the user is not permitted to use SHALL be disabled. The menu SHALL close on Escape, on an outside click and after choosing an item, and SHALL be keyboard reachable (arrow keys move, Enter selects). The menu SHALL be rendered outside the table (attached to the page body and positioned next to its button) so that no table cell clips it; it SHALL open upward when there is not enough room below and close when the page scrolls or the window resizes.

#### Scenario: Menu is not clipped by the table

- **WHEN** the user clicks the 「⋯」 button of a row
- **THEN** the menu element is attached to the page body, outside every table cell, and lists all its items

#### Scenario: Restricted user

- **WHEN** 王小明 opens the menu of a 業務部 file uploaded by 林冠宇
- **THEN** 重新命名 and 刪除檔案 are disabled and 預覽, 下載, 複製, 列印 are enabled

### Requirement: Rename

The 「重新命名」 dialog SHALL show 「原檔名：<full name>」, a required 檔案名稱 field prefilled with the name without extension, the extension shown fixed beside it, and the hint 「副檔名不可修改」. A name equal to another item's name and extension in the same folder SHALL show 「檔名已存在，請改用其他名稱」. On 確定 the item is renamed and the notice 「已將檔名改為「<new full name>」。」 appears above the table.

#### Scenario: Duplicate name

- **WHEN** the user renames 「11/18 產品週會會議記錄.docx」 to 「年度企劃書_草稿」 and 「年度企劃書_草稿.docx」 exists in the same folder
- **THEN** the error is shown and nothing changes

### Requirement: Copy

「複製」 SHALL create a copy in the same folder named 「<name> (副本)<ext>」, or 「<name> (副本 2)<ext>」 and so on when taken, dated today and uploaded by the current user, sharing the stored content. The notice 「已建立副本「<copy name>」。」 SHALL appear and the total count SHALL increase by 1.

#### Scenario: Copy names

- **WHEN** a file is copied repeatedly
- **THEN** names follow the table

##### Example: copy naming

| Existing in folder | New copy |
| --- | --- |
| 報告.pdf | 報告 (副本).pdf |
| 報告.pdf, 報告 (副本).pdf | 報告 (副本 2).pdf |
| 報告.pdf, 報告 (副本).pdf, 報告 (副本 2).pdf | 報告 (副本 3).pdf |

### Requirement: Delete

「刪除檔案」 SHALL ask 「確定要刪除「<full name>」嗎？刪除後將無法復原。」 with 取消 and a danger 刪除 button. Deleting a folder SHALL state how many items inside will also be deleted. Because a folder is deleted with everything inside it, 「刪除資料夾」 SHALL be disabled, with a reason naming one blocking item, when the user may not delete the folder or any item inside it. After deletion the notice 「已刪除「<full name>」。」 appears and the count decreases. Stored content SHALL be removed only when no remaining item references it.

#### Scenario: Folder holding someone else's file

- **WHEN** 王小明 created folder 「我的資料夾」 in the 「Q4 行銷活動」 project area and 林冠宇 uploaded 「別人的檔案」 into it
- **THEN** 王小明's 「刪除資料夾」 is disabled with a reason containing 「別人的檔案」, and 林冠宇's file is kept

#### Scenario: Shared content survives

- **WHEN** a file and its copy share content and the original is deleted
- **THEN** the copy still downloads its content

### Requirement: Dispatch files to colleagues

「派發」 SHALL open `/files/dispatch` (「派發檔案」) showing the current area's table with a checkbox column (and a select-all checkbox), 「已選取 N 個檔案」, 取消 and 派發. Folders SHALL NOT be selectable. 派發 SHALL be disabled with no selection. If any selected file may not be dispatched by the user, a 「權限不足」 dialog SHALL read 「您沒有派發「<file>」的權限。」 and 「部門機密檔案僅限部門主管派發。」. Otherwise the 「選取派發人員」 dialog SHALL list the file names, a 部門 select (default the user's department), a 人員 name search, the department's users except the current user with their role, 「已選人員（N）」 chips that can be removed, a 「同時發送通知給派發對象」 checkbox (checked by default) and 「確認派發」 (disabled with no person). Confirming SHALL copy each file into every chosen person's personal area root, and the 「派發成功」 dialog SHALL read 「已將 N 個檔案派發給<names>（<department>）。」 followed by 「對方會收到通知，檔案會出現在對方的個人檔案區。」 when notification was checked, or only 「檔案會出現在對方的個人檔案區。」 when not.

#### Scenario: Dispatched file appears for the recipient

- **WHEN** 王小明 dispatches 2 files to 林冠宇 and the current user is switched to 林冠宇
- **THEN** 林冠宇's personal area lists both files with 王小明 as uploader

#### Scenario: Name clash in the recipient's area

- **WHEN** the recipient already has a file with the same name and extension
- **THEN** the dispatched copy is named with the copy rule (「<name> (副本)<ext>」)

#### Scenario: Confidential file

- **WHEN** 王小明 selects the confidential 「2027_人事預算.xlsx」 and presses 派發
- **THEN** the 「權限不足」 dialog is shown and no person dialog opens
