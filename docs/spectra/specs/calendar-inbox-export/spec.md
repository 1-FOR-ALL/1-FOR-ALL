# calendar-inbox-export Specification

## Purpose

Provide durable calendar read status and complete range previews.

## Requirements

### Requirement: Invitation reads
The calendar SHALL read authorized unread event notifications and acknowledge only opened events.

#### Scenario: Paginated inbox
- **WHEN** the first page contains 100 unread notifications including unrelated types
- **THEN** the calendar SHALL use the last ID as the next cursor and group only authorized unread calendar creation, addition and update notices by event

#### Scenario: Ended participation
- **WHEN** a removal or cancellation follows an invitation, even on another page or after the notice was read
- **THEN** earlier notices for that event SHALL NOT count and a newer invitation SHALL remain eligible

#### Scenario: Sidebar on login
- **WHEN** the signed-in user starts outside the calendar or refocuses the window after leaving it
- **THEN** the sidebar SHALL refresh the number of distinct unread calendar events

#### Scenario: Details before notifications
- **WHEN** the user opens details during an active notification request
- **THEN** only unread invitations for that event from that request SHALL be acknowledged once, ignoring aborted queries and later updates

#### Scenario: Overlapping acknowledgements
- **WHEN** the first acknowledgement succeeds during a refresh after a second event was opened
- **THEN** the calendar SHALL acknowledge both events once and ignore stale copies of acknowledged notices

#### Scenario: Bounded notification history
- **WHEN** the unread query finishes
- **THEN** the calendar SHALL skip history for an empty inbox or scan only removals and cancellations down to the oldest unread invitation

#### Scenario: Replacement query
- **WHEN** focus or date navigation replaces a pending query after an event is opened
- **THEN** the latest query for the same account SHALL acknowledge the opened event once and ignore the aborted response

#### Scenario: Open before the first successful notification query
- **WHEN** the user opens an event before the first successful notification query for the current account
- **THEN** the calendar SHALL use the first successful response to acknowledge only that event's eligible unread notices, including updates received after opening that cannot be distinguished from earlier notices
- **AND** unrelated notices SHALL remain unread

#### Scenario: Later update
- **WHEN** the user has already received a notification list for the current account, opens an event during a refresh and receives a new update afterwards
- **THEN** the calendar SHALL acknowledge only IDs known at opening that remain eligible after refresh or retry and keep later updates unread until reopened

#### Scenario: Open after initial failure
- **WHEN** the first notification query fails and the user opens an event before retrying
- **THEN** the first successful retry SHALL acknowledge that event's eligible notices once, clear the load error and leave unrelated notices unread

#### Scenario: Open invitation
- **WHEN** an invitee opens an event with multiple unread invitations
- **THEN** only those notifications are acknowledged and failed acknowledgements remain unread

##### Example: Invitation and update

| Input | Expected result |
| --- | --- |
| Open event 48 with notices 1 and 2, event 49 has notice 3 | Only notices 1 and 2 become read |


<!-- @trace
source: calendar-api-invitations-export
updated: 2027-01-02
code:
  - docs/spectra/changes/archive/2027-01-02-calendar-api-invitations-export/specs/calendar-inbox-export/spec.md
  - src/features/calendar/CalendarPage.tsx
  - src/features/calendar/CalendarProvider.tsx
  - src/features/calendar/calendarApi.ts
  - src/features/calendar/calendarEventsContext.ts
  - src/features/calendar/components/CalendarExport.tsx
  - src/features/calendar/useRemoteInvitations.ts
tests:
  - src/features/calendar/CalendarRoute.dom.test.tsx
  - src/features/calendar/calendarInbox.test.ts
  - src/features/calendar/calendarRemote.dom.test.tsx
  - src/features/calendar/calendarRules.dom.test.tsx
-->

---
### Requirement: Complete range preview
The export SHALL query the selected dates before printing.

#### Scenario: Range limit
- **WHEN** the selected dates are within 2000-01-01 through 2100-12-31 and differ by more than 366 days
- **THEN** the calendar SHALL request a shorter interval without fetching or printing events

#### Scenario: Filtered export
- **WHEN** a user requests a range outside the current screen
- **THEN** only matching events returned for that range appear and a failed request allows retry without a partial preview and an empty result shows an empty state

##### Example: Separate months

| Input | Expected result |
| --- | --- |
| May view, June 1 to June 30, all scopes | June 4 appears and May 1 is absent |

<!-- @trace
source: calendar-api-invitations-export
updated: 2027-01-02
code:
  - docs/spectra/changes/archive/2027-01-02-calendar-api-invitations-export/specs/calendar-inbox-export/spec.md
  - src/features/calendar/CalendarPage.tsx
  - src/features/calendar/CalendarProvider.tsx
  - src/features/calendar/calendarApi.ts
  - src/features/calendar/calendarEventsContext.ts
  - src/features/calendar/components/CalendarExport.tsx
  - src/features/calendar/useRemoteInvitations.ts
tests:
  - src/features/calendar/CalendarRoute.dom.test.tsx
  - src/features/calendar/calendarInbox.test.ts
  - src/features/calendar/calendarRemote.dom.test.tsx
  - src/features/calendar/calendarRules.dom.test.tsx
-->
