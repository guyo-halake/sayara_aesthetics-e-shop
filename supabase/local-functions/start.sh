#!/usr/bin/env bash
# Starts (or restarts) the local functions container. It restarts by itself with Docker.
# Settings come from .env.local and are passed through a temporary file that is deleted afterwards.
set -e
cd "$(dirname "$0")/../.."
envfile="$(mktemp)"
trap 'rm -f "$envfile"' EXIT
python - "$envfile" <<'P'
import sys
env = {}
for line in open('.env.local', encoding='utf8'):
    line = line.strip()
    if '=' in line and not line.startswith('#'):
        k, v = line.split('=', 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
out = {
    'SUPABASE_URL': env['VITE_SUPABASE_URL'],
    'SUPABASE_ANON_KEY': env['VITE_SUPABASE_PUBLISHABLE_KEY'],
    'SUPABASE_SERVICE_ROLE_KEY': env['SUPABASE_SERVICE_ROLE_KEY'],
    'PAYSTACK_SECRET_KEY': env['PAYSTACK_SECRET_KEY'],
    'VAPID_PUBLIC_KEY': env.get('VITE_VAPID_PUBLIC_KEY', ''),
    'VAPID_PRIVATE_KEY': env.get('VAPID_PRIVATE_KEY', ''),
    'VAPID_SUBJECT': 'mailto:sarahrashid1912@gmail.com',
}
with open(sys.argv[1], 'w', encoding='utf8', newline='\n') as f:
    for k, v in out.items():
        f.write(f'{k}={v}\n')
P
root="$(pwd -W 2>/dev/null || pwd)"
docker rm -f sayara-functions >/dev/null 2>&1 || true
MSYS_NO_PATHCONV=1 docker run -d --name sayara-functions --restart unless-stopped \
  --env-file "$(cygpath -w "$envfile" 2>/dev/null || echo "$envfile")" -p 54400:8000 \
  -v "$root/supabase:/srv/supabase:ro" -v sayara-deno-cache:/deno-dir \
  denoland/deno:latest run --allow-net --allow-env --allow-read /srv/supabase/local-functions/main.ts >/dev/null
echo "sayara-functions started on http://localhost:54400"
