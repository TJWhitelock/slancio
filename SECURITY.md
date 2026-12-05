# Security policy

## Reporting a vulnerability

Please report security problems **privately**, not in a public issue:
use **Security → Report a vulnerability** on this repository, or go straight to the [private reporting form](https://github.com/TJWhitelock/slancio/security/advisories/new) (GitHub private vulnerability reporting).

Include what you found, how to reproduce it, and what an attacker could do with it. You will get a reply within
7 days. Please give a reasonable time to fix the problem before sharing it.

## What is in scope

- The Worker (`src/worker/`): sign-in checks, the data API, headers.
- The app (`src/app/`): anything that could run someone else's code, leak one person's data to another,
  or keep data on a phone after sign-out.
- The build and release pipeline (`.github/workflows/`).

## How this project keeps secrets out of the code

No credentials, account ids or personal data are ever committed. Worker settings are Worker secrets, deploy
credentials are sensitive variables in Octopus Deploy (GitHub holds none), and every commit is scanned for secrets before it is made
(`.githooks/pre-commit`), in CI (`.github/workflows/ci.yml`) and by GitHub push protection.
See [docs/github-setup.md](docs/github-setup.md).
