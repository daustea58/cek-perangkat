#!/usr/bin/env bash
# Jalankan Cek Perangkat ke GitHub lalu (opsional) deploy ke Netlify.
#
# Prasyarat login sekali saja:
#   gh auth login                 # atau: export GH_TOKEN=ghp_xxx
#   export NETLIFY_AUTH_TOKEN=xxx # hanya untuk deploy langsung via Netlify CLI
#
# Pemakaian:
#   ./scripts/deploy-github.sh [nama-repo]
#   NETLIFY_SITE_ID=xxx NETLIFY_AUTH_TOKEN=yyy ./scripts/deploy-github.sh [nama-repo] --deploy
set -euo pipefail
cd "$(dirname "$0")/.."

REPO_NAME="${1:-cek-perangkat}"
shift || true
DO_DEPLOY=""
for arg in "$@"; do
  case "$arg" in
    --deploy) DO_DEPLOY="1" ;;
  esac
done

if ! command -v gh >/dev/null 2>&1; then
  echo "gh (GitHub CLI) tidak ditemukan. Install dulu." >&2
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "Belum login GitHub. Jalankan: gh auth login" >&2
  exit 1
fi

if [ ! -d .git ]; then
  git init -b main
  git add -A
  git -c user.name="MawHub" -c user.email="mawhub@local" commit -m "Cek Perangkat: pembaca spesifikasi perangkat + Netlify Functions"
  echo ">> repo git lokal dibuat"
fi

OWNER="$(gh api user --jq .login)"
FULL="$OWNER/$REPO_NAME"

if gh repo view "$FULL" >/dev/null 2>&1; then
  echo ">> repo $FULL sudah ada"
  if ! git remote get-url origin >/dev/null 2>&1; then
    git remote add origin "https://github.com/$FULL.git"
  fi
else
  echo ">> membuat repo $FULL…"
  gh repo create "$REPO_NAME" --public --source=. --remote=origin --push
fi

git branch -M main
echo ">> push ke origin/main…"
git push -u origin main

echo ">> selesai: https://github.com/$FULL"

if [ -n "$DO_DEPLOY" ]; then
  if [ -z "${NETLIFY_AUTH_TOKEN:-}" ]; then
    echo "NETLIFY_AUTH_TOKEN belum diset, deploy langsung dilewati." >&2
    exit 1
  fi
  if [ -n "${NETLIFY_SITE_ID:-}" ]; then
    mkdir -p .netlify
    printf '{"siteId":"%s"}\n' "$NETLIFY_SITE_ID" > .netlify/state.json
  fi
  echo ">> deploy ke Netlify…"
  npx netlify deploy --prod --dir=public --functions=netlify/functions --functions-bundle=esbuild
fi
