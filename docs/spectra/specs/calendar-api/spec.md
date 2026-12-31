# calendar-api Specification

## Purpose

Provide authenticated calendar visibility and durable personal scheduling across home and calendar views.

## Requirements

### Requirement: Authorized calendar reads

The calendar SHALL use authenticated events on the home page and calendar when configured, retaining local demo behavior when unconfigured.

#### Scenario: Department visibility

- **WHEN** a creator invites one colleague and omits another ordinary colleague from the same department
- **THEN** the creator, invitee and administrator see the meeting on both surfaces when in range and the omitted colleague cannot see it

##### Example: Invite

| Input | Expected result |
| --- | --- |
| Alice invites Bob; same-name employee Bob B is omitted | Only invited Bob sees it among those colleagues |

#### Scenario: Private owner boundary

- **WHEN** an administrator queries another employee's personal event on home, calendar or by ID
- **THEN** neither the event nor its details are visible

##### Example: Privacy

| Input | Expected result |
| --- | --- |
| Admin queries personal ID 42 owned by Alice | No row on either page and no detail |

#### Scenario: Range coverage

- **WHEN** a user opens home directly or browses month, week and day views
- **THEN** each visible date including spillover cells shows overlapping events and expanded repeats once per occurrence, including the final all-day date

##### Example: Monthly

| Input | Expected result |
| --- | --- |
| Monthly from 2026-01-30 through 2026-05-31 | Fifth Friday skips February, March and April and occurs on 2026-05-29 |

#### Scenario: Stale response

- **WHEN** a previous account or earlier navigation returns late
- **THEN** its response cannot replace the current user's active range

##### Example: Switch

| Input | Expected result |
| --- | --- |
| Account B loads before account A returns | Only B data remains |

#### Scenario: Read failure

- **WHEN** an authenticated query fails
- **THEN** the affected view offers retry and shows no demo records or false empty result

##### Example: Retry

| Input | Expected result |
| --- | --- |
| GET fails with 500 | Show retry and no demo rows |

#### Scenario: Demo isolation

- **WHEN** the backend URL is absent
- **THEN** local calendar operations remain available without network requests

##### Example: Demo

| Input | Expected result |
| --- | --- |
| Backend URL blank | Local save sends zero requests |

#### Scenario: Day rollover

- **WHEN** home crosses company midnight or resumes on a different company date
- **THEN** it hides yesterday's rows, requests today once and ignores late results for yesterday

##### Example: Midnight

| Input | Expected result |
| --- | --- |
| Awake at midnight or restored after sleep from 05-01 to 05-02 | Only 05-02 data appears on home |

#### Scenario: Independent home and date queries

- **WHEN** the selected range excludes today and either read fails
- **THEN** only the failing view offers retry and empty hints stay hidden until a successful empty response

##### Example: Independent retry

| Input | Expected result |
| --- | --- |
| Taipei 2026-05-29 fails, 2026-05-20 succeeds | The meeting on 2026-05-20 opens and only home needs retry |
| 2026-05-20 fails, Taipei 2026-05-29 succeeds | Only the selected date retries and home retains its events |

#### Scenario: Company navigation

- **WHEN** a user initializes the API calendar or returns to today
- **THEN** the home link, default date, marker and action use the same company day while an explicit route date takes priority

##### Example: Taipei

| Input | Expected result |
| --- | --- |
| 2026-05-28T18:00:00Z in UTC | Home and Today select 2026-05-29 |
| 2026-05-29T16:00:00Z in UTC | Today selects 2026-05-30 |

#### Scenario: Department source

- **WHEN** an API department event includes names matching demo employees
- **THEN** the system SHALL use only its supplied department, localize known codes, preserve unknown labels and omit missing departments

##### Example: Namesakes

| Input | Expected result |
| --- | --- |
| hr | 人資部 |
| 研發部 | 研發部 |
| null | 部門 |

#### Scenario: Overlapping navigation

- **WHEN** a new range overlaps a previously loaded range in the same account
- **THEN** keep applicable events while loading and replace them on success without showing stale results after account changes

##### Example: Adjacent months

| Input | Expected result |
| --- | --- |
| January grid includes February 1 and February is pending | The February 1 event remains visible until the response arrives |


<!-- @trace
source: calendar-api-mvp
updated: 2026-12-31
code:
  - calendar-api-read/docs/spectra/changes/calendar-api-mvp/specs/calendar-api/spec.md
  - calendar-api-read/src/features/calendar/CalendarPage.tsx
  - calendar-api-read/src/features/calendar/CalendarProvider.tsx
  - calendar-api-read/src/features/calendar/calendar.ts
  - calendar-api-read/src/features/calendar/calendarApi.ts
  - calendar-api-read/src/features/calendar/calendarEventsContext.ts
  - calendar-api-read/src/features/calendar/components/CalendarEventDetail.tsx
  - calendar-api-read/src/features/calendar/components/CalendarEventForm.tsx
  - calendar-api-read/src/features/calendar/components/CalendarTimeline.tsx
  - calendar-api-read/src/features/calendar/utils/calendarDates.ts
  - calendar-api-read/src/features/home/HomePage.tsx
  - calendar-local-api/local-check.cjs
tests:
  - calendar-api-read/src/features/calendar/CalendarRoute.dom.test.tsx
  - calendar-api-read/src/features/calendar/calendarApi.test.ts
  - calendar-api-read/src/features/calendar/calendarRemote.dom.test.tsx
  - calendar-api-read/src/features/calendar/calendarReview.dom.test.tsx
  - calendar-api-read/src/features/home/entryPoints.dom.test.tsx
-->

---
### Requirement: Personal event persistence

The calendar SHALL enable API creation only for personal events and restrict updates and deletion to manageable personal events.

#### Scenario: Read-only boundaries

- **WHEN** a user opens a company or department event or an unmanaged event
- **THEN** only personal events with can_manage strictly true allow API edits and deletion, so these actions are unavailable even through direct navigation and API mode suppresses simulated unread indicators and arbitrary range export

##### Example: Scope

| Input | Expected result |
| --- | --- |
| Company event with can_manage true opened by URL | No edit or delete request |

#### Scenario: Save and remove

- **WHEN** the user creates a future personal event, changes its dates and deletes it
- **THEN** each confirmed result persists across reload and appears on both surfaces only while in their ranges

##### Example: Move

| Input | Expected result |
| --- | --- |
| Create ID 42 then move it from 05-01 to 05-02 and delete | Reload shows it on 05-02 after move and nowhere after deletion |

#### Scenario: Series action

- **WHEN** the user edits or deletes a repeated occurrence
- **THEN** the editor loads the original start even if past, allows updating the existing series with that start, explains the series scope before confirmation and targets the original series ID

##### Example: Series

| Input | Expected result |
| --- | --- |
| Edit 2026-05-29 occurrence of series 42 starting January 30 | PUT targets 42 with January 30 as unchanged start |

#### Scenario: Failed save

- **WHEN** a submission fails
- **THEN** the client SHALL follow the result table below without automatic resubmission

##### Example: Errors

| Input | Expected result |
| --- | --- |
| 400 invalid title | Keep draft and show field error or form summary |
| 401 expired session | Clear draft and use shared sign-in |
| 403 revoked access | Clear the affected draft and details, notify and reload list |
| 404 missing event | Close details, discard the affected draft and reload list |
| POST timeout | Keep draft for same session only and check range before manual retry |
| PUT or DELETE timeout | Look up original ID before manual retry |
| Account changes during save | Discard old draft and ignore late response |

#### Scenario: Refresh failure after success

- **WHEN** the server confirms a write but the next read fails
- **THEN** the UI reports the saved result and offers a read-only retry

##### Example: Reload

| Input | Expected result |
| --- | --- |
| POST succeeds then GET fails | Retry issues only GET |

#### Scenario: Preserve unrelated drafts

- **WHEN** deleting event B succeeds or returns 403 or 404
- **THEN** the calendar SHALL keep the unsaved form of event A and close only the affected editor

##### Example: Separate drafts

| Input | Expected result |
| --- | --- |
| Edit 41 and delete 42 | The edited title of 41 survives |
| Delete 41 while editing 41 | The editor closes |

#### Scenario: Verify creation by start date

- **WHEN** a personal creation times out
- **THEN** the calendar SHALL check only the start date and allow manual confirmation after a successful lookup without repeating the write

##### Example: Long event

| Input | Expected result |
| --- | --- |
| 2027-01-01 through 2028-02-01 | GET from and to 2027-01-01 even after a failed lookup |

#### Scenario: Form feedback

- **WHEN** validating a personal draft and navigating after a save
- **THEN** the calendar SHALL share the company clock, show localized validation messages, confirm series changes in a dialog and dismiss success on navigation

##### Example: Past start

| Input | Expected result |
| --- | --- |
| START_IN_PAST | Show a Chinese instruction and keep the draft |

<!-- @trace
source: calendar-api-mvp
updated: 2026-12-31
code:
  - calendar-api-read/docs/spectra/changes/calendar-api-mvp/specs/calendar-api/spec.md
  - calendar-api-read/src/features/calendar/CalendarPage.tsx
  - calendar-api-read/src/features/calendar/CalendarProvider.tsx
  - calendar-api-read/src/features/calendar/calendar.ts
  - calendar-api-read/src/features/calendar/calendarApi.ts
  - calendar-api-read/src/features/calendar/calendarEventsContext.ts
  - calendar-api-read/src/features/calendar/components/CalendarEventDetail.tsx
  - calendar-api-read/src/features/calendar/components/CalendarEventForm.tsx
  - calendar-api-read/src/features/calendar/components/CalendarTimeline.tsx
  - calendar-api-read/src/features/calendar/utils/calendarDates.ts
  - calendar-api-read/src/features/home/HomePage.tsx
  - calendar-local-api/local-check.cjs
tests:
  - calendar-api-read/src/features/calendar/CalendarRoute.dom.test.tsx
  - calendar-api-read/src/features/calendar/calendarApi.test.ts
  - calendar-api-read/src/features/calendar/calendarRemote.dom.test.tsx
  - calendar-api-read/src/features/calendar/calendarReview.dom.test.tsx
  - calendar-api-read/src/features/home/entryPoints.dom.test.tsx
-->