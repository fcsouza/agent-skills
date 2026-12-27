#!/usr/bin/env python3
"""Ask a domain's mail server whether it accepts an address. Sends no e-mail.

Usage: rcpt_check.py you@example.com [--wait SECONDS]
Exit: 0 accepted, 1 refused, 2 could not ask (no MX, or port 25 blocked).
"""
import argparse
import smtplib
import subprocess
import sys
import time


def mail_hosts(domain):
    out = subprocess.run(["dig", "+short", "MX", domain], capture_output=True, text=True, timeout=15).stdout
    rows = [line.split() for line in out.splitlines()]
    pairs = sorted((int(r[0]), r[1].rstrip(".")) for r in rows if len(r) == 2 and r[0].isdigit())
    return [host for _, host in pairs if host]  # "0 ." means the domain takes no mail


def ask(host, address):
    with smtplib.SMTP(host, 25, timeout=8) as smtp:
        smtp.ehlo("example.com")
        smtp.mail("")
        code, text = smtp.rcpt(address)
        return code, text.decode(errors="replace")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("address")
    parser.add_argument("--wait", type=int, default=0, help="keep asking for this many seconds")
    args = parser.parse_args()
    if args.address.count("@") != 1:
        parser.error("not an e-mail address")
    end = time.monotonic() + args.wait
    while True:
        result = 2
        hosts = mail_hosts(args.address.split("@")[1])
        if not hosts:
            print("this domain receives no mail (no usable MX record)")
        for host in hosts:
            try:
                code, text = ask(host, args.address)
            except (OSError, smtplib.SMTPException) as error:
                print(f"{host}: could not ask ({error})")
                continue
            print(f"{host}: {code} {text}")
            result = 0 if 200 <= code < 300 else 1
            break
        if result == 0 or time.monotonic() >= end:
            return result
        time.sleep(10)


if __name__ == "__main__":
    sys.exit(main())
