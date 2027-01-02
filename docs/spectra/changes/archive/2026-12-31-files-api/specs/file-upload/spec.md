## MODIFIED Requirements

### Requirement: Choose files with size and count limits

Step 1 「步驟 1／2 選擇檔案」 at `/files/upload` SHALL accept files by drag-and-drop or the 「選擇檔案」 button, with the note 「不限檔案格式，單檔大小上限 50MB，一次最多 10 個檔案」. Selected files SHALL be listed (name, size, remove button) 5 per page with 「已選 N 個檔案」. A file larger than 52,428,800 bytes SHALL NOT be added and SHALL show 「檔案過大，無法上傳：單檔上限 50MB，此檔案為 <size>。請壓縮或分割檔案後再重新選擇。」. A dropped folder SHALL NOT be added and SHALL show 「「<folder name>」是資料夾，無法上傳。請選擇資料夾裡的檔案，或先壓縮成 .zip 再上傳。」, while files dropped together with it SHALL still be added. When more than 10 files are selected, the page SHALL show 「已選擇 N 個檔案，超過一次最多 10 個的上限。請移除 M 個檔案後再繼續。」 and 「下一步」 SHALL be disabled until the count is 10 or fewer. 「下一步」 SHALL also be disabled with no files.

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

#### Scenario: Dropped folder

- **WHEN** the user drops the folder 設計稿 together with the file 報告.pdf
- **THEN** 報告.pdf is listed, 設計稿 is not listed, and 「「設計稿」是資料夾，無法上傳。請選擇資料夾裡的檔案，或先壓縮成 .zip 再上傳。」 is shown
