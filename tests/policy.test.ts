import fs from 'fs';
import os from 'os';
import path from 'path';
import { loadPolicies, parseLiveState, parsePolicy, PolicyError } from '../src/policy.js';

function tempDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'driftwatch-'));
  for (const [name, contents] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), contents);
  }
  return dir;
}

describe('policy validation', () => {
  test('accepts a well-formed policy', () => {
    const policy = parsePolicy(
      { resource_name: 'db', rules: [{ id: 'pg', port: 5432, protocol: 'tcp' }] },
      'db.yaml',
    );

    expect(policy.rules[0].port).toBe(5432);
  });

  test('rejects a non-numeric port with a readable message', () => {
    expect(() =>
      parsePolicy({ resource_name: 'db', rules: [{ id: 'pg', port: 'INVALID', protocol: 'tcp' }] }, 'db.yaml'),
    ).toThrow(/Invalid policy in db\.yaml: rules\.0\.port/);
  });

  test('rejects an unsupported protocol', () => {
    expect(() =>
      parsePolicy({ resource_name: 'db', rules: [{ id: 'pg', port: 5432, protocol: 'http' }] }, 'db.yaml'),
    ).toThrow(PolicyError);
  });

  test('rejects duplicate rule ids', () => {
    const rule = { id: 'pg', port: 5432, protocol: 'tcp' };
    expect(() => parsePolicy({ resource_name: 'db', rules: [rule, rule] }, 'db.yaml')).toThrow(/duplicate rule id "pg"/);
  });

  test('rejects malformed live state', () => {
    expect(() => parseLiveState({ db: [{ id: 'pg', port: -1, protocol: 'tcp' }] }, 'live.json')).toThrow(PolicyError);
  });
});

describe('loadPolicies', () => {
  test('loads every YAML file in a directory, sorted by file name', () => {
    const dir = tempDir({
      'b.yaml': 'resource_name: web\nrules:\n  - id: http\n    port: 80\n    protocol: tcp\n',
      'a.yml': 'resource_name: db\nrules: []\n',
      'notes.txt': 'ignored',
    });

    expect(loadPolicies(dir).map((p) => p.resource_name)).toEqual(['db', 'web']);
  });

  test('rejects two files that define the same resource', () => {
    const dir = tempDir({
      'a.yaml': 'resource_name: web\nrules: []\n',
      'b.yaml': 'resource_name: web\nrules: []\n',
    });

    expect(() => loadPolicies(dir)).toThrow(/same resource "web"/);
  });
});
