# Slancio

A private, phone-first daily planner for training, food and study. It is built with TypeScript and React and runs on Cloudflare's free plan.

- **Login with two-factor** comes from Cloudflare Access, which sits in front of everything.
- **The server** (a Cloudflare Worker) checks that login again on every request, then serves the app or the signed-in person's data.
- **Each person has their own account.** It starts blank, and on first sign-in they either **import a profile** file or **set up a plan** in a two-minute guided setup. Nobody can see anyone else's data.
- **Data is stored** in a Cloudflare D1 database, so it follows each person to any device. The phone also keeps an offline copy.

Until its settings are filled in, the site refuses all visitors. If a setting is missing or wrong, it stays locked, not open.

## Security

| Layer | What it does |
|---|---|
| Cloudflare Access + two-factor | Strangers only ever reach Cloudflare's sign-in page |
| Server sign-in check | Every request's sign-in token is verified again (signature, app, expiry, allowed email). Missing settings lock the site |
| Per-person data | Every database query is limited to the signed-in email, using bound parameters (no SQL injection) |
| Account label on every save | A save queued on a phone for one person can never land in another person's account |
| Same-site writes only | Other websites can't make changes using someone's sign-in |
| Size and shape limits | Oversized or malformed data is refused, and large uploads are cut off early. Everything is cleaned field by field, on the server before saving and in the app when loading |
| Versions set by the server | A save is refused if another device saved first; the app combines the two instead of overwriting |
| Rate limits | Each person can make a limited number of saves and loads a minute |
| Logging | Refused and failed requests are logged with a reason, never with emails or data |
| Strict content security policy | Only this site's own scripts and styles run: no inline code, no other websites, Trusted Types on |
| React | Shows everything people type as plain text, never as code |
| Supply chain | Versions pinned exactly, every release at least two weeks old, install scripts switched off (`.npmrc`), no runtime dependencies besides React. CI checks registry signatures and known vulnerabilities, and publishes a software bill of materials |
| No secrets in the code | Settings are Worker secrets and deploy credentials are Octopus sensitive variables; gitleaks runs before every commit and in CI; GitHub push protection |
| Code scanning | CodeQL (security queries) on every pull request, and the OpenSSF Scorecard weekly |
| Release pipeline | Protected `main` (pull requests, signed commits, passing checks); one build with signed provenance, verified before each deploy; staging first; production only after approval; deploy tokens limited to one Worker each |

**Who can see what:** Strangers see nothing. Each person sees only their own data. **You, as the account owner,** can read stored data through the Cloudflare dashboard, and the app says so on the welcome screen and in **Settings → Privacy**. If people want their data hidden even from you, ask Claude to add passphrase encryption. The catch is that a forgotten passphrase means the data can't be recovered.

**Offline copy:** The app and each person's latest data are kept on their phone so it works with no signal. That copy is protected by the phone's own lock. It is removed on sign-out, and after 14 days without reaching the server (unless it holds unsaved changes).

## What's in this folder

| Path | What it is |
|---|---|
| `src/app/` | The app (React + TypeScript): `views/` are the five tabs and setup, `components/` are shared pieces and the edit forms, `lib/` is the data, sync and plan logic |
| `src/worker/` | The server: sign-in check, data API, security headers |
| `src/shared/` | What both sides share: document names and limits, data types, the starter plan and the data cleaners |
| `docs/` | How it fits together: [architecture](docs/architecture.md), [data model](docs/data-model.md), [sync](docs/sync.md) |
| `src/sw.ts` | The offline helper. It keeps app files, never data |
| `public/` | Icons, home-screen manifest, robots.txt |
| `test/` | Unit and server tests (`npm test`), in a folder per area: `data`, `exercise`, `study`, `diet`, `goals`, `screens`, `social`, `server` |
| `e2e/` | The whole app in a real browser, with a made-up profile (`npm run e2e`) |
| `scripts/local.ts` | The private copy for your computer (`npm run local`) |
| `schema.sql` | The database table |
| `wrangler.jsonc` | Cloudflare settings, with no ids or secrets (filled in at deploy time by `scripts/deploy-config.ts`) |
| `.github/` | CI, CodeQL, Scorecard and release workflows, Dependabot, templates, code owners |
| `.devcontainer/` | The development environment, also used by CI and the release (Dev Containers and Codespaces) |
| `.githooks/`, `.gitleaks.toml` | The pre-commit secret scan and its rules |
| `SECURITY.md` | How to report a security problem |
| `.npmrc` | Install safety settings |

**To change the logo:** replace `public/icon.svg` and the PNG icons, and update the two colours in `src/app/components/Logo.tsx`.

## For developers

Open the project in its Dev Container (or a Codespace), so the code runs in the container rather than on your
computer, then install the locked versions with `npm ci`. Read [docs/architecture.md](docs/architecture.md) first. Then:

| Command | What it does |
|---|---|
| `npm run local` | Builds and runs a private copy at http://127.0.0.1:8787, signed in as a test person |
| `npm test` | Unit and server tests, including the attack probes from the security audit |
| `npm run e2e` | The whole app in a real browser. The Dev Container already has the browser; elsewhere, run `npx playwright install chromium` once first, or set `E2E_CHROME` to a Chrome binary |
| `npm run e2e:smoke` | Only the browser tests tagged `@smoke`: one key test per area, for a quick check before the full run |
| `npm run lint` | Biome lint and format check (`npm run format` fixes formatting) |
| `npm run check` | Type checks the app, the server and the tests separately |

There is no `npm run dev`: the app needs the server and its sign-in check, which `npm run local` provides.

### Making a change

- Keep the person's data out of the project. Tests use made-up data (`test/fixtures.ts`, `e2e/fixture.ts`); files
  named `*profile*.json`, `*setup*.json` or `*backup*.json` are ignored by git.
- Data changes go in `src/app/lib/changes/`, take the day explicitly, and get a test in `test/data/changes.test.ts`.
  Screens call them through `src/app/lib/actions.ts`.
- A new stored field needs a cleaner in `src/shared/model/validate.ts`; the server stores nothing the cleaner drops.
- New dependencies: pin an exact version at least two weeks old (`.npmrc` blocks install scripts).
- Before pushing: `npm run lint && npm run build && npm test && npm run e2e`. GitHub runs the same checks
  (`.github/workflows/ci.yml`).
- **Never put a secret, id, real email or personal data in any file.** The pre-commit hook and CI will refuse it,
  but don't rely on them. Developers have no deploy command: a release goes from the Release workflow to
  Octopus Deploy, which runs `scripts/octopus-deploy.sh`.
- Work on a branch and open a pull request; `main` only accepts reviewed, signed, passing changes.
