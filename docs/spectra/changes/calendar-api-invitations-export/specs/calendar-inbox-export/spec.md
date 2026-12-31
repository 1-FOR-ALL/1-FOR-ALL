## Purpose

Provide durable calendar read status and complete range previews.

## ADDED Requirements

### Requirement: Invitation reads
The calendar SHALL read authorized unread event notifications and acknowledge only opened events.

#### Scenario: Open invitation
- **WHEN** an invitee opens an event with multiple unread invitations
- **THEN** only those notifications are acknowledged and failed acknowledgements remain unread

##### Example: Invitation and update

| Input | Expected result |
| --- | --- |
| Open event 48 with notices 1 and 2, event 49 has notice 3 | Only notices 1 and 2 become read |

### Requirement: Complete range preview
The export SHALL query the selected dates before printing.

#### Scenario: Filtered export
- **WHEN** a user requests a range outside the current screen
- **THEN** only matching events returned for that range appear and a failed request allows retry without a partial preview

##### Example: Separate months

| Input | Expected result |
| --- | --- |
| May view, June 1 to June 30, all scopes | June 4 appears and May 1 is absent |
