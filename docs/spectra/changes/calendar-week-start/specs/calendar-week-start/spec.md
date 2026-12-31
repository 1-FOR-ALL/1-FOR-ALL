## Purpose

Align calendar columns and company dates across views.

## ADDED Requirements

### Requirement: Monday-first calendar grids
All calendar grids SHALL align Monday through Sunday with the week view and use Taipei time for today's date.

#### Scenario: Sunday at month end
- **WHEN** May 31, 2026 is selected
- **THEN** Sunday occupies the last column of May 25 through May 31 in month and week views

#### Scenario: Taipei rollover
- **WHEN** UTC reaches 16:00 on May 31, 2026
- **THEN** today in Taipei is June 1, 2026
