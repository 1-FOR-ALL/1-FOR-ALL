## MODIFIED Requirements

### Requirement: Copy

In demo mode, 「複製」 SHALL create a copy in the same folder named 「<name> (副本)<ext>」, or 「<name> (副本 2)<ext>」 and so on when taken, dated today and uploaded by the current user, sharing the stored content. The notice 「已建立副本「<copy name>」。」 SHALL appear and the total count SHALL increase by 1. In backend mode 「複製」 SHALL send `POST /api/files/:id/copy` without a body; the backend names the copy with the same rule. On success the copy returned by the backend SHALL appear in the list at once and the same notice SHALL be shown; on failure the message SHALL follow Backend error messages.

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

- **WHEN** backend mode is on, the user copies 報告.pdf and the backend answers 201 with 報告 (副本).pdf
- **THEN** `POST /api/files/<id>/copy` is sent, 「已建立副本「報告 (副本).pdf」。」 is shown and the list contains 報告 (副本).pdf
