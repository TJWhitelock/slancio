#!/usr/bin/env bash
# The script Octopus Deploy runs for the deploy and for the "Import recipes" runbook. It is held in Octopus as an
# inline script, not taken from the release package, because a script inside a package can't vouch for that
# package. It checks that the slancio package is one this repo's release workflow (.github/workflows/release.yml)
# built, tested and attested on main, on a GitHub-hosted machine, and only then unpacks that same file and runs the
# package's own script: scripts/octopus-deploy.sh for a deployment, scripts/octopus-recipe-import.sh for the runbook
# named "Import recipes". Anything else stops here, before any token is read.
#
# How it checks: the package's sha256 is looked up in GitHub's attestations API (no sign-in needed for a public
# repo). The GitHub CLI, downloaded at a pinned version and checked against a pinned SHA-256, verifies what comes back
# against Sigstore's public trust root with the rules release.yml applies before upload (repo, workflow, branch,
# GitHub-hosted machine). The certificate must also carry the repo's and owner's numeric ids, which a renamed or
# re-registered repo name can't copy. The CLI is given no token.
#
# Octopus variables it reads:
#   Octopus.Action.Package[slancio].PackageFilePath   the slancio package file (Octopus sets this for a referenced
#                                                     package named "slancio", not extracted)
#   Octopus.Runbook.Name, Octopus.Release.Number      which of the two it is running (Octopus sets these)
#   Slancio.GitHubReadToken                           optional (sensitive): a token that can only read public repos,
#                                                     for GitHub's hourly limit on anonymous calls; sent in a header
#                                                     read from a file descriptor, never given to the CLI
# get_octopusvariable is provided by Octopus. The package's own script reads its settings itself, as before.
set -euo pipefail

# Which copy ran (security E-12): Octopus runs a copy pasted in by hand, so the first line of every run is that copy's
# own sha256. Compare it with `sha256sum scripts/verify-provenance.sh` in the repo after any change to either.
echo "verify-provenance sha256 $(sha256sum "${BASH_SOURCE[0]}" | cut -d' ' -f1)"

repo=TJWhitelock/slancio
repo_id=1484826036
owner_id=86082672
workflow="$repo/.github/workflows/release.yml"
ref=refs/heads/main
gh_version=2.103.3
gh_sha256=4c806978ffce1cec70853302a56d70ac6da4f19bae7adca4e1a8ab00633dd91d

stop() {
  echo "$1 Nothing from the package was run." >&2
  exit 1
}

for tool in curl jq tar sha256sum; do
  command -v "$tool" > /dev/null || stop "This worker has no $tool."
done
[ "$(uname -m)" = x86_64 ] || stop "The pinned GitHub CLI is for 64-bit Intel/AMD Linux; this worker is $(uname -m)."

# 1. What it is running.
runbook="$(get_octopusvariable "Octopus.Runbook.Name")"
release="$(get_octopusvariable "Octopus.Release.Number")"
if [ -n "$runbook" ]; then
  [ "$runbook" = "Import recipes" ] || stop "This step runs only in the deploy and the \"Import recipes\" runbook, not \"$runbook\"."
  inner=scripts/octopus-recipe-import.sh
elif [ -n "$release" ]; then
  inner=scripts/octopus-deploy.sh
else
  stop "This step runs only in the deploy and the \"Import recipes\" runbook."
fi

# 2. A private copy of the package: what is checked is what is run.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
package="$(get_octopusvariable "Octopus.Action.Package[slancio].PackageFilePath")"
[ -n "$package" ] && [ -f "$package" ] \
  || stop "No slancio package file: add the package slancio to this step as a referenced package named slancio, not extracted."
cp "$package" "$work/slancio.tar.gz"
digest="$(sha256sum "$work/slancio.tar.gz" | cut -d' ' -f1)"
[[ "$digest" =~ ^[0-9a-f]{64}$ ]] || stop "Couldn't take the package's sha256."
echo "slancio package ${release:-for the runbook}: sha256 $digest"

# 3. Its attestation, from GitHub. Where the bundle comes from doesn't matter: only a genuine signature passes step 5.
token="$(get_octopusvariable "Slancio.GitHubReadToken")"
lookup() {
  local url="https://api.github.com/repos/$repo/attestations/sha256:$digest?predicate_type=provenance&per_page=100"
  local args=(-sS --proto '=https' --tlsv1.2 --connect-timeout 10 --max-time 60 --retry 2
    -H 'Accept: application/vnd.github+json' -H 'X-GitHub-Api-Version: 2022-11-28'
    -o "$work/attestations.json" -w '%{http_code}')
  if [ -n "$token" ]; then
    curl "${args[@]}" -H @<(printf 'Authorization: Bearer %s\n' "$token") "$url" || true
  else
    curl "${args[@]}" "$url" || true
  fi
}
code="$(lookup)"
case "$code" in
  200) ;;
  404) stop "GitHub has no attestation for this package, so it wasn't built by $workflow." ;;
  403 | 429) stop "GitHub refused the attestation lookup (HTTP $code), most likely its hourly limit for anonymous calls. Run it again later, or set Slancio.GitHubReadToken." ;;
  *) stop "Couldn't look up the package's attestation on GitHub (HTTP $code)." ;;
esac
jq -c '.attestations[]? | .bundle | objects' "$work/attestations.json" > "$work/bundles.jsonl" 2> /dev/null \
  || stop "Couldn't read GitHub's answer."
[ -s "$work/bundles.jsonl" ] || stop "GitHub's answer holds no attestation bundle for this package."

# 4. The GitHub CLI, at its pinned version, used only if its checksum matches.
curl -fsSL --proto '=https' --tlsv1.2 --connect-timeout 10 --max-time 300 --retry 3 -o "$work/gh.tar.gz" \
  "https://github.com/cli/cli/releases/download/v${gh_version}/gh_${gh_version}_linux_amd64.tar.gz" \
  || stop "Couldn't download the GitHub CLI."
[ "$(sha256sum "$work/gh.tar.gz" | cut -d' ' -f1)" = "$gh_sha256" ] \
  || stop "The GitHub CLI download doesn't match its pinned checksum."
tar -xzf "$work/gh.tar.gz" -C "$work" "gh_${gh_version}_linux_amd64/bin/gh"
gh="$work/gh_${gh_version}_linux_amd64/bin/gh"

# 5. The check. With --bundle the CLI needs no sign-in; it is given no token and none of the worker's gh settings.
env -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GH_HOST \
  GH_CONFIG_DIR="$work/gh-config" GH_NO_UPDATE_NOTIFIER=1 GH_PROMPT_DISABLED=1 NO_COLOR=1 \
  "$gh" attestation verify "$work/slancio.tar.gz" --bundle "$work/bundles.jsonl" --repo "$repo" \
  --signer-workflow "$workflow" --source-ref "$ref" --deny-self-hosted-runners \
  --cert-oidc-issuer https://token.actions.githubusercontent.com --predicate-type https://slsa.dev/provenance/v1 \
  --format json > "$work/verified.json" \
  || stop "The package's attestation didn't verify: it wasn't built by $workflow on $ref."

# 6. Every verified certificate names this repo and owner by id, the workflow on main, and a GitHub-hosted machine.
built="$(jq -er --arg san "https://github.com/$workflow@$ref" --arg rid "$repo_id" --arg oid "$owner_id" '
  if type == "array" and length > 0 and all(.[]; .verificationResult.signature.certificate
      | .subjectAlternativeName == $san and .sourceRepositoryIdentifier == $rid
        and .sourceRepositoryOwnerIdentifier == $oid and .runnerEnvironment == "github-hosted")
  then .[0].verificationResult.signature.certificate | "commit \(.sourceRepositoryDigest), run \(.runInvocationURI)"
  else empty end' "$work/verified.json" 2> /dev/null)" \
  || stop "The verified attestation isn't for $repo (repo id $repo_id, owner id $owner_id) on $ref."
echo "Verified: built and attested by $workflow on $ref ($built)."

# 7. Unpack the checked copy and run the package's script from it, in this shell's environment so it can still read
#    Octopus's variables. A subshell, so its cd and settings stay its own.
mkdir "$work/package"
tar -xzf "$work/slancio.tar.gz" -C "$work/package"
[ -f "$work/package/$inner" ] && [ ! -L "$work/package/$inner" ] || stop "The verified package has no $inner."
echo "Running $inner from the verified package."
# shellcheck source=/dev/null
(source "$work/package/$inner")
