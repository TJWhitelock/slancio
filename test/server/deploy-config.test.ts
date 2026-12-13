// The deploy config script: fills in exactly one database id, refuses anything that isn't one, and the committed
// wrangler.jsonc never holds a real id.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

const OUT = 'wrangler.deploy.jsonc';
const run = (target: string, env: Record<string, string>) =>
  execFileSync(process.execPath, ['--no-warnings', 'scripts/deploy-config.ts', target], {
    env: { PATH: process.env.PATH ?? '', ...env },
    stdio: 'pipe',
  }).toString();
afterEach(() => rmSync(OUT, { force: true }));

describe('deploy config', () => {
  it('fills in only the target database id', () => {
    run('staging', { SLANCIO_D1_ID_STAGING: '66666666-7777-8888-9999-000000000000' });
    const out = readFileSync(OUT, 'utf8');
    expect(out).toContain('"database_id": "66666666-7777-8888-9999-000000000000"');
    expect(out.split('FILLED-IN-AT-DEPLOY')).toHaveLength(2); // production's id stays a placeholder
  });
  it('refuses a missing or malformed id, and writes nothing', () => {
    for (const v of ['', 'not-an-id', '"; rm -rf /', '66666666-7777-8888-9999-00000000000Z'])
      expect(() => run('production', { SLANCIO_D1_ID: v })).toThrow();
    expect(() => run('somewhere', {})).toThrow();
    expect(existsSync(OUT)).toBe(false);
  });
  it('keeps the committed config free of ids and Access settings', () => {
    const committed = readFileSync('wrangler.jsonc', 'utf8');
    expect(committed).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    expect(committed).not.toMatch(/cloudflareaccess\.com|POLICY_AUD|ALLOWED_EMAILS"\s*:/);
  });
});
