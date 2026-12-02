# CLI reference (`samuel`)

The `samuel` command runs and manages Samuel servers, background services, remote access, threads, workflows, and diagnostics. Run `t3 --help` or `t3 <command> --help` for full flags.

See [Install Samuel](./install.md#command-line) for installation (`curl -fsSL https://samuel.local/install.sh | sh`, `irm https://samuel.local/install.ps1 | iex`, or `npx samuel@latest`).

## Running and connecting

| Command                      | Description                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `t3 [path]` / `samuel start` | Start a foreground server and open the web app (optionally in a project directory).                                                  |
| `samuel serve`               | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                         |
| `samuel app [path]`          | Open a directory as a project/thread in the running desktop app.                                                                     |
| `samuel up`                  | Interactive setup for remote access (Samuel Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `samuel connect`             | Manage Samuel Connect (`samuel connect`, `status`, `login`, `logout`, `link`, `unlink`).                                             |
| `samuel status`              | Show how other devices can reach this host (`--json`).                                                                               |
| `samuel pair`                | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                        |

## Background service and updates

| Command                               | Description                                                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `samuel service`                      | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `samuel update [version]`             | Update `samuel` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                                |
| `samuel install` / `samuel uninstall` | Install or remove the `samuel` launcher and background service (keeps `~/.samuel/userdata`).                                                        |

## Threads, projects, and workflows

| Command           | Description                                                                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `samuel thread`   | Script threads on the host (`start`, `send`, `show`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-t3-thread). |
| `samuel project`  | Manage projects on the host (e.g. `samuel project add <path> --track <folder>`).                                                                                                                              |
| `samuel workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                        |

## Environments, auth, themes, and policy

| Command              | Description                                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `samuel environment` | Link or manage peer environments (`samuel environment link <addr> --pairing-code <code> --access <mode>`, `--from <file>`).                                |
| `samuel auth`        | Manage pairing codes, sessions, and Samuel Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`). |
| `samuel theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                        |
| `samuel policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                  |

## Diagnostics and maintenance

| Command                | Description                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| `samuel doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`).                                       |
| `samuel browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `samuel trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `samuel triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the T3 triage playbook.                    |
| `samuel feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
