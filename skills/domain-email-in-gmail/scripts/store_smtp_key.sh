#!/usr/bin/env bash
# Create a send-only Resend key for one domain, store it and copy it.
# The key is never printed. Usage: store_smtp_key.sh DOMAIN_ID KEY_NAME
set -euo pipefail
[[ $# -eq 2 && $2 =~ ^[A-Za-z0-9_-]+$ ]] || { echo "usage: store_smtp_key.sh DOMAIN_ID KEY_NAME (letters, digits, - and _)" >&2; exit 2; }
domain_id=$1 name=$2 service="resend-$2"

if command -v security >/dev/null; then
  store() { printf 'add-generic-password -U -a resend -s "%s" -w "%s"\n' "$service" "$1" | security -i >/dev/null; }
  load="security find-generic-password -s $service -w | tr -d '\\n' | pbcopy"
elif command -v secret-tool >/dev/null; then
  store() { printf %s "$1" | secret-tool store --label="$service" service "$service"; }
  if [[ -n ${WAYLAND_DISPLAY:-} ]]; then copy="wl-copy >/dev/null 2>&1"; else copy="xclip -selection clipboard >/dev/null 2>&1"; fi
  load="secret-tool lookup service $service | $copy"
else
  echo "no keychain found: need macOS security or secret-tool" >&2; exit 1
fi

# The JSON stays in a variable, so no file ever holds the key.
json=$(resend api-keys create --name "$name" --permission sending_access --domain-id "$domain_id" -q)
field() { python3 -c 'import json,sys; print(json.load(sys.stdin).get(sys.argv[1], ""))' "$1" <<<"$json"; }
token=$(field token) id=$(field id)
[[ -n $token ]] || { echo "Resend returned no key" >&2; exit 1; }
if ! store "$token"; then
  echo "could not store the key. Delete it: resend api-keys delete $id --yes" >&2; exit 1
fi
echo "key $id stored as $service"
if bash -o pipefail -c "$load"; then echo "copied"; else echo "stored, but not copied: is the clipboard tool installed?" >&2; fi
echo "to copy it again: $load"
