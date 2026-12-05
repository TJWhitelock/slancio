#!/bin/sh
# Pins the Dev Container base image to the build its tag points to now, by writing that build's digest
# (sha256:...) after the image name in .devcontainer/Dockerfile. Dependabot normally does this in a weekly
# pull request; run this by hand only if those stop arriving. It asks the GitHub container registry
# directly (no Docker needed), so it works inside the codespace too. Commit the change it makes.
set -eu
FILE=.devcontainer/Dockerfile
IMAGE=$(sed -n 's/^FROM \([^ @]*\).*/\1/p' "$FILE") # e.g. ghcr.io/tjwhitelock/dev-base:1
case "$IMAGE" in ghcr.io/*:*) ;; *) echo "Expected a ghcr.io image with a tag in $FILE, found '$IMAGE'" >&2; exit 1 ;; esac
REPO=${IMAGE#ghcr.io/}
TAG=${REPO##*:}
REPO=${REPO%:*}

# Public images still need a short-lived anonymous token; no account or secret is involved.
TOKEN=$(curl -fsSL "https://ghcr.io/token?scope=repository:${REPO}:pull" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
[ -n "$TOKEN" ] || { echo "Could not get a registry token for $REPO" >&2; exit 1; }

# The digest of what the tag points to (the multi-platform index if there is one), as FROM ...@digest needs.
ACCEPT='application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json'
DIGEST=$(curl -fsSI -H "Authorization: Bearer $TOKEN" -H "Accept: $ACCEPT" "https://ghcr.io/v2/${REPO}/manifests/${TAG}" |
  tr -d '\r' | sed -n 's/^[Dd]ocker-[Cc]ontent-[Dd]igest: *\(sha256:[a-f0-9]\{64\}\)$/\1/p')
[ -n "$DIGEST" ] || { echo "Could not read the digest for $IMAGE" >&2; exit 1; }

if grep -q "^FROM ${IMAGE}@${DIGEST}\$" "$FILE"; then
  echo "Already pinned to the current build: $IMAGE@$DIGEST"
else
  sed -i "s|^FROM ${IMAGE}.*|FROM ${IMAGE}@${DIGEST}|" "$FILE"
  echo "Pinned $IMAGE to $DIGEST in $FILE. Run the tests, then commit the change."
fi
