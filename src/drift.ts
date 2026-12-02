/**
 * DriftWatch drift detection.
 *
 * Pure functions with no I/O, so the core comparison logic can be unit tested
 * without touching the file system, database, or network.
 */

export type Protocol = 'tcp' | 'udp' | 'icmp';

export interface Rule {
  id: string;
  port: number;
  protocol: Protocol;
}

export interface Policy {
  resource_name: string;
  rules: Rule[];
}

export type LiveState = Record<string, Rule[]>;

/**
 * MISSING: required by policy, absent from live state.
 * EXTRA:   present in live state, not allowed by policy.
 * CHANGED: same rule id, but the live port or protocol differs from policy.
 */
export type DriftType = 'MISSING' | 'EXTRA' | 'CHANGED';

export interface Drift {
  resource: string;
  type: DriftType;
  ruleId: string;
  expected: Rule | null;
  actual: Rule | null;
}

function sameRule(a: Rule, b: Rule): boolean {
  return a.port === b.port && a.protocol === b.protocol;
}

export function formatRule(rule: Rule | null): string {
  return rule ? `${rule.protocol}/${rule.port}` : '-';
}

export function detectDrift(policy: Policy, liveRules: Rule[]): Drift[] {
  const drifts: Drift[] = [];
  const liveById = new Map(liveRules.map((rule) => [rule.id, rule]));
  const policyIds = new Set(policy.rules.map((rule) => rule.id));

  for (const expected of policy.rules) {
    const actual = liveById.get(expected.id);

    if (!actual) {
      drifts.push({ resource: policy.resource_name, type: 'MISSING', ruleId: expected.id, expected, actual: null });
    } else if (!sameRule(expected, actual)) {
      drifts.push({ resource: policy.resource_name, type: 'CHANGED', ruleId: expected.id, expected, actual });
    }
  }

  for (const actual of liveRules) {
    if (!policyIds.has(actual.id)) {
      drifts.push({ resource: policy.resource_name, type: 'EXTRA', ruleId: actual.id, expected: null, actual });
    }
  }

  return drifts;
}

export function auditAll(policies: Policy[], liveState: LiveState): Drift[] {
  return policies.flatMap((policy) => detectDrift(policy, liveState[policy.resource_name] ?? []));
}

/**
 * Returns a new live state where every audited resource matches its policy.
 * Resources without a policy are left untouched.
 */
export function remediate(policies: Policy[], liveState: LiveState): LiveState {
  const next: LiveState = { ...liveState };

  for (const policy of policies) {
    next[policy.resource_name] = policy.rules.map((rule) => ({ ...rule }));
  }

  return next;
}

export function describeDrift(drift: Drift): string {
  switch (drift.type) {
    case 'MISSING':
      return `Missing required rule "${drift.ruleId}" (${formatRule(drift.expected)})`;
    case 'EXTRA':
      return `Unauthorized rule "${drift.ruleId}" (${formatRule(drift.actual)})`;
    case 'CHANGED':
      return `Rule "${drift.ruleId}" changed: expected ${formatRule(drift.expected)}, found ${formatRule(drift.actual)}`;
  }
}
