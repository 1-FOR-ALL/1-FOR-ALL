<!-- SPECTRA:START v1.5.0 -->

# Spectra Instructions

This project uses Spectra for Spec-Driven Development(SDD). Specs live in `docs/spectra/specs/`, change proposals in `docs/spectra/changes/`.

## Skills

Each `/spectra-*` skill carries its own trigger description; these are the groups:

- Shape and plan → `/spectra-discuss`, `/spectra-propose`
- Continue tasks for an identified change → `/spectra-apply`
- Update requirements or plans for an identified change → `/spectra-ingest`
- Quality gate → `/spectra-verify`, `/spectra-review`, `/spectra-analyze`, `/spectra-audit`, `/spectra-drift`, `/spectra-debug`
- Finish → `/spectra-archive`, `/spectra-commit`

Explicit skill invocation takes precedence. Apply existing authorization within its unchanged scope.

## Workflow

discuss? → propose → apply ⇄ ingest → verify / review → archive

- `discuss` is optional — skip if requirements are clear
- Requirements change mid-work? `ingest` → resume `apply`. When the user drafted the change in plan mode, that plan is the `ingest` source.

## Parked Changes

Changes can be parked（暫存）— temporarily moved out of `docs/spectra/changes/`. Parked changes won't appear in `spectra list` but can be found with `spectra list --parked`. To restore: `spectra unpark <name>`. The `/spectra-apply` and `/spectra-ingest` skills disclose parking and restore when the named operation is already explicitly requested; respect a known refusal, otherwise ask for missing authorization.

<!-- SPECTRA:END -->

<!-- 上方 SPECTRA 區塊由 Spectra 自動產生，更新 Spectra 時會被覆寫；專案自己的說明請寫在區塊外。 -->

**使用 `/spectra-*` 前**：需要安裝 Spectra **桌面版附帶的 CLI**（指令名稱是 `spectra`），版本 **3.1.0 以上**（3.0.0 沒有技能檔會用到的 `spectra coverage`），在專案根目錄執行 `spectra --version` 確認版本。安裝方式見 https://github.com/kaochenlong/spectra-app 。官方 npm 版安裝的指令叫 `spxa`，目前的技能檔只找 `spectra`，會卡在前置檢查，請改用桌面版。沒有安裝不影響一般開發，開發規範仍以 AGENTS.md 為準。

**不要在 git worktree 裡使用 Spectra**：在 `git worktree` 開出的副本執行 `spectra`（包含 `/spectra-*` 技能），CLI 讀取和寫入的都是主要工作目錄的 `docs/spectra`，不是 worktree 自己的；新建的 change 也會寫進主目錄。需要分支隔離時，請另外 clone 一份。

**更新 Spectra 後先看 `git status`**：`spectra update` 會建立或改寫 `.claude/settings.json`，把 `includeGitInstructions` 設成 `false`（停用 Claude Code 內建的 commit／PR 指引）。這是個人設定，請不要 commit。

# 1-FOR-ALL

開發規範寫在 AGENTS.md（Claude Code 會透過下一行自動載入）：

@AGENTS.md
