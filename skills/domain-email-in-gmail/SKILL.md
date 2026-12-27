---
name: domain-email-in-gmail
description: >-
  Set up a professional address such as you@yourdomain.com for free inside a personal Gmail: receive through Cloudflare Email Routing, send through Resend SMTP with Gmail's "Send mail as", without Google Workspace. Covers DNS on the root domain, a send-only key stored out of sight, the HTML signature, replying from the right address, and proving both directions. Use when someone wants an e-mail on their own domain, asks if they must buy a mailbox or Google Workspace, wants to send as their domain from Gmail, or has a forwarding or "Send mail as" setup that bounces, shows the wrong sender or lands in spam. Also use when the user says e-mail profissional, e-mail do domínio, e-mail com meu domínio, enviar e-mail como, encaminhar para o Gmail, or assinatura no Gmail.
---

# Domain e-mail in a personal Gmail

One Gmail inbox, a second identity. Mail to `you@example.com` is forwarded to the Gmail account. Replies leave Gmail through Resend, signed by `example.com`.

```
someone → you@example.com → Cloudflare Email Routing → you@gmail.com
you@gmail.com ("From: you@example.com") → smtp.resend.com → someone
```

Claims are traced in `references/sources.md`. Lines marked "observed" come from one live setup on 2026-12-27 and may change without notice.

## Is this the right tool

Good for one person, or a few, who already live in Gmail and send a small volume by hand.

Say no, and name a real mailbox (Google Workspace, Zoho, Fastmail), when:

- the domain already receives mail somewhere else and that must keep working;
- a team needs separate inboxes, shared calendars or admin control;
- company mail may not sit in a personal account.

Costs: Email Routing is free for incoming mail. Resend's free plan covers 100 e-mails a day, 3,000 a month and 3 domains, and each To, Cc and Bcc counts as one. If the same Resend account sends the product's mail, both share that quota.

Cloudflare also sells SMTP sending. On its free plan it delivers only to addresses you verified, so it does not replace Resend here.

## Who does what

The agent runs DNS, the rule, the Resend domain and the tests. The person does these four, and the agent waits:

1. says yes to the DNS change and to creating a key;
2. clicks "Verify email address" in Cloudflare's message;
3. pastes the key into Gmail's password field;
4. clicks Gmail's confirmation link, or tells the agent to.

Never print the key, type it for them or ask them to paste it in the chat.

## Procedure

You need the domain's DNS on Cloudflare, the `cf` and `resend` CLIs signed in, and `dig`. Set `Z=example.com`, `ADDR=you@example.com`, `INBOX=you@gmail.com`. Flags change between versions: check `--help` before the first write.

### 1. Read the DNS first

```bash
dig +short MX $Z; dig +short TXT $Z
cf dns records list -q -z $Z --per-page 5000 > dns-before.json
```

An MX that is not Cloudflare's means somebody receives mail there now. Stop and ask. Cloudflare refuses to onboard such a domain (error 2008), and removing the old MX to get past it cuts that mail off.

A TXT on the root that starts with `v=spf1` means something already sends as this domain. Stop here too. Step 2 adds Cloudflare's SPF to the root, and two SPF records on one name invalidate both. Agree with the person on one merged record that keeps their entries and adds `include:_spf.mx.cloudflare.net`, and check with `dig` after step 2 that only one exists.

### 2. Receive

```bash
cf email-routing addresses list -q                            # already verified? skip the next line
cf email-routing addresses create -q -z $Z --email "$INBOX"
```

Wait until the person has clicked the link and the list shows the address as verified. Then:

```bash
cf email-routing enable -q -z $Z
cf email-routing rules create -q -z $Z --name "$ADDR" \
  --matchers '[{"type":"literal","field":"to","value":"you@example.com"}]' \
  --actions '[{"type":"forward","value":["you@gmail.com"]}]'
```

- The destination must be verified before the rule exists; otherwise the API answers 400.
- Observed: for the root domain, `enable` fails with `--name $Z` and works without it. `--name` is for a subdomain.
- Two rules with the same address: only the first one runs.

**Wait before the first test.** Observed: a new rule took a few minutes to reach the mail servers. A test sent too early bounces, and Resend then suppresses that address for the whole team. Ask the server first:

```bash
python3 scripts/rcpt_check.py you@example.com   # exit 0 when the address is accepted
```

It needs outbound port 25, which many networks and cloud hosts block. If it times out, wait a few minutes and send the test from another mailbox, not from Resend.

### 3. Send

```bash
resend domains create --name $Z --region us-east-1 -q > resend-domain.json   # pick the nearest region
python3 scripts/add_resend_dns.py $Z resend-domain.json --dry-run
python3 scripts/add_resend_dns.py $Z resend-domain.json
resend domains verify <domain-id> -q
resend domains get <domain-id> -q        # repeat until "verified"
```

Resend's records live on their own names (`resend._domainkey`, `send`), so they do not touch the MX and SPF that Email Routing put on the root. Leave Resend's own receiving off, because it wants the MX that Cloudflare now holds.

Resend recommends a subdomain for bulk and product mail, to protect the root's reputation. This skill's rule: use the root only for mail a person writes, and keep the product's mail on something like `mail.example.com`.

Add a DMARC record if there is none: `_dmarc` TXT `v=DMARC1; p=none;`. Then save the result and compare it with the first file. Nothing may have disappeared:

```bash
cf dns records list -q -z $Z --per-page 5000 > dns-after.json
```

### 4. The key

```bash
bash scripts/store_smtp_key.sh <domain-id> gmail-you
```

It creates a key that can only send, and only from this domain, stores it in the macOS Keychain or in `secret-tool` on Linux, and copies it. It prints the key's id, never the key.

Do not rely on the clipboard alone. The person will copy your other instructions and overwrite it (observed), and Resend shows a key once. Give them the command the script prints, which copies it again.

### 5. Gmail

On a computer: Settings → See all settings → Accounts and Import → Send mail as → Add another email address.

| Screen | Field | Value |
| --- | --- | --- |
| 1 | Name | what recipients see, such as `Ana, Example` |
| 1 | Email address | `you@example.com` |
| 1 | Treat as an alias | ticked |
| 2 | SMTP server | `smtp.resend.com` |
| 2 | Port | `465`, with SSL |
| 2 | Username | `resend`, the word itself |
| 2 | Password | the key, pasted by the person |

Tell them to fill every other field first and paste the key last. When Gmail accepts it, clear the clipboard (`pbcopy </dev/null`), because clipboard history and syncing between devices can keep a copy.

Gmail then mails a confirmation to `you@example.com`, which arrives in the same inbox through step 2. Observed: the first long link confirms and the one near the end cancels. Check the sender is Google before you click.

Settings that people miss (observed):

- **Reply from the same address the message was sent to**, in the same section. Without it Gmail answers from the personal address.
- Changing the display name later asks for the key again.

### 6. Signature

Settings → General → Signature. Start from `templates/signature.html`: a table with inline styles, one hosted image and no colour on the name, so it stays readable in dark mode.

- Under "Signature defaults" pick `you@example.com` first, then choose the signature for new messages and for replies. The personal address stays without one.
- Tick "Insert signature before quoted text in replies and remove the "--" line". Otherwise it hides below the quoted text.
- Observed: Gmail's page refuses HTML inserted by script (Trusted Types). Copy it as rich text and paste:

```bash
osascript -e "set the clipboard to «data HTML$(xxd -p templates/signature.html | tr -d '\n')»"   # macOS
xclip -selection clipboard -t text/html -i templates/signature.html >/dev/null 2>&1               # Linux, X11
```

- The image needs a public HTTPS URL. Use a PNG or JPG, not SVG.

### 7. Prove it

Do not report done on settings alone. Send real mail:

1. **In:** from another mailbox to `you@example.com`. It must reach the Gmail inbox.
2. **Out:** from Gmail, choosing the new address in From, to a mailbox outside this Gmail account. `resend emails list -q --limit 3` should say `delivered`.
3. **Headers:** open the received copy → Show original. DKIM must pass for `example.com`. If you sent the test to yourself, Gmail lists two copies; the one with a "signed by" line is the received one.
4. **Reply:** open the message from test 1 and press Reply. From must show the new address, with the signature above the quote. Discard the draft.

Observed: in the received copy the personal address appears only where it is the recipient, not as sender, and there is no "on behalf of".

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Test to the new address bounced | The rule had not reached the mail servers. Run `rcpt_check.py` until it says yes, then `resend suppressions delete you@example.com --yes` for that address only |
| Resend says `suppressed` | An earlier bounce. Same fix |
| Domain stays `pending` | Compare each record with `dig @1.1.1.1`. A doubled name (`send.example.com.example.com`) is the usual one |
| Gmail: "Couldn't reach server" or TLS error | Port and security do not match: 465 with SSL, 587 with TLS |
| Gmail: authentication failed | The username is not the word `resend`, or the clipboard held something else |
| The confirmation never arrives | Receiving is broken. Go back to step 2 and check spam |
| Recipient sees the personal address | From was left on the default, or the reply setting is off |
| Reply lands in the sender's spam | New domain, little history. Write to people who will answer, a few a day, with plain text |

## Undo

1. Delete the address in Gmail, then the key: `resend api-keys delete <id> --yes`.
2. Delete the routing rule. Run `cf email-routing disable -z $Z` only if this setup turned routing on and no other rule uses it: it is what unlocks and removes Cloudflare's MX and SPF. If you merged SPF in step 1, run `dig +short TXT $Z` afterwards and put the old record back from `dns-before.json` if it is gone.
3. Remove Resend's records and, if you added it, DMARC: only what is in `dns-after.json` and not in `dns-before.json`.
4. `resend domains delete <domain-id> --yes`, which frees the slot on the plan. Not if the product also sends from this domain.

To rotate the key, create the new one, edit the address in Gmail, test, and only then delete the old one.

## Pitfalls

- Do not delete an MX to make Email Routing accept the domain without a clear yes.
- Do not send the first test right after creating the rule.
- Do not create a full-access key for this. It can read and delete everything in the account.
- Do not put the key in a file, a commit, a chat or a command's output.
- Do not leave two SPF records on the root, and do not put Resend's there: it belongs on `send`.
- Do not use this for newsletters or cold mail in bulk.

## Files

- Run `scripts/rcpt_check.py` before the first test to the new address.
- Run `scripts/add_resend_dns.py` to create Resend's records on Cloudflare. It skips a record that exists and never deletes.
- Run `scripts/store_smtp_key.sh` to create, store and copy the key without showing it.
- Copy `templates/signature.html` when you write the signature.
- Read `references/sources.md` when you need the page behind a claim.
