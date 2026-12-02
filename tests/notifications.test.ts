import type { Drift } from '../src/drift.js';
import { buildSlackPayload } from '../src/notifications.js';

function drift(index: number, resource = 'web-server'): Drift {
  return {
    resource,
    type: 'EXTRA',
    ruleId: `rule-${index}`,
    expected: null,
    actual: { id: `rule-${index}`, port: 1000 + index, protocol: 'tcp' },
  };
}

describe('buildSlackPayload', () => {
  test('summarizes drift count and affected resources', () => {
    const payload = buildSlackPayload([drift(1), drift(2, 'db-firewall')]);

    expect(payload.text).toBe('DriftWatch found 2 drift issue(s) across 2 resource(s).');
    expect(JSON.stringify(payload.blocks)).toContain('Unauthorized rule \\"rule-1\\" (tcp/1001)');
  });

  test('caps the listed items so large audits stay within Slack limits', () => {
    const payload = buildSlackPayload(Array.from({ length: 25 }, (_, i) => drift(i)));
    const section = JSON.stringify(payload.blocks[1]);

    expect(section).toContain('rule-19');
    expect(section).not.toContain('rule-20');
    expect(section).toContain('…and 5 more');
  });
});
