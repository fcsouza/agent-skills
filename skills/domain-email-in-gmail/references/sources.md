# Sources

Each line names the page read and the claim it supports. "Observed" claims in SKILL.md come from one live setup on 2026-12-27 (macOS, Gmail in Chrome, `cf` and `resend` CLIs) and have no page behind them.

## Cloudflare

- Cloudflare, "Pricing" (Email Service) - https://developers.cloudflare.com/email-service/platform/pricing/ - supports: incoming mail through Email Routing is unlimited on the free plan; free sending goes only to verified destination addresses - checked 2026-12-27
- Cloudflare, "Limits" (Email Service) - https://developers.cloudflare.com/email-service/platform/limits/ - supports: sending to any recipient needs the Workers Paid plan and a sending domain - checked 2026-12-27
- Cloudflare, "Route emails" - https://developers.cloudflare.com/email-service/get-started/route-emails/ - supports: error 2008 when the domain has another provider's MX; Email Routing adds MX and an SPF TXT to the root - checked 2026-12-27
- Cloudflare, "Destination addresses" - https://developers.cloudflare.com/email-service/configuration/destination-addresses/ - supports: verification by e-mail before a rule can point to the address; addresses belong to the account and serve all its domains - checked 2026-12-27
- Cloudflare, "Email routing rules" - https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/ - supports: 400 for an unverified destination; only the first of two rules with the same pattern runs - checked 2026-12-27
- Cloudflare, "Troubleshooting" (Email Service) - https://developers.cloudflare.com/email-service/reference/troubleshooting/ - supports: multiple SPF records on one name invalidate SPF - checked 2026-12-27
- Cloudflare API, "List DNS records" - https://developers.cloudflare.com/api/resources/dns/subresources/records/methods/list/ - supports: 100 records a page by default, so ask for more - checked 2026-12-27

## Resend

- Resend, "Send emails with SMTP" - https://resend.com/docs/send-with-smtp - supports: host, ports, user `resend`, key as password; 465 is implicit TLS and 587 is STARTTLS - checked 2026-12-27
- Resend, "Account quotas and limits" - https://resend.com/docs/knowledge-base/account-quotas-and-limits - supports: 100 a day, 3,000 a month, 3 domains on the free plan; each To, Cc and Bcc counts - checked 2026-12-27
- Resend, "Email suppressions" - https://resend.com/docs/dashboard/emails/email-suppressions - supports: a hard bounce suppresses the address for the whole team - checked 2026-12-27
- Resend, "Verified domains" - https://resend.com/docs/dashboard/domains/introduction - supports: subdomains keep sending reputations apart - checked 2026-12-27
- Resend, "Cloudflare" - https://resend.com/docs/knowledge-base/cloudflare - supports: the `send` MX and TXT records and how names are entered on Cloudflare - checked 2026-12-27

## Gmail

- Gmail Help, "Send emails from a different address or alias" - https://support.google.com/mail/answer/22370 - supports: the Send mail as steps, the confirmation link, choosing From, changing the default sender, SSL with 465 and TLS with 587 - checked 2026-12-27
