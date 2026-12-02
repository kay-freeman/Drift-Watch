import { auditAll, describeDrift, detectDrift, remediate, type Policy, type Rule } from '../src/drift.js';

const policy: Policy = {
  resource_name: 'web-server',
  rules: [
    { id: 'http-in', port: 80, protocol: 'tcp' },
    { id: 'https-in', port: 443, protocol: 'tcp' },
  ],
};

describe('detectDrift', () => {
  test('returns no drift when live state matches policy', () => {
    expect(detectDrift(policy, [...policy.rules])).toEqual([]);
  });

  test('flags a rule required by policy but missing from live state', () => {
    const drifts = detectDrift(policy, [{ id: 'http-in', port: 80, protocol: 'tcp' }]);

    expect(drifts).toHaveLength(1);
    expect(drifts[0]).toMatchObject({ type: 'MISSING', ruleId: 'https-in', actual: null });
  });

  test('flags an unauthorized rule present only in live state', () => {
    const live: Rule[] = [...policy.rules, { id: 'rogue-exploit', port: 666, protocol: 'tcp' }];
    const drifts = detectDrift(policy, live);

    expect(drifts).toHaveLength(1);
    expect(drifts[0]).toMatchObject({ type: 'EXTRA', ruleId: 'rogue-exploit', expected: null });
  });

  test('flags a rule whose port or protocol was changed in place', () => {
    const live: Rule[] = [
      { id: 'http-in', port: 8080, protocol: 'tcp' },
      { id: 'https-in', port: 443, protocol: 'udp' },
    ];
    const drifts = detectDrift(policy, live);

    expect(drifts.map((d) => d.type)).toEqual(['CHANGED', 'CHANGED']);
    expect(describeDrift(drifts[0])).toBe('Rule "http-in" changed: expected tcp/80, found tcp/8080');
  });

  test('treats a resource missing from live state as all rules missing', () => {
    const drifts = auditAll([policy], {});

    expect(drifts.map((d) => d.ruleId)).toEqual(['http-in', 'https-in']);
    expect(drifts.every((d) => d.type === 'MISSING')).toBe(true);
  });
});

describe('remediate', () => {
  test('brings drifted resources back to policy and leaves unmanaged ones alone', () => {
    const live = {
      'web-server': [{ id: 'rogue-exploit', port: 666, protocol: 'tcp' as const }],
      unmanaged: [{ id: 'keep-me', port: 9000, protocol: 'tcp' as const }],
    };

    const fixed = remediate([policy], live);

    expect(auditAll([policy], fixed)).toEqual([]);
    expect(fixed.unmanaged).toEqual(live.unmanaged);
    expect(live['web-server']).toHaveLength(1);
  });
});
