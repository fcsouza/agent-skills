#!/usr/bin/env python3
"""Create the DNS records Resend asked for on a Cloudflare zone, with the cf CLI.

Usage: add_resend_dns.py ZONE RESEND_DOMAIN_JSON [--dry-run]
RESEND_DOMAIN_JSON is the output of `resend domains create -q` or `resend domains get -q`.
A record whose type and name already exist is skipped, never changed. Nothing is deleted.
"""
import argparse
import json
import subprocess
import sys


def body(record, zone):
    name = record["name"].rstrip(".")
    if name != zone and not name.endswith("." + zone):
        name = f"{name}.{zone}"
    data = {"type": record["type"], "name": name, "content": record["value"], "ttl": 1, "comment": "Resend"}
    if record["type"] == "TXT" and not data["content"].startswith('"'):
        data["content"] = f'"{data["content"]}"'
    if record["type"] == "MX":
        data["priority"] = int(record["priority"])
    if record["type"] == "CNAME":
        data["proxied"] = False
    return data


def current(zone):
    run = subprocess.run(["cf", "dns", "records", "list", "-q", "-z", zone, "--per-page", "5000"], capture_output=True, text=True)
    if run.returncode:
        sys.exit(f"could not read the zone: {run.stderr.strip()[:300]}")
    rows = json.loads(run.stdout)
    rows = rows if isinstance(rows, list) else rows["result"]
    return {(row["type"], row["name"]) for row in rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("zone")
    parser.add_argument("domain_json")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    with open(args.domain_json, encoding="utf-8") as handle:
        wanted = [body(record, args.zone) for record in json.load(handle)["records"]]
    # The root MX belongs to whoever receives the domain's mail.
    if any(item["type"] == "MX" and item["name"] == args.zone for item in wanted):
        sys.exit("refused: this would add an MX to the root. Turn off receiving for the domain in Resend.")
    existing = current(args.zone)
    failed = False
    for item in wanted:
        label = f'{item["type"]} {item["name"]}'
        if (item["type"], item["name"]) in existing:
            print(f"exists  {label} (compare its value by hand)")
        elif args.dry_run:
            print(f"would add  {label}")
        else:
            run = subprocess.run(
                ["cf", "dns", "records", "create", "-q", "-z", args.zone, "--body", json.dumps(item)],
                capture_output=True, text=True,
            )
            failed |= run.returncode != 0
            print(f"added  {label}" if run.returncode == 0 else f"FAILED {label}: {run.stderr.strip()[:300]}")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
