#!/usr/bin/env bash
# Octopus Deploy runs this to deploy one release to one environment. It travels inside the release package, so
# the deploy steps are reviewed in pull requests like any other code, and Octopus only holds the settings.
#
# Octopus project variables it reads (docs/github-setup.md, Part 5), each scoped to an Octopus environment:
#   Slancio.Target          "staging" or "production"
#   Slancio.D1Id            that environment's database id (sensitive)
#   Cloudflare.ApiToken     that environment's deploy token, allowed to deploy only that one Worker (sensitive)
#   Cloudflare.AccountId    your Cloudflare account id
# get_octopusvariable is provided by Octopus. Values marked sensitive are hidden in Octopus's logs.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

target="$(get_octopusvariable "Slancio.Target")"
d1_id="$(get_octopusvariable "Slancio.D1Id")"
token="$(get_octopusvariable "Cloudflare.ApiToken")"
account="$(get_octopusvariable "Cloudflare.AccountId")"

case "$target" in
  staging) export SLANCIO_D1_ID_STAGING="$d1_id"; env_flag=(--env staging) ;;
  production) export SLANCIO_D1_ID="$d1_id"; env_flag=(--env=) ;; # the top-level (production) settings
  *) echo "Slancio.Target must be staging or production, not '$target'." >&2; exit 1 ;;
esac
export CLOUDFLARE_API_TOKEN="$token" CLOUDFLARE_ACCOUNT_ID="$account"

echo "Deploying release package to $target. Bundle checksum (compare with the GitHub run that built it):"
sha256sum dist-worker/index.js

# Exact locked versions, and no package's install script runs on the machine holding the Cloudflare token.
npm ci --ignore-scripts --no-audit --no-fund
node --no-warnings scripts/deploy-config.ts "$target"
npx wrangler deploy dist-worker/index.js --no-bundle -c wrangler.deploy.jsonc "${env_flag[@]}"
rm -f wrangler.deploy.jsonc
