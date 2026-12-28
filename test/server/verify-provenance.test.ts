// The Octopus step that checks the slancio package was built and attested by this repo's release workflow on main
// before running anything from it (scripts/verify-provenance.sh). Run here with stand-ins on PATH for curl, the
// GitHub CLI, sha256sum (for the CLI download only), uname and Octopus's get_octopusvariable, and made-up packages:
// no network, no real attestation.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = join(process.cwd(), 'scripts/verify-provenance.sh');
const read = (path: string) => readFileSync(path, 'utf8');
const pinned = (name: string): string => read(SCRIPT).match(new RegExp(`^${name}=(\\S+)$`, 'm'))?.[1] ?? '';
const REAL_SHA256SUM = execFileSync('bash', ['-c', 'command -v sha256sum']).toString().trim();
const sha256 = (file: string) => execFileSync(REAL_SHA256SUM, [file]).toString().split(' ')[0] ?? '';

const SAN = 'https://github.com/TJWhitelock/slancio/.github/workflows/release.yml@refs/heads/main';
const GOOD_CERT = {
  certificateIssuer: 'CN=sigstore-intermediate,O=sigstore.dev',
  subjectAlternativeName: SAN,
  runnerEnvironment: 'github-hosted',
  sourceRepositoryURI: 'https://github.com/TJWhitelock/slancio',
  sourceRepositoryRef: 'refs/heads/main',
  sourceRepositoryDigest: 'c0ffee'.padEnd(40, '0'),
  sourceRepositoryIdentifier: '1484826036',
  sourceRepositoryOwnerIdentifier: '86082672',
  runInvocationURI: 'https://github.com/TJWhitelock/slancio/actions/runs/example',
};
// GitHub's attestations API for this repo (in parts: the privacy test reads long slash-joined runs as possible keys).
const API = ['https://api.github.com/repos', 'TJWhitelock/slancio', 'attestations'].join('/');
const BUNDLE = { mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json', dsseEnvelope: { payload: 'e30=' } };

/** Writes an executable file. */
function tool(path: string, body: string) {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}`);
  chmodSync(path, 0o755);
}

let dir: string;
let bin: string;
let log: string;
let vars: Record<string, string>;
let env: Record<string, string>;

/** A made-up slancio package holding the two scripts the step may run; each notes that it ran, and where. */
function makePackage(path: string, label: string) {
  const src = mkdtempSync(join(dir, 'pkg-src-'));
  mkdirSync(join(src, 'scripts'));
  for (const name of ['octopus-deploy.sh', 'octopus-recipe-import.sh'])
    writeFileSync(
      join(src, 'scripts', name),
      [
        'set -euo pipefail',
        'cd "$(dirname "$BASH_SOURCE")/.."',
        `echo "${label} ${name} in $(pwd) target=$(get_octopusvariable "Slancio.Target")" >> "$FAKE_LOG/inner"`,
        '[ -z "$(printenv FAKE_INNER_FAIL)" ] || exit 3',
        '',
      ].join('\n'),
    );
  execFileSync('tar', ['-czf', path, '-C', src, 'scripts']);
}

/** Runs the step as Octopus would, with the given Octopus variables. */
function run(extra: Record<string, string> = {}) {
  writeFileSync(
    join(dir, 'vars.tsv'),
    Object.entries(vars)
      .map(([k, v]) => `${k}\t${v}\n`)
      .join(''),
  );
  const r = spawnSync('bash', [SCRIPT], { cwd: dir, env: { ...env, ...extra }, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout };
}
const logged = (name: string) => (existsSync(join(log, name)) ? read(join(log, name)) : '');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'slancio-verify-'));
  bin = join(dir, 'bin');
  log = join(dir, 'log');
  mkdirSync(bin);
  mkdirSync(log);
  mkdirSync(join(dir, 'tmp'));

  // Octopus's get_octopusvariable: a function in Octopus, a command here. Unknown names give an empty value.
  tool(
    join(bin, 'get_octopusvariable'),
    'while IFS=$\'\\t\' read -r k v; do [ "$k" = "$1" ] && { printf \'%s\\n\' "$v"; exit 0; }; done < "$FAKE_VARS"; echo\n',
  );
  tool(join(bin, 'uname'), 'echo x86_64\n');
  // sha256sum: the real one, except that the CLI download can be made to match its pin (FAKE_GH_SHA).
  tool(
    join(bin, 'sha256sum'),
    `if [ "\${1##*/}" = gh.tar.gz ] && [ -n "\${FAKE_GH_SHA:-}" ]; then echo "$FAKE_GH_SHA  $1"; else exec "${REAL_SHA256SUM}" "$@"; fi\n`,
  );
  // curl: GitHub's attestations API answers FAKE_API_STATUS with FAKE_API_BODY; the CLI download is FAKE_GH_TARBALL.
  // Every call's arguments, and the content of any header read from a file, are logged.
  tool(
    join(bin, 'curl'),
    [
      'printf "%s\\n" "$@" >> "$FAKE_LOG/curl-args"',
      'out=; url=',
      'while [ $# -gt 0 ]; do',
      '  case "$1" in',
      '    -o) out="$2"; shift 2 ;;',
      '    -w | --proto | --connect-timeout | --max-time | --retry) shift 2 ;;',
      '    -H) case "$2" in @*) cat "$(printf %s "$2" | cut -c2-)" >> "$FAKE_LOG/header-files" ;; esac; shift 2 ;;',
      '    https://*) url="$1"; shift ;;',
      '    *) shift ;;',
      '  esac',
      'done',
      'case "$url" in',
      '  https://api.github.com/*) echo "$url" >> "$FAKE_LOG/api"; cp "$FAKE_API_BODY" "$out"; printf "%s" "$FAKE_API_STATUS" ;;',
      '  https://github.com/cli/cli/releases/download/*) echo "$url" >> "$FAKE_LOG/download"; [ -z "$FAKE_DOWNLOAD_FAIL" ] || exit 22; cp "$FAKE_GH_TARBALL" "$out" ;;',
      '  *) exit 6 ;;',
      'esac',
      '',
    ].join('\n'),
  );

  // The GitHub CLI stand-in, packed as the release tarball is: logs its arguments, its environment and the bundle file
  // it was given, then answers FAKE_GH_RESULT, or fails when FAKE_GH=fail. FAKE_SWAP replaces the package Octopus
  // downloaded while the check runs.
  const version = pinned('gh_version');
  const ghDir = join(dir, 'gh-src', `gh_${version}_linux_amd64`, 'bin');
  mkdirSync(ghDir, { recursive: true });
  tool(
    join(ghDir, 'gh'),
    [
      'printf "%s\\n" "$@" > "$FAKE_LOG/gh-args"',
      'env > "$FAKE_LOG/gh-env"',
      'sha256sum "$3" | cut -d" " -f1 > "$FAKE_LOG/gh-file-sha256"',
      'prev=; for a in "$@"; do [ "$prev" = --bundle ] && cp "$a" "$FAKE_LOG/gh-bundle"; prev="$a"; done',
      '[ -z "$FAKE_SWAP" ] || cp "$FAKE_SWAP" "$FAKE_PACKAGE"',
      '[ "$FAKE_GH" != fail ] || { echo "verification failed" >&2; exit 1; }',
      'cat "$FAKE_GH_RESULT"',
      '',
    ].join('\n'),
  );
  execFileSync('tar', ['-czf', join(dir, 'gh.tgz'), '-C', join(dir, 'gh-src'), `gh_${version}_linux_amd64`]);

  makePackage(join(dir, 'slancio.tar.gz'), 'verified');
  writeFileSync(join(dir, 'api.json'), JSON.stringify({ attestations: [{ bundle: BUNDLE, repository_id: 1 }] }));
  writeFileSync(
    join(dir, 'result.json'),
    JSON.stringify([{ verificationResult: { signature: { certificate: GOOD_CERT } } }]),
  );

  vars = {
    'Octopus.Action.Package[slancio].PackageFilePath': join(dir, 'slancio.tar.gz'),
    'Octopus.Release.Number': '1.0.130',
    'Octopus.Deployment.Id': 'Deployments-1',
    'Slancio.Target': 'staging',
  };
  env = {
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    HOME: dir,
    TMPDIR: join(dir, 'tmp'),
    FAKE_VARS: join(dir, 'vars.tsv'),
    FAKE_LOG: log,
    FAKE_API_STATUS: '200',
    FAKE_API_BODY: join(dir, 'api.json'),
    FAKE_GH_TARBALL: join(dir, 'gh.tgz'),
    FAKE_GH_SHA: pinned('gh_sha256'),
    FAKE_GH_RESULT: join(dir, 'result.json'),
    FAKE_PACKAGE: join(dir, 'slancio.tar.gz'),
  };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('verify-provenance: says which copy ran (security E-12)', () => {
  // Octopus runs a copy pasted in by hand. Its first line is its own sha256, so every deploy log shows which version
  // ran, to compare with this file's.
  const first = (out: string) => out.split('\n')[0];
  it('prints its own sha256 first, on a deploy that runs', () => {
    const { code, out, stdout } = run();
    expect(code, out).toBe(0);
    expect(first(stdout)).toMatch(/^verify-provenance sha256 [0-9a-f]{64}$/);
    expect(first(stdout)).toBe(`verify-provenance sha256 ${sha256(SCRIPT)}`);
  });
  it('and on one it refuses', () => {
    const { code, stdout } = run({ FAKE_API_STATUS: '404' });
    expect(code).toBe(1);
    expect(first(stdout)).toBe(`verify-provenance sha256 ${sha256(SCRIPT)}`);
  });
  it('the same when the script is sourced rather than run', () => {
    writeFileSync(
      join(dir, 'vars.tsv'),
      Object.entries(vars)
        .map(([k, v]) => `${k}\t${v}\n`)
        .join(''),
    );
    // A wrapper file that sources the script, so no shell command is built from a path (CodeQL).
    const sourceWrapper = join(dir, 'source-wrapper.sh');
    writeFileSync(sourceWrapper, 'source "$1"\n');
    const r = spawnSync('bash', [sourceWrapper, SCRIPT], { cwd: dir, env, encoding: 'utf8' });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(first(r.stdout)).toBe(`verify-provenance sha256 ${sha256(SCRIPT)}`);
  });
});

describe('verify-provenance: a package built and attested on main', () => {
  it('looks up exactly this package, verifies it with the release rules, then runs its deploy script', () => {
    const { code, out } = run();
    expect(code, out).toBe(0);
    const digest = sha256(join(dir, 'slancio.tar.gz'));
    expect(logged('api').trim()).toBe(`${API}/sha256:${digest}?predicate_type=provenance&per_page=100`);
    const args = logged('gh-args').trim().split('\n');
    expect(args.slice(0, 2)).toEqual(['attestation', 'verify']);
    const flag = (name: string) => args[args.indexOf(name) + 1];
    expect(flag('--repo')).toBe('TJWhitelock/slancio');
    expect(flag('--signer-workflow')).toBe('TJWhitelock/slancio/.github/workflows/release.yml');
    expect(flag('--source-ref')).toBe('refs/heads/main');
    expect(flag('--cert-oidc-issuer')).toBe('https://token.actions.githubusercontent.com');
    expect(flag('--predicate-type')).toBe('https://slsa.dev/provenance/v1');
    expect(args).toContain('--deny-self-hosted-runners');
    // The bundle GitHub returned, one per line, is what gh checks; the file it checks has this package's digest.
    expect(JSON.parse(logged('gh-bundle'))).toEqual(BUNDLE);
    expect(logged('gh-file-sha256').trim()).toBe(digest);
    // The deploy script ran from an unpacked copy, with Octopus's variables still readable.
    const inner = logged('inner').trim();
    expect(inner).toMatch(/^verified octopus-deploy\.sh in \S+ target=staging$/);
    expect(inner).not.toContain(` in ${dir} `);
    expect(out).toContain(`commit ${GOOD_CERT.sourceRepositoryDigest}`);
    expect(out).toContain(GOOD_CERT.runInvocationURI);
    // The CLI came from its pinned release.
    expect(logged('download').trim()).toBe(
      `https://github.com/cli/cli/releases/download/v${pinned('gh_version')}/gh_${pinned('gh_version')}_linux_amd64.tar.gz`,
    );
  });

  it('runs the recipe import script for the "Import recipes" runbook', () => {
    delete vars['Octopus.Deployment.Id'];
    delete vars['Octopus.Release.Number'];
    vars['Octopus.Runbook.Name'] = 'Import recipes';
    const { code, out } = run();
    expect(code, out).toBe(0);
    expect(logged('inner')).toMatch(/^verified octopus-recipe-import\.sh /);
  });

  it('runs what it checked, even if the downloaded file is replaced while it checks', () => {
    makePackage(join(dir, 'other.tar.gz'), 'swapped');
    const { code, out } = run({ FAKE_SWAP: join(dir, 'other.tar.gz') });
    expect(code, out).toBe(0);
    expect(logged('inner')).toMatch(/^verified octopus-deploy\.sh /);
  });

  it("fails the step when the package's own script fails", () => {
    const { code } = run({ FAKE_INNER_FAIL: '1' });
    expect(code).not.toBe(0);
    expect(logged('inner')).toMatch(/^verified /);
  });

  it('leaves nothing behind, whether it ran the script or refused', () => {
    expect(run().code).toBe(0);
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
    expect(run({ FAKE_GH: 'fail' }).code).not.toBe(0);
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);
  });
});

describe('verify-provenance: anything else runs nothing', () => {
  const refused = (extra: Record<string, string> = {}) => {
    const r = run(extra);
    expect(r.code, r.out).not.toBe(0);
    expect(logged('inner'), 'nothing from the package ran').toBe('');
    return r.out;
  };

  it('refuses a package GitHub has no attestation for', () => {
    expect(refused({ FAKE_API_STATUS: '404' })).toMatch(/no attestation/i);
    expect(logged('gh-args')).toBe('');
  });

  it('refuses when the verifier rejects the attestation (wrong repo, workflow, branch, machine or signature)', () => {
    expect(refused({ FAKE_GH: 'fail' })).toMatch(/didn't verify[^\n]*Nothing from the package was run/);
  });

  it("refuses a verified attestation whose repo or owner id isn't slancio's", () => {
    for (const change of [
      { sourceRepositoryIdentifier: '999' },
      { sourceRepositoryOwnerIdentifier: '999' },
      { subjectAlternativeName: SAN.replace('refs/heads/main', 'refs/heads/other') },
      { runnerEnvironment: 'self-hosted' },
    ]) {
      writeFileSync(
        join(dir, 'result.json'),
        JSON.stringify([{ verificationResult: { signature: { certificate: { ...GOOD_CERT, ...change } } } }]),
      );
      refused();
    }
    for (const body of ['[]', '{}', 'not json']) {
      writeFileSync(join(dir, 'result.json'), body);
      refused();
    }
  });

  it("refuses when GitHub's answer holds no bundle, or isn't readable", () => {
    for (const body of [{ attestations: [] }, { attestations: [{ bundle: null, bundle_url: 'https://x' }] }, {}]) {
      writeFileSync(join(dir, 'api.json'), JSON.stringify(body));
      refused();
    }
    writeFileSync(join(dir, 'api.json'), '<html>');
    refused();
    expect(logged('gh-args')).toBe('');
  });

  it('refuses when GitHub cannot be asked, and says how to get past its rate limit', () => {
    expect(refused({ FAKE_API_STATUS: '403' })).toContain('Slancio.GitHubReadToken');
    expect(refused({ FAKE_API_STATUS: '429' })).toContain('Slancio.GitHubReadToken');
    refused({ FAKE_API_STATUS: '500' });
    refused({ FAKE_API_STATUS: '000' });
  });

  it("never runs a GitHub CLI download that doesn't match its pinned checksum", () => {
    expect(refused({ FAKE_GH_SHA: '' })).toMatch(/checksum/i);
    expect(logged('gh-args')).toBe('');
  });

  it('refuses when the GitHub CLI cannot be downloaded', () => {
    expect(refused({ FAKE_DOWNLOAD_FAIL: '1' })).toMatch(/Couldn't download the GitHub CLI/);
    expect(logged('gh-args')).toBe('');
  });

  it('refuses a verified package whose script is a link, not a file', () => {
    const src = mkdtempSync(join(dir, 'link-'));
    mkdirSync(join(src, 'scripts'));
    writeFileSync(join(src, 'elsewhere.sh'), 'echo "linked ran" >> "$FAKE_LOG/inner"\n');
    symlinkSync('../elsewhere.sh', join(src, 'scripts', 'octopus-deploy.sh'));
    execFileSync('tar', ['-czf', join(dir, 'slancio.tar.gz'), '-C', src, 'scripts', 'elsewhere.sh']);
    expect(refused()).toMatch(/has no scripts\/octopus-deploy\.sh/);
  });

  it('refuses when there is no package file, or the verified package lacks the script', () => {
    vars['Octopus.Action.Package[slancio].PackageFilePath'] = join(dir, 'missing.tar.gz');
    refused();
    vars['Octopus.Action.Package[slancio].PackageFilePath'] = '';
    refused();
    const empty = mkdtempSync(join(dir, 'empty-'));
    writeFileSync(join(empty, 'readme'), 'x');
    execFileSync('tar', ['-czf', join(dir, 'slancio.tar.gz'), '-C', empty, 'readme']);
    vars['Octopus.Action.Package[slancio].PackageFilePath'] = join(dir, 'slancio.tar.gz');
    refused();
  });

  it('refuses any runbook but "Import recipes", and a run that is neither', () => {
    vars['Octopus.Runbook.Name'] = 'Something else';
    refused();
    delete vars['Octopus.Runbook.Name'];
    delete vars['Octopus.Deployment.Id'];
    delete vars['Octopus.Release.Number'];
    refused();
    expect(logged('api')).toBe('');
  });

  it('refuses a worker that is not 64-bit Intel/AMD Linux (the pinned CLI is for that)', () => {
    tool(join(bin, 'uname'), 'echo aarch64\n');
    refused();
  });
});

describe('verify-provenance: the optional GitHub token', () => {
  it('asks anonymously when no token is set', () => {
    expect(run().code).toBe(0);
    expect(logged('header-files')).toBe('');
  });

  it('sends the token only in a header read from a file, never on a command line or to the CLI', () => {
    vars['Slancio.GitHubReadToken'] = 'made-up-token-value';
    const { code, out } = run();
    expect(code, out).toBe(0);
    expect(logged('header-files')).toBe('Authorization: Bearer made-up-token-value\n');
    expect(logged('curl-args')).not.toContain('made-up-token-value');
    expect(logged('gh-env')).not.toContain('made-up-token-value');
    expect(logged('gh-args')).not.toContain('made-up-token-value');
    expect(out).not.toContain('made-up-token-value');
  });

  it('gives the CLI no GitHub token from the environment either', () => {
    expect(run({ GH_TOKEN: 'env-token-1', GITHUB_TOKEN: 'env-token-2' }).code).toBe(0);
    expect(logged('gh-env')).not.toMatch(/env-token-/);
  });
});

describe('verify-provenance: the script itself', () => {
  const script = read(SCRIPT);

  it('pins the GitHub CLI by version and SHA-256, and talks to GitHub over https only', () => {
    expect(pinned('gh_version')).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pinned('gh_sha256')).toMatch(/^[0-9a-f]{64}$/);
    // Each curl either carries the https-only flag itself or takes it from the lookup's argument list.
    expect(script).toMatch(/local args=\(-sS --proto '=https' /);
    const calls = script.split('\n').filter((l) => /^\s*curl /.test(l));
    expect(calls).toHaveLength(3);
    for (const line of calls) expect(line, line).toMatch(/--proto '=https'|^\s*curl "\$\{args\[@\]\}" /);
    expect(script).not.toContain('http://');
  });

  it('applies the same rules as the release workflow does before upload', () => {
    const release = read('.github/workflows/release.yml');
    expect(release).toMatch(/--signer-workflow "\$\{\{ github\.repository \}\}\/\.github\/workflows\/release\.yml"/);
    expect(release).toMatch(/gh attestation verify slancio-build\.tgz[^\n]*--source-ref refs\/heads\/main/);
    expect(pinned('repo')).toBe('TJWhitelock/slancio');
    expect(script).toContain('workflow="$repo/.github/workflows/release.yml"');
    expect(pinned('ref')).toBe('refs/heads/main');
  });

  it('is never inside the release package (a package cannot vouch for itself)', () => {
    const m = read('.github/workflows/release.yml').match(/tar -czf slancio-build\.tgz ((?:[^\n]*\\\n)*[^\n]*)/);
    const list = (m?.[1] ?? '').split(/\s+/);
    expect(list).toContain('scripts/octopus-deploy.sh');
    expect(list).toContain('scripts/octopus-recipe-import.sh');
    expect(list).not.toContain('scripts/verify-provenance.sh');
    expect(list).not.toContain('scripts');
  });

  it('holds nothing Octopus would replace in an inline script, and never traces or exports', () => {
    expect(script, 'Octopus substitutes #{...} in inline scripts').not.toContain('#{');
    expect(script).toMatch(/^set -euo pipefail$/m);
    const flags = String.raw`[^;&|\n]*\s-[a-zA-Z]*`;
    expect(script).not.toMatch(new RegExp(String.raw`\bset\b${flags}[xa]`));
    expect(script).not.toMatch(new RegExp(String.raw`\bset\b${flags}o\s+(?:xtrace|allexport)\b`));
    expect(script).not.toMatch(/(?:^|[;&|])\s*export\s/m);
  });
});
