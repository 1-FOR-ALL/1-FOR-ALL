## MODIFIED Requirements

### Requirement: Data persistence in the browser

This requirement SHALL apply only in demo mode, when `VITE_API_BASE_URL` is not set; in backend mode file data SHALL come from the backend as the file-backend capability describes. File, folder and document metadata SHALL be stored in IndexedDB (database `eip-files-meta`) as `{ version: 1, items }` and SHALL survive a page reload. A copy SHALL be kept in localStorage under `eip.files.v1` so the page can render before IndexedDB has loaded; when IndexedDB holds no data, the copy (including data saved by earlier versions) or else the demo data SHALL be written to it. When the stored value is missing, unparsable or of another version, the demo data SHALL be loaded without throwing. Every change SHALL read the latest list, validate and write it back within one IndexedDB readwrite transaction, so changes saved at the same time in different browser tabs SHALL all be kept. After each successful write, other open tabs SHALL be told to reload the list through a `BroadcastChannel` named `eip-files`, so they update even when the localStorage copy cannot be written (for example when its quota is full); the `storage` event of the copy SHALL remain as a fallback.

#### Scenario: Corrupted storage

- **WHEN** `eip.files.v1` contains `not json` and the user opens `/files`
- **THEN** the demo data is shown and `eip.files.v1` is overwritten with valid data

#### Scenario: Backend mode does not touch browser storage

- **WHEN** `VITE_API_BASE_URL` is set and `eip.files.v1` contains `not json`
- **THEN** opening `/files` leaves `eip.files.v1` unchanged and shows the items returned by the backend
