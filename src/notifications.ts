import axios from 'axios';
import { describeDrift, type Drift } from './drift.js';

export interface SlackPayload {
  text: string;
  blocks: Array<Record<string, unknown>>;
}

/** Slack section text is limited to 3,000 characters; list at most this many items. */
const MAX_LISTED = 20;

export function buildSlackPayload(drifts: Drift[]): SlackPayload {
  const resources = new Set(drifts.map((drift) => drift.resource)).size;
  const listed = drifts.slice(0, MAX_LISTED).map((drift) => `• *${drift.resource}*: ${describeDrift(drift)}`);

  if (drifts.length > MAX_LISTED) {
    listed.push(`…and ${drifts.length - MAX_LISTED} more`);
  }

  const summary = `DriftWatch found ${drifts.length} drift issue(s) across ${resources} resource(s).`;

  return {
    text: summary,
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: 'DriftWatch: configuration drift detected' } },
      { type: 'section', text: { type: 'mrkdwn', text: `${summary}\n\n${listed.join('\n')}` } },
      { type: 'context', elements: [{ type: 'mrkdwn', text: 'Run `npm start -- --fix` to remediate.' }] },
    ],
  };
}

export async function sendSlackAlert(webhookUrl: string, drifts: Drift[]): Promise<void> {
  await axios.post(webhookUrl, buildSlackPayload(drifts), { timeout: 10_000 });
}
