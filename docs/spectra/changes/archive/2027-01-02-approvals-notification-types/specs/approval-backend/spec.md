## ADDED Requirements

### Requirement: Review notifications in the bell

The approvals module SHALL register display functions for the backend notification types `approval_returned` and `approval_rejected` through `featureModule.notificationTypes`. The title SHALL be `<actor name> 退回了你的申請「<title>」` for `approval_returned` and `<actor name> 駁回了你的申請「<title>」` for `approval_rejected`, where the actor name is 「有人」 when the notification has no actor. The detail SHALL be `文件簽核｜<data.number>` when `data.number` is a non-empty string and 「文件簽核」 otherwise. The message SHALL be `退回意見：<data.comment>` for `approval_returned` and `駁回原因：<data.comment>` for `approval_rejected` when `data.comment` is a non-empty string after trimming, and SHALL be omitted otherwise. Demo mode SHALL keep showing no approval notifications in the bell.

#### Scenario: Returned and rejected notification text

- **WHEN** the bell receives an `approval_returned` or `approval_rejected` notification
- **THEN** it shows the title, detail and message built from the actor, `title`, `data.number` and `data.comment`

##### Example: notification values

| type | actor | title | data.number | data.comment | Shown title | Shown detail | Shown message |
| ---- | ----- | ----- | ----------- | ------------ | ----------- | ------------ | ------------- |
| approval_returned | 林雅婷 | 出差申請 | SF-20261231-001 | 請補附件 | 林雅婷 退回了你的申請「出差申請」 | 文件簽核｜SF-20261231-001 | 退回意見：請補附件 |
| approval_rejected | 林雅婷 | 出差申請 | SF-20261231-001 | 預算不足 | 林雅婷 駁回了你的申請「出差申請」 | 文件簽核｜SF-20261231-001 | 駁回原因：預算不足 |
| approval_returned | none | 出差申請 | SF-20261231-001 | 請補附件 | 有人 退回了你的申請「出差申請」 | 文件簽核｜SF-20261231-001 | 退回意見：請補附件 |
| approval_rejected | 林雅婷 | 出差申請 | missing | blank | 林雅婷 駁回了你的申請「出差申請」 | 文件簽核 | none |
