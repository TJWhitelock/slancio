// The build environment stays the same everywhere and stays locked down. These checks fail a pull request that
// would let the Dev Container, CI and the release drift apart, or quietly weaken the container's hardening.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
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
      'package-lock.json',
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

  it('pins every GitHub Action to a full commit', () => {
    for (const file of readdirSync('.github/workflows')) {
      for (const [, ref] of read(`.github/workflows/${file}`).matchAll(/uses:\s*\S+@(\S+)/g))
        expect(ref, `${file}: ${ref}`).toMatch(/^[a-f0-9]{40}$/);
    }
  });
});
