## Purpose

Keep authorized scheduling and enable complete export queries.

## MODIFIED Requirements

### Requirement: Personal event persistence

The calendar SHALL enable API creation only for personal events and restrict updates and deletion to manageable personal events.

#### Scenario: Read-only boundaries

- **WHEN** a user opens a company or department event or an unmanaged event
- **THEN** only personal events with can_manage strictly true allow API edits and deletion, so these actions are unavailable even through direct navigation and API mode suppresses simulated unread indicators and requires a successful authorized range query before export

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
