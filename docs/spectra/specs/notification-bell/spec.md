# notification-bell Specification

## Purpose

The sidebar notification bell shows the current user's most recent notifications from every module in one list. In demo mode the items come from module hooks and mock data; in backend mode they are read once from `GET /api/notifications`, so all modules share one list and one read state.

## Requirements

### Requirement: Demo mode bell content is unchanged

When the backend is not enabled, the bell SHALL merge the mock notifications with the items every module reports through `featureModule.useNotifications`, sort them by time with the newest first, and show only the newest 30. Opening the bell SHALL mark the shown items as read in memory only. The bell SHALL NOT send any request to `/api/notifications` in demo mode.

#### Scenario: Demo mode shows mock and module items without requests

- **WHEN** the backend is not enabled and a module reports two notifications
- **THEN** the bell list shows the mock notifications and the two module notifications sorted newest first, and no request is sent to `/api/notifications`


<!-- @trace
source: backend-notification-bell
updated: 2027-01-01
code:
  - docs/conventions/module-guide.md
  - src/app/featureModules.ts
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/backendNotifications.ts
  - src/components/sidebar/useBackendNotifications.ts
tests:
  - src/app/featureModules.test.ts
  - src/components/sidebar/NotificationBell.backend.dom.test.tsx
  - src/components/sidebar/backendNotifications.test.ts
  - src/components/sidebar/useBackendNotifications.dom.test.tsx
-->

---
### Requirement: Backend mode reads notifications once for all modules

When the backend is enabled, the bell SHALL read `GET /api/notifications?limit=30` for the signed-in user and SHALL show the backend notifications merged with the items modules report through `featureModule.useNotifications`, sorted by time with the newest first, limited to the newest 30. The bell SHALL NOT show the mock notifications in backend mode. A backend notification's time SHALL be its `created_at`. Items missing `id`, `type`, `title` or a valid `created_at` SHALL be skipped without hiding the other items.

#### Scenario: Backend notifications replace the mock

- **WHEN** the backend is enabled and `GET /api/notifications?limit=30` returns one notification of type `file_dispatched` titled `報告.pdf`
- **THEN** the bell list shows that notification and does not show any mock notification

#### Scenario: Module notifications still appear in backend mode

- **WHEN** the backend is enabled and a module's `useNotifications` reports one notification newer than every backend notification
- **THEN** that module notification is shown first in the bell list, followed by the backend notifications

#### Scenario: Malformed item is skipped

- **WHEN** the backend returns two items and one has no `created_at`
- **THEN** the bell list shows only the other item


<!-- @trace
source: backend-notification-bell
updated: 2027-01-01
code:
  - docs/conventions/module-guide.md
  - src/app/featureModules.ts
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/backendNotifications.ts
  - src/components/sidebar/useBackendNotifications.ts
tests:
  - src/app/featureModules.test.ts
  - src/components/sidebar/NotificationBell.backend.dom.test.tsx
  - src/components/sidebar/backendNotifications.test.ts
  - src/components/sidebar/useBackendNotifications.dom.test.tsx
-->

---
### Requirement: Modules register display text by notification type

A feature module SHALL be able to register `notificationTypes`, a map from a backend notification `type` to a function that returns the title, and optional detail and message, shown in the bell. The bell SHALL use the registered function for backend notifications of that type. When no module registers the type, or the function returns `null` or throws, the bell SHALL show the backend `title` as the title. When several modules register the same type, the module sorted later SHALL be used and a warning SHALL be logged in development mode.

#### Scenario: Registered type uses the module's text

- **WHEN** a module registers `file_dispatched` returning the title `王小明 派發了 1 個檔案給你` and the backend returns a `file_dispatched` notification
- **THEN** the bell shows `王小明 派發了 1 個檔案給你` for that notification

#### Scenario: Unregistered or failing type falls back to the backend title

- **WHEN** the backend returns a `calendar_added` notification titled `部門會議` and no module registers `calendar_added`, or the registered function throws
- **THEN** the bell shows `部門會議` as that notification's title


<!-- @trace
source: backend-notification-bell
updated: 2027-01-01
code:
  - docs/conventions/module-guide.md
  - src/app/featureModules.ts
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/backendNotifications.ts
  - src/components/sidebar/useBackendNotifications.ts
tests:
  - src/app/featureModules.test.ts
  - src/components/sidebar/NotificationBell.backend.dom.test.tsx
  - src/components/sidebar/backendNotifications.test.ts
  - src/components/sidebar/useBackendNotifications.dom.test.tsx
-->

---
### Requirement: Backend read state and red dot

In backend mode the read state of a backend notification SHALL come from its `is_read` field. The red dot SHALL be shown when any of the 30 shown items is unread. When the bell is opened and at least one shown backend notification is unread, the bell SHALL immediately treat those notifications as read on the page and SHALL send `PUT /api/notifications/read-all` once; when no shown backend notification is unread it SHALL NOT send it. After `read-all` succeeds or fails the bell SHALL read the list again, and the read state SHALL follow that result. When `read-all` fails, the bell SHALL first return only the notifications it marked read on that opening to unread, keeping notifications that were already read; when the following list read also fails the list SHALL stay shown with those notifications unread, so opening the bell again sends `read-all` again. When `read-all` succeeds and the following list read fails, the notifications SHALL stay read. A list read that started before `read-all` was sent SHALL NOT change the shown read state.

#### Scenario: Opening the bell marks backend notifications read

- **WHEN** the backend returns two notifications with `is_read` false and the user opens the bell
- **THEN** the red dot disappears, one `PUT /api/notifications/read-all` request is sent, and the list is read again

#### Scenario: Nothing unread sends no read-all

- **WHEN** every shown backend notification has `is_read` true and the user opens the bell
- **THEN** no `PUT /api/notifications/read-all` request is sent

#### Scenario: Failed read-all restores the backend state

- **WHEN** the user opens the bell, `read-all` fails, and the following list read returns the notifications still with `is_read` false
- **THEN** the red dot is shown again and no error message is shown

#### Scenario: read-all and the reload both fail

- **WHEN** one backend notification is read and another is unread, the user opens the bell, and both `read-all` and the following list read fail
- **THEN** the list stays shown, only the notification that was unread returns to unread, the red dot is shown again, and closing and opening the bell sends `read-all` once more

#### Scenario: read-all succeeds but the reload fails

- **WHEN** the user opens the bell, `read-all` succeeds, and the following list read fails
- **THEN** the notifications stay read and the red dot stays hidden

#### Scenario: Earlier read does not undo read-all

- **WHEN** a list read is in progress, the user opens the bell so `read-all` is sent, and the earlier read then returns the notifications with `is_read` false
- **THEN** that earlier response is ignored and the red dot stays off


<!-- @trace
source: backend-notification-bell
updated: 2027-01-01
code:
  - docs/conventions/module-guide.md
  - src/app/featureModules.ts
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/backendNotifications.ts
  - src/components/sidebar/useBackendNotifications.ts
tests:
  - src/app/featureModules.test.ts
  - src/components/sidebar/NotificationBell.backend.dom.test.tsx
  - src/components/sidebar/backendNotifications.test.ts
  - src/components/sidebar/useBackendNotifications.dom.test.tsx
-->

---
### Requirement: Backend notifications refresh timing

In backend mode the bell SHALL read the list when it mounts for a signed-in user, every 30 seconds while the page is visible, immediately when the page becomes visible again, and when the bell is opened. The timed read SHALL be skipped while the page is hidden. Starting a new read SHALL cancel the previous read in progress. When the signed-in user changes or the bell unmounts, requests in progress SHALL be cancelled and their responses SHALL NOT update the new user's list.

#### Scenario: Timed refresh only while visible

- **WHEN** the page is visible for 30 seconds after the first read, then hidden for 30 seconds
- **THEN** exactly one timed read happens during the visible 30 seconds and none while hidden

#### Scenario: Returning to the page refreshes

- **WHEN** the page becomes visible again after being hidden
- **THEN** the bell reads the list immediately

#### Scenario: Switching user discards the previous user's response

- **WHEN** a read for user A is in progress and the signed-in user changes to user B
- **THEN** the response for user A is not shown, and the bell reads the list for user B


<!-- @trace
source: backend-notification-bell
updated: 2027-01-01
code:
  - docs/conventions/module-guide.md
  - src/app/featureModules.ts
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/backendNotifications.ts
  - src/components/sidebar/useBackendNotifications.ts
tests:
  - src/app/featureModules.test.ts
  - src/components/sidebar/NotificationBell.backend.dom.test.tsx
  - src/components/sidebar/backendNotifications.test.ts
  - src/components/sidebar/useBackendNotifications.dom.test.tsx
-->

---
### Requirement: Backend read failure keeps the last list

In backend mode, when a list read fails or the response is not an array, the bell SHALL keep the last successfully read backend notifications. When no read has succeeded yet, the bell list SHALL show `目前讀不到通知，稍後會自動重試`. A later successful read SHALL replace the list and remove that message.

#### Scenario: Failure after success keeps the list

- **WHEN** the first read returns one notification and the next timed read fails with a server error
- **THEN** the bell still shows that notification

#### Scenario: First read fails

- **WHEN** the first read fails and the user opens the bell
- **THEN** the bell list shows `目前讀不到通知，稍後會自動重試`

<!-- @trace
source: backend-notification-bell
updated: 2027-01-01
code:
  - docs/conventions/module-guide.md
  - src/app/featureModules.ts
  - src/components/sidebar/NotificationBell.tsx
  - src/components/sidebar/backendNotifications.ts
  - src/components/sidebar/useBackendNotifications.ts
tests:
  - src/app/featureModules.test.ts
  - src/components/sidebar/NotificationBell.backend.dom.test.tsx
  - src/components/sidebar/backendNotifications.test.ts
  - src/components/sidebar/useBackendNotifications.dom.test.tsx
-->