#!/usr/bin/env bash
# Deploy Cek Perangkat ke Netlify.
# Pemakaian:
#   NETLIFY_AUTH_TOKEN=xxx ./scripts/deploy.sh            # preview (draft)
#   NETLIFY_AUTH_TOKEN=xxx ./scripts/deploy.sh --prod     # produksi
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${NETLIFY_AUTH_TOKEN:-}" ]; then
  echo "NETLIFY_AUTH_TOKEN belum diset. Jalankan: netlify login (atau export token)." >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo ">> install dependency…"
  npm install
fi

echo ">> test fungsi…"
npm test

echo ">> deploy…"
npx netlify deploy --dir=public --functions=netlify/functions --functions-bundle=esbuild "$@"
