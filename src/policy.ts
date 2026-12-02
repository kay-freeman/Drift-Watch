import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { z } from 'zod';
import type { LiveState, Policy } from './drift.js';

export const RuleSchema = z.object({
  id: z.string().min(1),
  port: z.number().int().min(0).max(65535),
  protocol: z.enum(['tcp', 'udp', 'icmp']),
});

export const PolicySchema = z.object({
  resource_name: z.string().min(1),
  rules: z.array(RuleSchema),
});

export const LiveStateSchema = z.record(z.array(RuleSchema));

export class PolicyError extends Error {}

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
}

export function parsePolicy(raw: unknown, source: string): Policy {
  const result = PolicySchema.safeParse(raw);

  if (!result.success) {
    throw new PolicyError(`Invalid policy in ${source}: ${formatIssues(result.error)}`);
  }

  const ids = result.data.rules.map((rule) => rule.id);
  const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);

  if (duplicate) {
    throw new PolicyError(`Invalid policy in ${source}: duplicate rule id "${duplicate}"`);
  }

  return result.data;
}

export function loadPolicies(directory: string): Policy[] {
  const files = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'))
    .sort();

  const policies = files.map((file) =>
    parsePolicy(yaml.load(fs.readFileSync(path.join(directory, file), 'utf8')), file),
  );

  const names = policies.map((policy) => policy.resource_name);
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);

  if (duplicate) {
    throw new PolicyError(`Two policy files define the same resource "${duplicate}"`);
  }

  return policies;
}

export function parseLiveState(raw: unknown, source: string): LiveState {
  const result = LiveStateSchema.safeParse(raw);

  if (!result.success) {
    throw new PolicyError(`Invalid live state in ${source}: ${formatIssues(result.error)}`);
  }

  return result.data;
}

export function loadLiveState(file: string): LiveState {
  return parseLiveState(JSON.parse(fs.readFileSync(file, 'utf8')), file);
}
