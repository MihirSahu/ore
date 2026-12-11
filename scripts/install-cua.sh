#!/usr/bin/env bash
# Installs the Cua CLI (no app, no sign-in, no telemetry) and builds the one
# helper its release leaves out: cua-netgw, the VM network gateway that local
# QEMU VMs need on macOS. Needs Go (brew install go).
set -euo pipefail

VERSION="${CUA_VERSION:-0.31.16}"
BIN="$HOME/.local/bin"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "==> Cua CLI $VERSION into $BIN"
curl -fsSL https://cua.ai/install.sh -o "$WORK/install.sh"
DO_NOT_TRACK=1 sh "$WORK/install.sh" --cli-only --yes --no-onboarding --no-modify-path --version "$VERSION"

echo "==> cua-netgw from source (tag cua-sdk-v$VERSION)"
git clone -q --depth 1 --branch "cua-sdk-v$VERSION" --filter=blob:none --sparse https://github.com/trycua/cua.git "$WORK/cua"
git -C "$WORK/cua" sparse-checkout set libs/cua/netgw
(cd "$WORK/cua/libs/cua/netgw" && CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o "$BIN/cua-netgw" ./cmd/cua-netgw)
codesign --force --sign - --identifier ai.cua.netgw "$BIN/cua-netgw"

echo "==> Check"
"$BIN/cua" --version
"$BIN/cua-netgw" -version
"$BIN/cua" runtime doctor | grep -E '^(qemu|lume)' || true
echo "Add $BIN to PATH if it isn't already."
