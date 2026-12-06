// Writes wrangler.deploy.jsonc: wrangler.jsonc with the real database id for one target filled in from an
// environment variable. The output is git-ignored, so account details never reach the repository.
//   node scripts/deploy-config.ts production   (needs SLANCIO_D1_ID)
//   node scripts/deploy-config.ts staging      (needs SLANCIO_D1_ID_STAGING)
// It prints nothing secret, and fails if the id is missing or malformed.
import { readFileSync, writeFileSync } from 'node:fs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PLACEHOLDER = 'FILLED-IN-AT-DEPLOY';
const target = process.argv[2];
if (target !== 'production' && target !== 'staging') {
  console.error('Say which target: production or staging.');
  process.exit(1);
}
const name = target === 'production' ? 'SLANCIO_D1_ID' : 'SLANCIO_D1_ID_STAGING';
const id = (process.env[name] ?? '').trim();
if (!UUID.test(id)) {
  console.error(
    `${name} is missing or is not a database id. In a deploy, scripts/octopus-deploy.sh sets it from the Octopus project variable Slancio.D1Id.`,
  );
  process.exit(1);
}

// wrangler.jsonc lists production first and staging second.
const parts = readFileSync('wrangler.jsonc', 'utf8').split(PLACEHOLDER);
if (parts.length !== 3) {
  console.error(`wrangler.jsonc should contain ${PLACEHOLDER} exactly twice (production, then staging).`);
  process.exit(1);
}
const [a, b, c] = parts as [string, string, string];
const out = target === 'production' ? a + id + b + PLACEHOLDER + c : a + PLACEHOLDER + b + id + c;
writeFileSync('wrangler.deploy.jsonc', out);
console.log(`Wrote wrangler.deploy.jsonc for ${target} (git-ignored).`);
