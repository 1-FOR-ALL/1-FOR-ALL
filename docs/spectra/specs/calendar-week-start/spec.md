# calendar-week-start Specification

## Purpose

Align calendar columns and company dates across views.

## Requirements

### Requirement: Monday-first calendar grids
All calendar grids SHALL align Monday through Sunday with the week view and use Taipei time for today's date.

#### Scenario: Sunday at month end
- **WHEN** May 31, 2026 is selected
- **THEN** Sunday occupies the last column of May 25 through May 31 in month and week views

#### Scenario: Taipei rollover
- **WHEN** UTC reaches 16:00 on May 31, 2026
- **THEN** today in Taipei is June 1, 2026


<!-- @trace
source: calendar-week-start
updated: 2026-12-31
code:
  - src/features/calendar/utils/calendarDates.ts
  - src/features/calendar/CalendarPage.tsx
  - src/features/calendar/components/CalendarDatePicker.tsx
  - src/features/calendar/components/CalendarExport.tsx
tests:
  - src/features/calendar/utils/weekStart.test.ts
-->

---
### Requirement: Taipei event time
The calendar SHALL use Asia/Taipei for timed event defaults and past-start checks regardless of the device time zone.

#### Scenario: New York spring transition
- **WHEN** the demo form opens for 2026-03-08 at 2026-03-07T18:10:00Z in America/New_York
- **THEN** the suggested Taipei interval is 02:30 to 03:00

#### Scenario: Validate the start in Taipei
- **WHEN** the user submits a new timed event at 02:10 Taipei time for the same day
- **THEN** a 02:00 start is rejected and a 03:00 start is accepted with otherwise valid fields

<!-- @trace
source: calendar-week-start
updated: 2026-12-31
code:
  - src/features/calendar/utils/calendarDates.ts
  - src/features/calendar/components/CalendarEventForm.tsx
tests:
  - src/features/calendar/calendarRules.dom.test.tsx
-->
