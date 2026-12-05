#!/bin/sh
# Pins the Dev Container base image to its current digest. Run it once, outside the Dev Container (which has no
# access to Docker, on purpose): in your WSL distribution, or in a new codespace before it switches to this container.
# After this, the build uses exactly that image until Dependabot proposes a newer one in a pull request.
set -e
FILE=.devcontainer/Dockerfile
IMAGE=$(sed -n 's/^FROM \([^ @]*\).*/\1/p' "$FILE")
# The first digest in the descriptor is the image index itself (covering every CPU type), not one platform's.
DIGEST=$(docker buildx imagetools inspect "$IMAGE" --format '{{json .Manifest}}' | grep -o '"digest":"sha256:[a-f0-9]*"' | head -n 1 | cut -d'"' -f4)
case "$DIGEST" in sha256:*) ;; *) echo "Could not read the digest for $IMAGE" >&2; exit 1 ;; esac
sed -i "s|^FROM .*|FROM ${IMAGE}@${DIGEST}|" "$FILE"
echo "Pinned $IMAGE to $DIGEST in $FILE. Commit the change."
