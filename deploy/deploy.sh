#!/usr/bin/env bash
# Deploy the static build to the VPS (TDD 11.1). Runs in CI or locally; the VPS
# never builds anything.
#
# Usage: deploy/deploy.sh <ssh-target> <domain>
#   e.g. deploy/deploy.sh deploy@203.0.113.10 quickeda.example.com
#
# VPS prerequisites (once):
#   - Caddy 2 installed; /etc/caddy/Caddyfile contains:  import /etc/caddy/sites/*.caddy
#   - /srv/quick-eda and /etc/caddy/sites writable by the deploy user
#   - deploy user may run `sudo systemctl reload caddy` without a password
set -euo pipefail

TARGET="${1:?ssh target, e.g. deploy@host}"
DOMAIN="${2:?domain, e.g. quickeda.example.com}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../apps/web/out"
BASE="/srv/quick-eda"
RELEASE="$(date -u +%Y%m%d%H%M%S)"

test -f "$OUT/index.html" || { echo "Build first: pnpm build" >&2; exit 1; }
test -f "$OUT/_headers/csp.txt" || { echo "Missing out/_headers/csp.txt (postbuild did not run)" >&2; exit 1; }
CSP="$(tr -d '\n' < "$OUT/_headers/csp.txt")"

echo "Uploading release $RELEASE"
ssh "$TARGET" "mkdir -p $BASE/releases/$RELEASE"
# Reuse files from the current release to keep uploads small (WASM rarely changes).
rsync -az --delete --link-dest="$BASE/current/" "$OUT/" "$TARGET:$BASE/releases/$RELEASE/"

echo "Rendering Caddy site block"
sed -e "s|__DOMAIN__|$DOMAIN|g" -e "s|__ROOT__|$BASE/current|g" -e "s|__CSP__|$CSP|g"   "$HERE/Caddyfile.template" | ssh "$TARGET" "cat > /etc/caddy/sites/quick-eda.caddy.new"

echo "Validating config and switching release"
ssh "$TARGET" "set -e
  SITE=/etc/caddy/sites/quick-eda.caddy
  [ -f \$SITE ] && cp \$SITE \$SITE.bak
  mv \$SITE.new \$SITE
  if ! caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
    if [ -f \$SITE.bak ]; then mv \$SITE.bak \$SITE; else rm -f \$SITE; fi
    echo 'Caddy config invalid; previous config restored, release not activated' >&2
    exit 1
  fi
  ln -sfn $BASE/releases/$RELEASE $BASE/current.tmp && mv -T $BASE/current.tmp $BASE/current
  sudo systemctl reload caddy
  ls -1dt $BASE/releases/* | tail -n +4 | xargs -r rm -rf"

echo "Deployed $RELEASE to https://$DOMAIN"
