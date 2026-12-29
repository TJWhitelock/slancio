// The build environment stays the same everywhere and stays locked down. These checks fail a pull request that
// would let the Dev Container, CI and the release drift apart, or quietly weaken the container's hardening.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
/** Dependabot's npm entries, each as its text (from its "- package-ecosystem: npm" line to the next entry). */
const npmEntries = (y: string): string[] =>
  y.split(/\n(?= {2}- package-ecosystem: )/).filter((e) => /^ {2}- package-ecosystem: ["']?npm["']?\n/.test(e));
/** Every folder an npm entry covers, from "directory: /x" or "directories: ["/", "/x"]". */
function npmFolders(entries: string[] = npmEntries(read('.github/dependabot.yml'))): string[] {
  return entries.flatMap((e) => {
    const one = e.match(/\n {4}directory: (\S+)/)?.[1];
    if (one) return [one];
    const many = e.match(/\n {4}directories: \[([^\]]*)\]/)?.[1] ?? '';
    return [...many.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? '');
  });
}
const lockVersion = (path: string, pkg: string): string =>
  JSON.parse(read(path)).packages[`node_modules/${pkg}`]?.version ?? 'missing';
// devcontainer.json allows comments; drop whole-line ones before parsing.
const devcontainer = JSON.parse(
  read('.devcontainer/devcontainer.json')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n'),
);

describe('toolchain', () => {
  it('uses the same gitleaks version and checksum in the Dev Container and in CI', () => {
    const docker = read('.devcontainer/Dockerfile');
    const script = read('scripts/install-gitleaks.sh');
    expect(script).toContain(`VERSION=${docker.match(/GITLEAKS_VERSION=(\S+)/)?.[1]}`);
    expect(script).toContain(`SHA256=${docker.match(/GITLEAKS_SHA256=([a-f0-9]{64})/)?.[1]}`);
  });

  it("installs the same test browser in the image as the project's Playwright expects", () => {
    const project = lockVersion('package-lock.json', 'playwright-core');
    const image = lockVersion('.devcontainer/playwright/package-lock.json', 'playwright-core');
    // If this fails after a Playwright update, run:
    //   npm --prefix .devcontainer/playwright install --ignore-scripts --save-exact playwright@<the project's version>
    expect(image, 'update .devcontainer/playwright to match').toBe(project);
  });

  it('keeps the container hardened: dev-base image, no root, no new privileges, no Docker socket', () => {
    const docker = read('.devcontainer/Dockerfile');
    // Built on the shared hardened image, pinned to one exact build by digest (scripts/pin-devcontainer.sh).
    expect(docker).toMatch(/^FROM ghcr\.io\/tjwhitelock\/dev-base:1@sha256:[a-f0-9]{64}$/m);
    expect(devcontainer.containerUser).toBe('vscode');
    expect(devcontainer.remoteUser).toBe('vscode');
    expect(devcontainer.runArgs).toContain('--security-opt=no-new-privileges');
    // --cap-drop=ALL is not required: Codespaces can't finish creating the container without capabilities.
    const all = JSON.stringify(devcontainer);
    expect(all).not.toMatch(/docker\.sock|--privileged|--cap-add|seccomp=unconfined/);
    expect(docker.trim().split('\n').at(-1)).toBe('USER vscode');
  });

  it("keeps the project's two-week rule for new npm package versions", () => {
    expect(devcontainer.containerEnv?.npm_config_min_release_age).toBe('14');
  });

  it('keeps deploy credentials out of GitHub: only Octopus holds them', () => {
    for (const file of readdirSync('.github/workflows'))
      expect(read(`.github/workflows/${file}`), file).not.toMatch(
        /CLOUDFLARE_API_TOKEN|SLANCIO_D1_ID|wrangler deploy dist/,
      );
    const release = read('.github/workflows/release.yml');
    for (const needed of [
      'scripts/octopus-deploy.sh',
      'scripts/deploy-config.ts',
      'deploy/package-lock.json',
      'deploy/.npmrc',
      'wrangler.jsonc',
    ])
      expect(release, `the release package must include ${needed}`).toContain(needed);
  });

  it("runs on one Node version, the container's, and CI checks .nvmrc against it", () => {
    // The oldest Node that runs the project scripts, including the deploy machine (Octopus worker-tools: Node 24).
    expect(JSON.parse(read('package.json')).engines?.node).toBe('>=24');
    expect(JSON.parse(read('package-lock.json')).packages[''].engines?.node, 'the lockfile records the same').toBe(
      '>=24',
    );
    const nvmrcCheck = /node -p 'process\.versions\.node\.split\("\."\)\[0\]'.*cat \.nvmrc/;
    expect(read('.github/workflows/ci.yml')).toMatch(nvmrcCheck);
    expect(read('.github/workflows/release.yml')).toMatch(nvmrcCheck);
  });

  it('checks the dev-base image is a signed build from its own workflow before building on it', () => {
    for (const file of ['ci.yml', 'release.yml']) {
      const wf = read(`.github/workflows/${file}`);
      expect(wf, file).toContain('gh attestation verify "oci://');
      expect(wf, file).toContain('--signer-workflow TJWhitelock/dev-base/.github/workflows/build-image.yml');
      expect(wf, file).toMatch(/build-image\.yml\s+--source-ref refs\/heads\/main --deny-self-hosted-runners/);
    }
    // Every job that builds the container checks the image first (CI has two: checks, and the browser test).
    expect(read('.github/workflows/ci.yml').match(/gh attestation verify "oci:\/\//g)).toHaveLength(2);
  });

  it('hands Octopus only a package built from main, by this workflow, on GitHub-hosted machines', () => {
    const release = read('.github/workflows/release.yml');
    expect(release).toMatch(/gh attestation verify slancio-build\.tgz[^\n]*--source-ref refs\/heads\/main/);
    expect(release).toMatch(/gh attestation verify slancio-build\.tgz[^\n]*--deny-self-hosted-runners/);
  });

  it('installs only the Cloudflare tool on the deploy machine, and gives the token only to that tool', () => {
    const deployPkg = JSON.parse(read('deploy/package.json'));
    const root = JSON.parse(read('package.json'));
    expect(Object.keys(deployPkg.dependencies ?? {})).toEqual(['wrangler']);
    expect(deployPkg.devDependencies).toBeUndefined();
    // Dependabot updates both in one pull request (the wrangler group). If they ever differ, bring the deploy copy along:
    //   npm --prefix deploy install --ignore-scripts --save-exact wrangler@<the project's version>
    expect(deployPkg.dependencies.wrangler, 'deploy with the same wrangler the project builds with').toBe(
      root.devDependencies.wrangler,
    );
    expect(deployPkg.overrides, 'the deploy tool gets the same security overrides as the project').toEqual(
      root.overrides,
    );
    // What actually gets installed: the lockfile (regenerate with `npm --prefix deploy install --ignore-scripts`).
    const lock = JSON.parse(read('deploy/package-lock.json')).packages;
    expect(lock['node_modules/wrangler']?.version).toBe(root.devDependencies.wrangler);
    for (const [name, version] of Object.entries(root.overrides as Record<string, string>))
      for (const [path, p] of Object.entries(lock as Record<string, { version?: string }>))
        if (path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`))
          expect(p.version, path).toBe(version);
    // npm reads deploy/.npmrc (not the project's) when installing there.
    expect(read('deploy/.npmrc')).toMatch(/^ignore-scripts=true$/m);
    expect(read('deploy/.npmrc')).toMatch(/^engine-strict=true$/m);
    const script = read('scripts/octopus-deploy.sh');
    expect(script).toMatch(/npm ci --prefix deploy /);
    expect(script).not.toMatch(/^\s*npm ci(?! --prefix deploy)/m);
    expect(script, 'the token must not be in the whole script environment').not.toMatch(
      /export[^\n]*CLOUDFLARE_API_TOKEN/,
    );
    // Command tracing prints each command with the token in it; exporting puts the token in every command's
    // environment. Each way of switching either on is checked anywhere in the script (after ; or inside if too),
    // in any of the command's flags up to the end of that command.
    const flags = String.raw`[^;&|\n]*\s-[a-zA-Z]*`;
    expect(script, 'no set -x or set -a, in any flag mix such as -Eeux or -e -x').not.toMatch(
      new RegExp(String.raw`\bset\b${flags}[xa]`),
    );
    expect(script, 'no set -o xtrace or set -o allexport').not.toMatch(
      new RegExp(String.raw`\bset\b${flags}o\s+(?:xtrace|allexport)\b`),
    );
    expect(script, 'no declare or typeset with an x flag, such as -x, -rx, -gx or -i -x').not.toMatch(
      new RegExp(String.raw`\b(?:declare|typeset)\b${flags}x`),
    );
    expect(script, 'the first line does not run bash with -x').not.toMatch(/^#![^\n]*\s-[a-zA-Z]*x/);
    expect(script, 'the database id goes only to the config step').not.toMatch(/export[^\n]*SLANCIO_D1_ID/);
    expect(script).toMatch(/CLOUDFLARE_API_TOKEN="\$token"[^\n]*deploy\/node_modules\/\.bin\/wrangler deploy/);
    const release = read('.github/workflows/release.yml');
    expect(release).toContain('deploy/package.json deploy/package-lock.json');
  });

  it("switches off Cloudflare's automatic per-request logs, which can record the sign-in token and email", () => {
    const cfg = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));
    type Observability = { observability?: { enabled?: boolean; logs?: { invocation_logs?: boolean } } };
    for (const c of [cfg, ...Object.values(cfg.env ?? {})] as Observability[]) {
      expect(c.observability?.enabled).toBe(true); // the Worker's own one-line refusal logs stay
      expect(c.observability?.logs?.invocation_logs).toBe(false);
    }
  });

  it('pins every GitHub Action to a full commit', () => {
    for (const file of readdirSync('.github/workflows')) {
      for (const [, ref] of read(`.github/workflows/${file}`).matchAll(/uses:\s*\S+@(\S+)/g))
        expect(ref, `${file}: ${ref}`).toMatch(/^[a-f0-9]{40}$/);
    }
  });

  it('updates the deploy copy of wrangler in the same pull request as the project’s, so the two always match', () => {
    // One npm entry covers / and /deploy; wrangler is its own group, one pull request across both folders
    // (group-by: dependency-name), and the minor-and-patch group leaves it out. The wrangler test above still fails
    // any change where the two differ.
    const y = read('.github/dependabot.yml');
    const entry = npmEntries(y).find((e) => /directories:/.test(e)) ?? '';
    expect(entry).toMatch(/directories: \["\/", "\/deploy"\]/);
    expect(entry).toMatch(/\n {6}wrangler:\n {8}patterns: \["wrangler"\]\n {8}group-by: dependency-name\n/);
    expect(entry).toMatch(
      /\n {6}minor-and-patch:\n {8}update-types: \[minor, patch\]\n {8}exclude-patterns: \["wrangler"\]\n/,
    );
    // The wrangler group comes first: Dependabot puts an update in the first group it matches.
    expect(entry.indexOf('      wrangler:')).toBeLessThan(entry.indexOf('      minor-and-patch:'));
  });

  it('keeps every npm folder Dependabot updates outside .github/, where it is allowed to open pull requests', () => {
    // GitHub refuses Dependabot's npm pull requests that change files under .github/ (only GitHub Actions
    // updates may), so a locked tool kept there would silently stop getting updates.
    // Every npm entry is found (however it is written), and each names at least one folder: none can drop out unseen.
    const y = read('.github/dependabot.yml');
    expect(npmEntries(y)).toHaveLength([...y.matchAll(/package-ecosystem:\s*["']?npm["']?\s*$/gm)].length);
    for (const e of npmEntries(y)) expect(npmFolders([e]), e).not.toEqual([]);
    const dirs = npmFolders();
    expect(dirs.length).toBeGreaterThan(1);
    for (const dir of dirs) {
      expect(dir, dir).not.toMatch(/^\/?\.github(\/|$)/);
      const folder = `.${dir}`.replace(/\/$/, '');
      expect(() => read(`${folder}/package.json`), `${dir} has a package.json`).not.toThrow();
      expect(() => read(`${folder}/package-lock.json`), `${dir} has a package-lock.json`).not.toThrow();
    }
  });

  it('keeps a quick smoke run: a key browser test tagged @smoke in each area, run by npm run e2e:smoke', () => {
    expect(JSON.parse(read('package.json')).scripts['e2e:smoke']).toBe(
      'npm run build && playwright test --grep @smoke',
    );
    const tagged = readdirSync('e2e').filter(
      (f) => f.endsWith('.spec.ts') && read(`e2e/${f}`).includes("tag: '@smoke'"),
    );
    for (const area of ['today', 'workout', 'study', 'dietL6', 'plan', 'settings', 'goals', 'social', 'you-strava'])
      expect(tagged, area).toContain(`${area}.spec.ts`);
    expect(tagged.length).toBeGreaterThanOrEqual(25);
  });

  // 16 Dec (owner: faster, no shortcuts): the browser test in four parts at once, every test still run, and the
  // same gates. Pull requests need the one "Browser test" check, green only when all four parts pass; a push to main
  // leaves it to Release, which hands nothing to Octopus until all four parts pass on that commit.
  it('runs the whole browser test in four parts at once, on pull requests and before every release', () => {
    for (const file of ['ci.yml', 'release.yml']) {
      const wf = read(`.github/workflows/${file}`);
      expect(wf, file).toMatch(/part: \[1, 2, 3, 4\]/);
      // The workflow's own expression (GitHub fills in the part's number), not a JavaScript placeholder.
      expect(wf, file).toContain(`npx playwright test --shard=$${'{{'} matrix.part }}/4`);
      expect(wf, file).toContain('fail-fast: false');
      expect(wf, `${file}: never only some of the tests`).not.toMatch(/playwright test[^\n]*--grep/);
      expect(wf, `${file}: a failing part is never let through`).not.toContain('continue-on-error');
    }
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toMatch(
      /\n {2}e2e:\n {4}name: Browser test\n {4}if: \$\{\{ always\(\) && github\.event_name == 'pull_request' \}\}\n {4}needs: e2e-part\n/,
    );
    expect(ci).toMatch(/"\$RESULT" != success/);
    expect(ci).toContain(`RESULT: $${'{{'} needs.e2e-part.result }}`);
    expect(ci).toMatch(/\n {2}e2e-part:\n {4}name: [^\n]*\n {4}if: github\.event_name == 'pull_request'\n/);
    const release = read('.github/workflows/release.yml');
    // Attested only when built AND every part passed, on the very files packaged; Octopus gets only that package.
    expect(release).toMatch(/\n {2}attest:\n[\s\S]*?\n {4}needs: \[build, e2e\]\n/);
    expect(release).toMatch(/\n {2}publish:\n[\s\S]*?\n {4}needs: attest\n/);
    expect(release).toContain('for f in parts/*/dist.sha256; do cmp dist.sha256 "$f"; done');
    expect(release.match(/actions\/attest-build-provenance@/g)).toHaveLength(1);
    expect(release.split('\n  attest:\n')[1]?.split('\n  publish:\n')[0]).toContain('actions/attest-build-provenance@');
    // The fingerprint is taken from the package itself, and an empty one can't pass.
    expect(release).toContain('tar -xzf slancio-build.tgz -C packaged dist');
    expect(
      release.match(/LC_ALL=C sort -z \| xargs -0 sha256sum\) > dist\.sha256 && test -s dist\.sha256/g),
    ).toHaveLength(2);
    expect(release, 'no status function that would let a failed job through').not.toMatch(
      /if: [^\n]*(always\(\)|cancelled\(\)|failure\(\))/,
    );
    // The build job still lints, type-checks, runs the unit tests and builds; only the browser test moved out.
    for (const step of ['npm run lint', 'npm run build', 'npm test']) expect(release, step).toContain(step);
    // The browser download is retried, and still fails the image after the third try.
    expect(read('.devcontainer/Dockerfile')).toMatch(
      /for try in 1 2 3; do[\s\S]*?playwright install --with-deps chromium && break;[\s\S]*?\[ "\$try" = 3 \] && exit 1;/,
    );
  });

  it('runs CI once per change: on every pull request, and on pushes to main only', () => {
    const on = read('.github/workflows/ci.yml').match(/^on:\n((?: {2}.*\n)+)/m)?.[1];
    expect(on).toBe('  push:\n    branches: [main]\n  pull_request:\n');
  });

  it('CodeQL and the dependency audit also run on a weekly schedule, so unchanged code meets new advisories', () => {
    // One day a week, at a set hour, off the busy top of the hour (minute 1-59).
    const weekly = (file: string) => {
      const cron = read(`.github/workflows/${file}`).match(/^ {2}schedule:\n {4}- cron: '(\d+) (\d+) \* \* ([0-6])'$/m);
      return cron !== null && Number(cron[1]) >= 1 && Number(cron[1]) <= 59 && Number(cron[2]) <= 23;
    };
    expect(weekly('codeql.yml'), 'codeql.yml runs weekly').toBe(true);
    // The weekly audit runs exactly the audit commands CI runs on every change, not a weaker copy.
    const audits = [...read('.github/workflows/ci.yml').matchAll(/^\s+(npm audit (?!signatures)\S.*)$/gm)].map(
      (m) => m[1],
    );
    expect(audits).toEqual(['npm audit --audit-level=high', 'npm audit --prefix deploy --audit-level=high']);
    const lines = (file: string) =>
      read(`.github/workflows/${file}`)
        .split('\n')
        .map((line) => line.trim());
    // `run: <command>` on one line, or the command alone on a line of a `run: |` block.
    const runs = (file: string, a: string) => lines(file).some((l) => l === a || l === `run: ${a}`);
    const scheduled = readdirSync('.github/workflows').filter(
      (file) => weekly(file) && audits.every((a) => runs(file, a ?? '')),
    );
    expect(scheduled, 'a weekly workflow runs both audits').toHaveLength(1);
    // Nothing quietly switches it off: no failure ignored, and no condition except "keep going when one audit fails".
    const audit = read(`.github/workflows/${scheduled[0]}`);
    expect(audit).not.toMatch(/continue-on-error|\|\|\s*true/);
    const conditions = [...audit.matchAll(/^\s*if:\s*(.*)$/gm)].map((m) => m[1]);
    const keepGoing = ['$', '{{ !cancelled() }}'].join('');
    expect(
      conditions.every((c) => c === keepGoing),
      `conditions: ${conditions.join(', ')}`,
    ).toBe(true);
  });

  it('type-checks the tests: the root tsconfig.json names every project `npm run check` checks, tests included', () => {
    const check: string = JSON.parse(read('package.json')).scripts.check;
    const checked = [...check.matchAll(/tsc --noEmit -p (\S+)/g)].map((m) => `./${m[1]}`).sort();
    const refs = (JSON.parse(read('tsconfig.json')).references as { path: string }[]).map((r) => r.path).sort();
    expect(checked).toContain('./tsconfig.test.json');
    expect(refs).toEqual(checked);
    // Every test file is in the test project.
    expect(JSON.parse(read('tsconfig.test.json')).include).toContain('test');
  });
});

/** What the release package holds: the paths after `tar -czf slancio-build.tgz` in release.yml. */
const packaged = (): string[] => {
  const m = read('.github/workflows/release.yml').match(/tar -czf slancio-build\.tgz ((?:[^\n]*\\\n)*[^\n]*)/);
  return (m?.[1] ?? '').split(/\s+/).filter((p) => p && p !== '\\');
};
/** The files a script runs, followed through its relative imports (type-only imports are erased, so not followed). */
function runs(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const m of read(file).matchAll(/^(?:import|export)\s+(type\s+)?(?:[^;]*?\sfrom\s+)?'(\.[^']+)'/gm))
    if (!m[1]) runs(normalize(join(dirname(file), m[2] ?? '')), seen);
  return seen;
}

describe('recipe import in the release package', () => {
  it('packages the import script and its runbook wrapper, with everything the script runs', () => {
    const list = packaged();
    expect(list).toContain('scripts/octopus-deploy.sh');
    for (const f of ['scripts/recipe-import.ts', 'scripts/octopus-recipe-import.sh'])
      expect(list, `the release package must include ${f}`).toContain(f);
    const files = [...runs('scripts/recipe-import.ts')];
    expect(files).toContain('src/shared/recipes/exportcheck.ts');
    expect(files).toContain('src/worker/recipesdb.ts');
    for (const f of files)
      expect(
        list.some((p) => f === p || f.startsWith(`${p}/`)),
        `${f} is run by the import but not packaged`,
      ).toBe(true);
  });

  it('runs from the packaged files alone, with Node alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'slancio-package-'));
    try {
      // The built site and Worker are not needed by the import (and are not built for this test).
      for (const p of packaged().filter((p) => !/^dist/.test(p)))
        if (existsSync(p)) cpSync(p, join(dir, p), { recursive: true });
      const doc = JSON.parse(read('test/recipes/export/made-up-export.json'));
      writeFileSync(join(dir, 'export.json'), JSON.stringify({ ...doc, cofid_sha256: 'ab'.repeat(32) }));
      const out = execFileSync(
        process.execPath,
        ['--no-warnings', 'scripts/recipe-import.ts', '--check', join(dir, 'export.json')],
        { cwd: dir, env: { PATH: process.env.PATH ?? '' }, stdio: 'pipe' },
      ).toString();
      expect(out).toContain(`${doc.recipes.length} recipes`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('gives the runbook its own D1-only token, read by name, and only to the import', () => {
    const script = read('scripts/octopus-recipe-import.sh');
    for (const name of [
      'Slancio.Target',
      'Slancio.D1Id',
      'Cloudflare.AccountId',
      'Slancio.RecipeImportToken',
      'Slancio.RecipeSwitchBack',
      'Octopus.Action.Package[slancio-recipes].ExtractedPath',
    ])
      expect(script, name).toContain(`get_octopusvariable "${name}"`);
    expect(script, 'never the deploy token').not.toContain('Cloudflare.ApiToken');
    expect(script).toMatch(/^set -euo pipefail$/m);
    const flags = String.raw`[^;&|\n]*\s-[a-zA-Z]*`;
    expect(script).not.toMatch(new RegExp(String.raw`\bset\b${flags}[xa]`));
    expect(script).not.toMatch(new RegExp(String.raw`\bset\b${flags}o\s+(?:xtrace|allexport)\b`));
    expect(script).not.toMatch(new RegExp(String.raw`\b(?:declare|typeset)\b${flags}x`));
    expect(script).not.toMatch(/^#![^\n]*\s-[a-zA-Z]*x/);
    expect(script, 'no export of anything').not.toMatch(/(?:^|[;&|])\s*export\s/m);
    // The token and ids are given to the import command alone.
    const uses = script.split('\n').filter((l) => l.includes('"$token"'));
    expect(uses).toEqual(['CLOUDFLARE_API_TOKEN="$token" CLOUDFLARE_ACCOUNT_ID="$account" SLANCIO_D1_ID="$d1_id" \\']);
    expect(script).toMatch(/SLANCIO_D1_ID="\$d1_id" \\\n {2}node --no-warnings scripts\/recipe-import\.ts /);
    // The runbook doc names the same variables.
    const doc = read('docs/recipes-import.md');
    for (const name of [
      'Slancio.D1Id',
      'Cloudflare.AccountId',
      'Slancio.RecipeImportToken',
      'Slancio.RecipeSwitchBack',
    ])
      expect(doc, name).toContain(name);
  });
});

describe('the docs say what the code does (final review, docs)', () => {
  it('the recipe import doc names the tool version the importer takes, and main_protein', async () => {
    const { TOOL_VERSION } = await import('../../src/shared/recipes/exportcheck.ts');
    const doc = read('docs/recipes-import.md');
    expect(doc).toContain(`only \`"${TOOL_VERSION}"\` is accepted`);
    expect(doc).toContain(`an export from any tool version but \`${TOOL_VERSION}\``);
    expect(doc).toContain('`main_protein`');
  });
  it('the data model’s plan and body log name no check-in cards, guide text, blood results or dismissed cards', () => {
    const doc = read('docs/data-model.md');
    for (const gone of ['check-in cards', 'guide text', 'blood results', 'dismissed cards'])
      expect(doc, gone).not.toContain(gone);
    expect(doc).toContain('| `body` | Measurements (waist, hips, chest, upper arm, thigh) |');
  });
  it('the data model’s shares table has no protein column (the protein share went in batch J)', () => {
    expect(read('docs/data-model.md')).toContain('`shares (user, workouts, tops, target, names, updated)`');
  });
});
