/**
 * DriftWatch CLI
 *
 *   npm start                 Dry run: report drift, change nothing
 *   npm start -- --fix        Remediate live state to match policy
 *   npm start -- --json       Machine-readable report (for CI or other tools)
 *   npm start -- --notify     Send a Slack alert when drift is found (needs SLACK_WEBHOOK_URL)
 *   npm run history           Show the last 20 audit log entries
 *   npm run export            Export full audit history to CSV
 *   npm start -- --clear      Delete audit history
 *
 * Exit codes: 0 = compliant (or fixed), 1 = drift found in dry run, 2 = invalid input.
 */
import fs from 'fs';
import { Table } from 'console-table-printer';
import * as dotenv from 'dotenv';
import { auditAll, formatRule, remediate } from './src/drift.js';
import { loadLiveState, loadPolicies, PolicyError } from './src/policy.js';
import { clearHistory, openHistory, readHistory, recordAudit, toCsv } from './src/history.js';
import { sendSlackAlert } from './src/notifications.js';

dotenv.config();

const POLICY_DIR = process.env.DRIFTWATCH_POLICY_DIR ?? './policies';
const LIVE_STATE_FILE = process.env.DRIFTWATCH_LIVE_STATE ?? './live-state.json';

async function main(): Promise<number> {
  const args = new Set(process.argv.slice(2));
  const db = await openHistory();

  try {
    if (args.has('--clear')) {
      await clearHistory(db);
      console.log('Audit history cleared.');
      return 0;
    }

    if (args.has('--history')) {
      const rows = await readHistory(db, 20);
      if (rows.length === 0) {
        console.log('No audit history found.');
      } else {
        const table = new Table({ title: 'Audit history (latest 20)' });
        rows.forEach((row) => table.addRow(row));
        table.printTable();
      }
      return 0;
    }

    if (args.has('--export')) {
      const rows = await readHistory(db);
      if (rows.length === 0) {
        console.log('No audit history to export.');
        return 0;
      }
      const filename = `audit_export_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
      fs.writeFileSync(filename, toCsv(rows));
      console.log(`Exported ${rows.length} rows to ${filename}`);
      return 0;
    }

    const fix = args.has('--fix');
    const policies = loadPolicies(POLICY_DIR);
    const liveState = loadLiveState(LIVE_STATE_FILE);
    const drifts = auditAll(policies, liveState);
    const runId = new Date().toISOString();

    await recordAudit(db, runId, drifts, fix);

    if (fix && drifts.length > 0) {
      fs.writeFileSync(LIVE_STATE_FILE, JSON.stringify(remediate(policies, liveState), null, 2) + '\n');
    }

    if (args.has('--json')) {
      console.log(JSON.stringify({ runId, mode: fix ? 'remediate' : 'dry-run', resources: policies.length, drifts }, null, 2));
    } else {
      console.log(`\nDRIFTWATCH AUDIT  ${runId}  mode: ${fix ? 'REMEDIATE' : 'DRY RUN'}\n`);

      for (const policy of policies) {
        const resourceDrifts = drifts.filter((drift) => drift.resource === policy.resource_name);
        if (resourceDrifts.length === 0) {
          console.log(`  OK     ${policy.resource_name}`);
        }
      }

      if (drifts.length > 0) {
        const table = new Table({
          columns: [
            { name: 'resource', title: 'Resource', alignment: 'left' },
            { name: 'type', title: 'Drift' },
            { name: 'rule', title: 'Rule', alignment: 'left' },
            { name: 'expected', title: 'Expected' },
            { name: 'actual', title: 'Actual' },
            { name: 'action', title: 'Action' },
          ],
        });
        for (const drift of drifts) {
          table.addRow(
            {
              resource: drift.resource,
              type: drift.type,
              rule: drift.ruleId,
              expected: formatRule(drift.expected),
              actual: formatRule(drift.actual),
              action: fix ? 'REMEDIATED' : 'REPORTED',
            },
            { color: drift.type === 'EXTRA' ? 'red' : 'yellow' },
          );
        }
        table.printTable();
      }

      const status = drifts.length === 0 ? 'COMPLIANT' : fix ? 'REMEDIATED' : 'NON-COMPLIANT';
      console.log(`\n${policies.length} resource(s) audited, ${drifts.length} drift issue(s). Status: ${status}\n`);
    }

    if (args.has('--notify') && drifts.length > 0) {
      const url = process.env.SLACK_WEBHOOK_URL;
      if (!url) {
        console.error('Skipping Slack alert: SLACK_WEBHOOK_URL is not set.');
      } else {
        try {
          await sendSlackAlert(url, drifts);
          console.log('Slack alert sent.');
        } catch (error) {
          console.error(`Slack alert failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }

    return drifts.length > 0 && !fix ? 1 : 0;
  } finally {
    await db.close();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    if (error instanceof PolicyError) {
      console.error(`Policy validation failed. ${error.message}`);
      process.exit(2);
    }
    console.error('DriftWatch failed:', error instanceof Error ? error.message : error);
    process.exit(2);
  });
