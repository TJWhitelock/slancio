# Slancio

A private, phone-first daily planner for training, food and study. It is built with TypeScript and React and runs on Cloudflare's free plan.

- **Login with two-factor** comes from Cloudflare Access, which sits in front of everything.
- **The server** (a Cloudflare Worker) checks that login again on every request, then serves the app or the signed-in person's data.
- **Each person has their own account.** It starts blank, and on first sign-in they either **import a profile** file or **set up a plan** in a two-minute guided setup. Nobody can see anyone else's data.
- **Data is stored** in a Cloudflare D1 database, so it follows each person to any device. The phone also keeps an offline copy.

Until every setting below is filled in, the site refuses all visitors. If a step goes wrong, it stays locked, not open.

Allow about 45 minutes for the first setup.

---

## Part A: Accounts and tools

1. **Create a Cloudflare account** at https://dash.cloudflare.com/sign-up.
2. **Turn on two-factor for your own Cloudflare login.** Go to My Profile, then Authentication, and add an authenticator app. Your account controls the site, so it needs the strongest protection.
3. **Install Node.js 22 or newer** (the LTS version) from https://nodejs.org. If you already have another version, `nvm use` in this folder picks the right one (the project's `.nvmrc` says 22), and installing on an older version stops with a clear message.

## Part B: Try it on your computer (optional, 5 minutes)

Open the project in its Dev Container first (Part 1 of [docs/github-setup.md](docs/github-setup.md)), so the code runs inside the container rather than on your computer. Then, in its terminal:

4. Install exactly the tested versions of everything:
   ```
   npm ci
   ```
5. Run the tests (security, data cleaning and plan logic):
   ```
   npm test
   ```
6. Start a private copy on your computer, then open http://127.0.0.1:8787:
   ```
   npm run local
   ```
   You're signed in as a test person, so you'll see the setup screen. Nothing is kept when you stop it with Ctrl + C.

## Part C: Publish the code and deploy

Follow [docs/github-setup.md](docs/github-setup.md). In short:

- The code goes on GitHub as a **public** repository. It holds no secrets: database ids, Access settings, allowed
  emails and Cloudflare credentials live only in Cloudflare and Octopus Deploy's encrypted variables, and every commit is
  scanned for secrets before it is made, when it is pushed, and in CI.
- You work in a **Dev Container**, in GitHub Codespaces or in a WSL distribution cut off from Windows, so project
  code never runs directly on your computer. The container is built on the shared hardened
  [dev-base](https://github.com/TJWhitelock/dev-base) image and runs without root or extra privileges, and CI and
  the release build run in the same image.
- There are two copies of the site, **staging** and **production**, each with its own database and its own
  Cloudflare Access login with two-factor. Until a copy's settings are filled in, it refuses every visitor.
- GitHub Actions builds; **Octopus Deploy** deploys. Every change goes through a pull request and its checks, is
  built once with signed provenance, goes to staging automatically, and reaches production only when you promote
  it in Octopus.

## Part D: Each person's phone

19. In **Safari** (iPhone) or **Chrome** (Android), open the workers.dev address. Sign in with your email and the emailed code. The first time, you'll also set up two-factor: scan a QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, or the iPhone's Passwords app), or use Face ID.
20. **Add it to the home screen.** On iPhone, tap **Share**, then **Add to Home Screen**. On Android, open the ⋮ menu, then **Add to Home screen**. It then opens full screen like an app, with the Slancio icon.
21. On the welcome screen:
    - **Someone you made a profile for:** they tap **Import a profile** and choose the profile file. Send it by AirDrop or Messages rather than email, because some email filters treat attachments with suspicion. Their full plan loads and saves to their account.
    - **Anyone else:** tap **Set up my plan** and answer the questions. They can change everything later in **More**.

## Adding or removing a person

- **To add someone:** put their email in the production Access policy **and** in the Worker secret `ALLOWED_EMAILS` (Cloudflare dashboard → **Workers & Pages → slancio → Settings → Variables and Secrets**, with the full list). See steps 24 and 25 of [docs/github-setup.md](docs/github-setup.md). Both lists must include them. This is deliberate, so a mistake in one place doesn't let anyone in. Their account starts blank.
- **To remove someone:** take their email out of both lists. Their saved data stays in the database until it's deleted. They can delete it themselves first in **More → Backup and restore → Delete all my data**.
- **To give someone a ready-made plan:** in your own Slancio, go to **More → Backup and restore → Export my profile**, and send them the file. A profile holds only the plan (schedule, workouts, meals and targets), never logged days, weight or measurements.

## Day to day

- **No signal:** Everything still works. Changes are kept on the phone and saved to the account when the signal is back.
- **Sign-in expires:** A banner says so. Nothing is lost.
- **Sign out:** **More → Backup and restore → Sign out.** This also removes the copy on the phone. If someone else signs in on the same phone, the app checks with the server first and clears the previous person's copy before showing anything.
- **Two phones:** If the same month is changed on two devices, the changes are combined day by day and the person is told. For settings, the latest phone's version is kept, and it says so.
- **Backups:** Cloudflare can roll the database back up to 7 days on the free plan. For longer, use **More → Backup and restore → Save a backup file** now and then. Backup files hold health data in plain text, so keep them private.
- **Deleting:** Anyone can delete all their data in **More → Backup and restore → Delete all my data**.
- **Logs, once a week:** In the Cloudflare dashboard, open Workers & Pages, then **slancio**, then **Logs**, to see refused or failed requests (no emails or data are logged). In Zero Trust, open **Logs → Access** to see sign-ins. On the free plan these are only kept for a short time, so look regularly, and save a copy if anything looks wrong.

## If something goes wrong

See [docs/runbook.md](docs/runbook.md): rolling back a release, a committed secret, a possible break-in, restoring
data, and vulnerable dependencies.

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

**Who can see what:** Strangers see nothing. Each person sees only their own data. **You, as the account owner,** can read stored data through the Cloudflare dashboard, and the app says so on the welcome screen and in **More → Your data and privacy**. If people want their data hidden even from you, ask Claude to add passphrase encryption. The catch is that a forgotten passphrase means the data can't be recovered.

**Offline copy:** The app and each person's latest data are kept on their phone so it works with no signal. That copy is protected by the phone's own lock. It is removed on sign-out, and after 14 days without reaching the server (unless it holds unsaved changes).

**Health data:** Slancio stores health information, which UK data protection law treats as special category data. Using it purely for yourself and your household is generally outside that law. If you offer accounts more widely, read the ICO's guidance on special category data first.

## Free plan use

A person using Slancio daily makes a few hundred requests a day. The free plan allows 100,000 Worker requests a day, 5 million database rows read and 100,000 written a day, and 500 MB per database. Each person uses about one database row per month of logs, and each person's storage is capped.

## What's in this folder

| Path | What it is |
|---|---|
| `src/app/` | The app (React + TypeScript): `views/` are the five tabs and setup, `components/` are shared pieces and the edit forms, `lib/` is the data, sync and plan logic |
| `src/worker/` | The server: sign-in check, data API, security headers |
| `src/shared/` | What both sides share: document names and limits, data types, the starter plan and the data cleaners |
| `docs/` | How it fits together: [architecture](docs/architecture.md), [data model](docs/data-model.md), [sync](docs/sync.md) |
| `src/sw.ts` | The offline helper. It keeps app files, never data |
| `public/` | Icons, home-screen manifest, robots.txt |
| `test/` | Unit and server tests, one file per module (`npm test`) |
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

Read [docs/architecture.md](docs/architecture.md) first. Then:

| Command | What it does |
|---|---|
| `npm run local` | Builds and runs a private copy at http://127.0.0.1:8787, signed in as a test person |
| `npm test` | Unit and server tests, including the attack probes from the security audit |
| `npm run e2e` | The whole app in a real browser. The Dev Container already has the browser; elsewhere, run `npx playwright install chromium` once first, or set `E2E_CHROME` to a Chrome binary |
| `npm run lint` | Biome lint and format check (`npm run format` fixes formatting) |
| `npm run check` | Type checks the app, the server and the tests separately |

There is no `npm run dev`: the app needs the server and its sign-in check, which `npm run local` provides.

### Making a change

- Keep the person's data out of the project. Tests use made-up data (`test/fixtures.ts`, `e2e/fixture.ts`); files
  named `*profile*.json`, `*setup*.json` or `*backup*.json` are ignored by git.
- Data changes go in `src/app/lib/changes/`, take the day explicitly, and get a test in `test/changes.test.ts`.
  Screens call them through `src/app/lib/actions.ts`.
- A new stored field needs a cleaner in `src/shared/model/validate.ts`; the server stores nothing the cleaner drops.
- New dependencies: pin an exact version at least two weeks old (`.npmrc` blocks install scripts).
- Before pushing: `npm run lint && npm run build && npm test && npm run e2e`. GitHub runs the same checks
  (`.github/workflows/ci.yml`).
- **Never put a secret, id, real email or personal data in any file.** The pre-commit hook and CI will refuse it,
  but don't rely on them. There is no deploy script on purpose: only the Release workflow deploys.
- Work on a branch and open a pull request; `main` only accepts reviewed, signed, passing changes. The full flow is
  under "Day to day" in [docs/github-setup.md](docs/github-setup.md).

## Licence

No licence is granted. The code is public so it can be read and reviewed, but all rights are reserved:
please don't copy, modify or redistribute it without permission.