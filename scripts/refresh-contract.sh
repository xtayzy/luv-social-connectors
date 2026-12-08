#!/usr/bin/env bash
# Re-downloads the public OpenAPI document of luv-social: the single source of truth for
# connector inputs, outputs and errors. Usage: scripts/refresh-contract.sh [base-url]
set -euo pipefail
BASE="${1:-https://app.luv-social.com}"
OUT="$(dirname "$0")/../shared/api-contract.json"
curl -fsS --max-time 30 "$BASE/openapi.json" -o "$OUT"
node -e 'const d=require(process.argv[1]); console.log(d.openapi, Object.keys(d.paths).length+" paths")' "$(cd "$(dirname "$OUT")" && pwd)/api-contract.json"
