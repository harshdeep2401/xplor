#!/usr/bin/env bash
# Render build step: downloads a pinned Tailscale release (checked against its
# SHA-256) into server/.tailscale, for scripts/render-start.sh. Userspace mode
# needs no root and no system install. To upgrade: new VERSION, and SHA256 from
# https://pkgs.tailscale.com/stable/tailscale_<VERSION>_amd64.tgz.sha256
set -euo pipefail

VERSION=1.106.4
SHA256=b2ed0c7b6109669d690ceef57e9112a0fc24f45c5cafacdc2ae999a91d1050f1

DIR="$(cd "$(dirname "$0")/.." && pwd)/.tailscale"
rm -rf "$DIR"
mkdir -p "$DIR"
cd "$DIR"
curl -fsSL -o tailscale.tgz "https://pkgs.tailscale.com/stable/tailscale_${VERSION}_amd64.tgz"
echo "${SHA256}  tailscale.tgz" | sha256sum -c -
tar xzf tailscale.tgz --strip-components=1
rm tailscale.tgz
./tailscale version | head -1
