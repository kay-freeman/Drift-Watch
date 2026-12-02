# DriftWatch

![tests](https://github.com/kay-freeman/Drift-Watch/actions/workflows/tests.yml/badge.svg)

DriftWatch is a configuration-auditing tool that detects and remediates differences between defined infrastructure policies and the live state of an environment. It gives teams a repeatable way to enforce standards and keep a record of every change that drifted from policy.

## Problem Statement

In production environments, manual changes (often called hotfixes) are applied directly to resources without being reflected in version-controlled configuration. That causes configuration drift: infrastructure becomes hard to reproduce, audit, and secure.

## How It Works

```
policies/*.yaml ──► schema validation (Zod) ──┐
                                              ├──► drift detection ──► report / --fix / Slack / SQLite history
live-state.json ──► schema validation (Zod) ──┘
```

DriftWatch compares each resource's rules by rule ID and flags three kinds of drift:

| Drift | Meaning |
|---|---|
| `MISSING` | Required by policy but absent from the live environment |
| `EXTRA` | Present in the live environment but not allowed by policy |
| `CHANGED` | Same rule ID, but the port or protocol was edited in place |

Every audit is written to a local SQLite database, so you keep a compliance trail you can review or export.

## Features

* **Policy as code:** requirements are defined in YAML, one file per resource.
* **Schema enforcement:** Zod validates policies *and* live state, and rejects bad ports, unknown protocols, duplicate rule IDs, and duplicate resources with readable error messages.
* **Three-way drift detection:** missing, unauthorized, and modified rules.
* **Dry run by default:** `--fix` must be passed explicitly before anything is changed.
* **Audit history:** SQLite log of every finding, with `--history`, `--export` (CSV), and `--clear`.
* **Slack alerts:** `--notify` posts a summary when drift is found (opt-in, needs `SLACK_WEBHOOK_URL`).
* **Automation-friendly:** `--json` output and exit codes (`0` compliant, `1` drift found, `2` invalid input) so it can gate a CI job or run on a schedule.
* **Tested:** Jest unit tests cover detection, remediation, validation, and alert formatting, and run in GitHub Actions on every push.

## Getting Started

    npm install

### Usage

| Command | What it does |
|---|---|
| `npm start` | Dry-run audit: report drift, change nothing |
| `npm start -- --fix` | Remediate the live state to match policy |
| `npm start -- --json` | Print the audit as JSON |
| `npm start -- --notify` | Send a Slack alert if drift is found |
| `npm run history` | Show the latest 20 audit-log entries |
| `npm run export` | Export the full audit history to CSV |
| `npm start -- --clear` | Delete the audit history |
| `npm test` | Run the unit tests |
| `npm run demo` | Interactive walkthrough of drift scenarios |
| `./watch.sh` | Audit every 5 minutes and alert Slack on drift |

### Interactive Demo

`npm run demo` walks through five scenarios (unauthorized port, deleted rule, in-place edit, malformed policy, clean run). It backs up `live-state.json` and `policies/` first and restores them when it finishes.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `SLACK_WEBHOOK_URL` | (unset) | Incoming-webhook URL used by `--notify` |
| `DRIFTWATCH_POLICY_DIR` | `./policies` | Folder of policy YAML files |
| `DRIFTWATCH_LIVE_STATE` | `./live-state.json` | Live-state snapshot to audit |

Put these in a `.env` file (already git-ignored).

### Example policy

```yaml
resource_name: "web-server"
rules:
  - id: "http-in"
    port: 80
    protocol: "tcp"
  - id: "https-in"
    port: 443
    protocol: "tcp"
```

The sample `live-state.json` intentionally contains drift (an unauthorized port 666 rule and a missing ICMP rule), so `npm start` has something to find.

## Project Structure

```
index.ts               CLI: argument handling and reporting
src/drift.ts           Pure detection and remediation logic (no I/O)
src/policy.ts          YAML/JSON loading and Zod validation
src/history.ts         SQLite audit log and CSV export
src/notifications.ts   Slack payload builder and sender
tests/                 Jest unit tests
```

## Technical Stack

TypeScript · Node.js · Zod · SQLite · YAML · Jest · GitHub Actions

## Roadmap

**Done:** policy validation, multi-resource auditing, missing/extra/changed detection, remediation, SQLite history, CSV export, Slack alerts, JSON output and exit codes, unit tests, CI.

**Next:**
* CIDR / source-range validation for firewall rules
* Read live state from a real cloud provider API instead of a JSON snapshot
* GitHub Action that runs an audit against policy changes in pull requests

---
Author: Kay Freeman · License: MIT
