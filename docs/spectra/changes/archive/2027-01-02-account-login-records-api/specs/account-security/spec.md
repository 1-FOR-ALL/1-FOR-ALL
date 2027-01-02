## MODIFIED Requirements

### Requirement: Login records

The page SHALL show a 登入紀錄 section labelled 顯示最近 7 筆 with a table of columns 登入時間, 裝置 / 瀏覽器, IP 位址 and 狀態. Without `VITE_API_BASE_URL` it SHALL list at most 7 records from the account module mock, newest first, with time shown as `YYYY/MM/DD HH:mm`. Status SHALL be shown as 成功 or 失敗, with 失敗 visually marked as an error. Because the demo records are fixed data shared by every account and actual sign-ins are not recorded, the section SHALL show the note 示範資料：以下為固定的範例紀錄，不會記錄實際登入。 in demo mode only.

#### Scenario: Marked as demo data

- **WHEN** `VITE_API_BASE_URL` is not set and any account opens the page
- **THEN** the 登入紀錄 section shows 示範資料：以下為固定的範例紀錄，不會記錄實際登入。

#### Scenario: Newest first

- **WHEN** the mock contains records at `2026-11-20 09:10`, `2026-11-24 09:12` and `2026-11-22 22:05`
- **THEN** the table lists them in the order 2026/11/24 09:12, 2026/11/22 22:05, 2026/11/20 09:10

#### Scenario: More than 7 records

- **WHEN** the mock contains 9 records for the user
- **THEN** only the 7 newest are shown

## ADDED Requirements

### Requirement: Backend mode login records

When `VITE_API_BASE_URL` is set, the 登入紀錄 section SHALL come from `GET /api/auth/me/login-records?limit=7` (1-FOR-ALL/F2E05_projectData#23) sent with the current sign-in token, and SHALL NOT show the demo data note. The table SHALL keep the columns, the `YYYY/MM/DD HH:mm` time format and the 成功 / 失敗 marking of demo mode.

- Records SHALL be listed in the order the backend returns them (newest first), at most 7.
- `logged_in_at` (UTC) SHALL be shown in local time; a value that cannot be parsed SHALL show `—`.
- 裝置 / 瀏覽器 SHALL be `<OS> / <browser>` derived from `user_agent`. OS SHALL be one of iPhone, iPad, Android, Windows, ChromeOS, macOS, Linux, checked in that order, else Unknown. Browser SHALL be one of Edge, Opera, Samsung Internet, Firefox, Chrome, Safari, checked in that order, else Unknown. When both are Unknown the cell SHALL show Unknown. A `null` or empty `user_agent` SHALL show `—`.
- A `null` or empty `ip` SHALL show `—`.
- `success: true` SHALL show 成功; any other value SHALL show 失敗.
- While the first request is pending the section SHALL show 正在讀取登入紀錄…. When it fails (connection lost, timeout, 5xx, or a response whose `data` is not an array) the section SHALL show 目前無法取得登入紀錄，請稍後再試 with a 重新讀取 button. A 403 response with code `PASSWORD_CHANGE_REQUIRED` SHALL show 請先變更密碼後再查看登入紀錄 without a 重新讀取 button. An empty array SHALL show 目前沒有登入紀錄. A 401 response SHALL leave the section unchanged, because the shared sign-in flow signs the user out.
- The records SHALL be fetched again when the tab becomes active again, after a password change in this tab, and when 重新讀取 is chosen. When fetching again fails after an earlier success, the section SHALL keep the earlier records and show 目前無法取得最新的登入紀錄，以下可能不是最新的 with a 重新讀取 button; a later successful fetch SHALL remove the notice. A cancelled request (a newer fetch started, or the page left) SHALL NOT overwrite the result of a newer one.

#### Scenario: Backend records

- **WHEN** the backend returns a successful record at `2026-12-31T01:12:00.000Z` from `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36` with IP `203.0.113.24`, followed by a failed record with `null` user agent and `null` IP
- **THEN** the first row shows the time in local time, Windows / Chrome, 203.0.113.24 and 成功; the second row shows — for 裝置 / 瀏覽器 and IP 位址 and 失敗; the demo data note is not shown

#### Scenario: Device label

- **WHEN** `user_agent` is an iPad Safari, an Android Samsung Internet, a Windows Edge, a macOS Firefox or an unrecognised string
- **THEN** the cell shows iPad / Safari, Android / Samsung Internet, Windows / Edge, macOS / Firefox or Unknown respectively

#### Scenario: No records yet

- **WHEN** the backend returns an empty array
- **THEN** the section shows 目前沒有登入紀錄

#### Scenario: Loading and failure

- **WHEN** the request is pending, and then fails with a connection error
- **THEN** the section shows 正在讀取登入紀錄…, then 目前無法取得登入紀錄，請稍後再試; choosing 重新讀取 sends the request again and shows the records when it succeeds

#### Scenario: Password change required

- **WHEN** the backend answers 403 with code `PASSWORD_CHANGE_REQUIRED`
- **THEN** the section shows 請先變更密碼後再查看登入紀錄 without a 重新讀取 button

#### Scenario: Refresh when returning to the tab

- **WHEN** the records were shown, the user switches to another tab and back, and the new request fails
- **THEN** a second request is sent, the earlier records stay, and 目前無法取得最新的登入紀錄，以下可能不是最新的 is shown with a 重新讀取 button

#### Scenario: Refresh after changing the password

- **WHEN** the section shows 請先變更密碼後再查看登入紀錄 and the password is then changed successfully in this tab
- **THEN** the records are fetched again and shown without leaving the page

#### Scenario: Sign-in expired

- **WHEN** the records were shown and fetching them again answers 401
- **THEN** the table stays as it was and no failure notice is shown

#### Scenario: Demo mode unchanged

- **WHEN** `VITE_API_BASE_URL` is not set
- **THEN** no request to `/api/auth/me/login-records` is sent and the section shows the mock records with the demo data note
