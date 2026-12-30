## MODIFIED Requirements

### Requirement: Copy

In demo mode, 「複製」 SHALL create a copy in the same folder named 「<name> (副本)<ext>」, or 「<name> (副本 2)<ext>」 and so on when taken, dated today and uploaded by the current user, sharing the stored content. The notice 「已建立副本「<copy name>」。」 SHALL appear and the total count SHALL increase by 1. In backend mode the backend offers no copy API, so 「複製」 SHALL be disabled for backend items with the reason 「後端尚未支援」 and no request SHALL be sent.

#### Scenario: Copy names

- **WHEN** a file is copied repeatedly in demo mode
- **THEN** names follow the table

##### Example: copy naming

| Existing in folder | New copy |
| --- | --- |
| 報告.pdf | 報告 (副本).pdf |
| 報告.pdf, 報告 (副本).pdf | 報告 (副本 2).pdf |
| 報告.pdf, 報告 (副本).pdf, 報告 (副本 2).pdf | 報告 (副本 3).pdf |

#### Scenario: Copy in backend mode

- **WHEN** backend mode is on and the user opens the 「⋯」 menu of a file
- **THEN** 「複製」 is disabled with the reason 「後端尚未支援」
