# Architecture

Slancio is one Cloudflare Worker that serves a React app and a small JSON API, with a D1 (SQLite) database behind it.
Cloudflare Access sits in front of everything and handles sign-in with two-factor.

```
phone ──► Cloudflare Access (sign-in, MFA) ──► Worker ──► D1 table "docs"
             adds a signed token                 │
                                                 └─► static app files (dist/)
```

## Folders

| Path | What it holds | May import from |
|---|---|---|
| `src/shared/limits.ts` | Document names and size limits | nothing |
| `src/shared/social.ts` | Social's rules: what an @handle, a display name and a search may be, and what the weekly card and the share switches may hold | `src/shared` only |
| `src/shared/lists.ts` | Shopping lists' rules: what a list, an item and a change may be, and how changes merge | `src/shared` only |
| `src/shared/model/` | Data types, the starter plan, date helpers, the cleaners (`validate.ts`) and the day-by-day merge | `src/shared` only |
| `src/worker/` | The server: `index.ts` (headers, routing, logging), `access.ts` (checks the Access token), `api.ts` (one function per route), `gen.ts` (the delete count that stops old copies coming back), `social.ts`, `socialdb.ts`, `cards.ts`, `pics.ts` and `posts.ts` (Social: profiles, follows and blocks, what a delete does to them, the weekly cards and who may see them, profile pictures, and the feed with its kudos and comments), `lists.ts` and `listsdb.ts` (shared shopping lists), `tables.ts` (making a group of tables in one statement when they are already there) | `src/shared` only (enforced by `tsconfig.worker.json`) |
| `src/app/lib/` | App state and logic, with no React | `src/shared`, other `lib` files |
| `src/app/lib/changes/` | Every change to the data, one file per area. Each takes the day it changes and returns an outcome; none touches the screen | `docs.ts`, `plan.ts`, `src/shared` |
| `src/app/components/`, `src/app/views/` | React. `views/` are the five tabs and setup; `components/sheets/` are the edit forms | anything in `src/app/lib` |
| `test/` | Unit and server tests (Vitest), in a folder per area (data, exercise, study, diet, goals, screens, social, server) | |
| `e2e/` | The whole app in a real browser (Playwright), with a made-up profile | |

## App modules (`src/app/lib`)

| File | Job |
|---|---|
| `events.ts` | `emit()` after any change; React re-renders through `useSyncExternalStore(subscribe, getVersion)` |
| `storage.ts` | Every `localStorage` call, wrapped so a full or blocked storage never breaks the app |
| `docs.ts` | The signed-in person's documents in memory and on the phone: `cfg()`, `body()`, `readDay()`, `editDay()`, `save()` |
| `journal.ts` | What changed here and has not reached the account yet (see [sync.md](sync.md)) |
| `sync.ts` | Loading from and saving to the account, sign-in expiry, deleting (at once), signing out |
| `ui.ts` | Screen state (tab, day, open sheet), messages, Undo, the rest timer. Not the person's data |
| `actions.ts` | What a tap does: calls a change in `changes/` for the day on screen, then closes the sheet, shows a message or Undo |
| `plan.ts` | Reading the plan: what is scheduled, weekly targets, which workout is next, counting a day |
| `stats.ts`, `reminders.ts` | The Progress numbers and the Today reminders, as plain functions |
| `setup.ts`, `ics.ts`, `theme.ts` | The setup questions, the calendar file, light and dark colours |
| `social.ts` | Social: your @handle, the people you follow and who follow you, finding people, what you share and the cards of the people you follow. Loaded from the account when needed, never kept on the phone |
| `lists.ts` | Shopping lists: the lists, each one opened and the changes not yet sent, kept on the phone so a list works offline; sent in batches and asked again every 5 seconds while a list is open |
| `sharecard.ts` | Social, stage 2: builds your weekly card from your own data with the dated readers, and sends it when it changes; what Friends and a profile show of someone's card |

## Rules that keep it safe

- The server never trusts the app: every saved document is cleaned by the same `cleanDoc()` the app uses, and only
  known fields of the right type and size are stored.
- The account always comes from the Access token, never from the request. Every write must come from the same site
  and name the account it is for (`X-Slancio-Account`).
- Social names people to each other only by @handle and display name. The email each row is keyed on never leaves the
  server, and no name may hold an @. Search finds anyone (there is no switch for it), but never yourself, anyone
  blocked either way.
- The server never reads one person's documents for another. Each person's own app builds their weekly card and sends
  it; the server checks it against an allow-list (`parseCard`), keeps only the areas switched on, and shows it only
  through one permission check (`cards.ts readCard`): to the owner and their approved followers, with no block either
  way, neither paused by a delete, and only for the current week. Weight, measurements and meals have no place on it.
- React escapes all text. There is no `dangerouslySetInnerHTML`, and the Content Security Policy enforces Trusted Types.
- The person's data never goes in the project files or the zip. The e2e test uses a made-up profile (`e2e/fixture.ts`).

## Build and release

Everything that runs project code (npm install scripts, lint, tests, the bundler) runs inside the Dev Container
image, on developers' machines and in CI alike. The image is built on the shared hardened
[dev-base](https://github.com/TJWhitelock/dev-base) image, pinned to one exact build, and runs as a non-root user
with no extra privileges. The CLI CI uses to start it is installed from its own lockfile
(`tools/devcontainer-cli/`), and the image's test browser from `.devcontainer/playwright/`.
`test/server/toolchain.test.ts` keeps those versions in step and the container's hardening in place.

CI (`ci.yml`) scans the whole history for secrets, lints, type checks, runs the unit and browser tests, checks
package signatures and known vulnerabilities, and produces an SBOM. The browser test runs on pull requests in four
parts on four machines at once (every test, each part with its own server and database); the one required "Browser
test" check passes only when all four do. A push to main leaves the browser test to the release, which runs it on
that same commit. CodeQL and the OpenSSF Scorecard run alongside. CodeQL and the dependency audit (`audit.yml`,
CI's `npm audit` lines only) also run weekly, so code that hasn't changed is re-checked against newly published
vulnerabilities.

`release.yml` builds and tests the package, runs the whole browser test (again in four parts at once) on the same
commit, checks that every part tested exactly the files that were packaged (a fingerprint of each built file), and
only then attests the package's provenance, so an attested package is always a tested one. It verifies that
attestation and hands the package to Octopus Deploy, signing in with OpenID Connect so GitHub stores no Octopus key
and no Cloudflare credential.
Octopus deploys it to staging automatically and to production when promoted, running `scripts/octopus-deploy.sh`
from inside the package on a fresh worker, with package install scripts turned off. Octopus starts it through
`scripts/verify-provenance.sh`, which Octopus holds itself (a package can't vouch for itself): it looks up the
package's attestation on GitHub, verifies it with a pinned GitHub CLI against the same rules (this repo,
`release.yml`, `main`, a GitHub-hosted machine, and the repo's and owner's numeric ids), and only then unpacks that
checked copy and runs the script inside. A package anything else put in Octopus's feed never runs. The first line
it prints in every deploy log is the sha256 of the copy Octopus holds: before promoting, compare it with
`sha256sum scripts/verify-provenance.sh` on `main`, so a hand-pasted or edited copy shows. Database ids are filled into a
git-ignored copy of `wrangler.jsonc` at deploy time (`scripts/deploy-config.ts`).
