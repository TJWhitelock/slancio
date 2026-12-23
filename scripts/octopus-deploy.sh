#!/usr/bin/env bash
# Octopus Deploy runs this to deploy one release to one environment. It travels inside the release package, so
# the deploy steps are reviewed in pull requests like any other code, and Octopus only holds the settings. Octopus
# starts it through scripts/verify-provenance.sh, held in Octopus itself, which first checks that the package was
# built and attested by release.yml on main, and runs this only from that checked copy.
#
# Octopus project variables it reads, each scoped to an Octopus environment:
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
  staging) d1_var=SLANCIO_D1_ID_STAGING; env_flag=(--env staging) ;;
  production) d1_var=SLANCIO_D1_ID; env_flag=(--env=) ;; # the top-level (production) settings
  *) echo "Slancio.Target must be staging or production, not '$target'." >&2; exit 1 ;;
esac
echo "Deploying release package to $target. Bundle checksum (compare with the GitHub run that built it):"
sha256sum dist-worker/index.js

# Only the Cloudflare tool (deploy/), at exact locked versions, with no package's install script run. The token is
# given to the deploy command alone, not to the rest of this script or anything it installs.
npm ci --prefix deploy --ignore-scripts --no-audit --no-fund
env "$d1_var=$d1_id" node --no-warnings scripts/deploy-config.ts "$target" # the database id goes to this step only
CLOUDFLARE_API_TOKEN="$token" CLOUDFLARE_ACCOUNT_ID="$account" deploy/node_modules/.bin/wrangler deploy \
  dist-worker/index.js --no-bundle -c wrangler.deploy.jsonc "${env_flag[@]}"
rm -f wrangler.deploy.jsonc
