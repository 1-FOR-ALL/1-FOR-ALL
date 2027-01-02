## MODIFIED Requirements

### Requirement: Dispatch recipients from the directory

In backend mode the dispatch people dialog SHALL list the active employees returned by `GET /api/directory`, excluding the current user, and SHALL show 「無法載入人員名單」 with 「重新載入」 when the request fails. Uploader names SHALL come from `uploader_name` in the area responses, then from the directory, and otherwise SHALL be 「未知使用者」. In backend mode the file module's `useNotifications` SHALL report no dispatch notifications; dispatch notifications SHALL appear in the notification bell only through the shared backend notifications, formatted as described in Dispatch notifications in backend mode.

#### Scenario: Directory unavailable

- **WHEN** the user opens the dispatch people dialog and `GET /api/directory` fails
- **THEN** the dialog shows 「無法載入人員名單」 and pressing 「重新載入」 requests the directory again

## ADDED Requirements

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
