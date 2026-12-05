# Transfers and payouts

How money leaves an Asaas account by Pix or TED to another institution. A marketplace uses this to pay a seller's balance out of their subaccount. Read this before you build payouts, a withdrawal-validation endpoint, or a sandbox transfer test. Every claim is traced in `references/sources.md`, checked 2026-12-05. Lines marked "this skill's rule" are advice, not vendor facts. Lines marked "inference" follow from a doc line, but no page states them outright. Lines marked "observed in sandbox on 2026-12-05, not in the docs" come from one sandbox run and may change without notice.

Moves between linked Asaas accounts (root and subaccounts) use the destination's `walletId` and are not covered here. The docs say accounts created from 2026-12-07 need a security mechanism (critical-event token, IP allowlist or external authorization) before they can make them, or the request fails with `400`. For a subaccount the root's creation date counts. See "Transferência para conta Asaas".

## Creating a transfer

`POST /v3/transfers`. Only `value` is required. The other main fields are `operationType` (`PIX` or `TED`), `pixAddressKey` with `pixAddressKeyType` (`CPF`, `CNPJ`, `EMAIL`, `PHONE`, `EVP`), or `bankAccount` for a TED, plus `description`, `externalReference` and `scheduleDate` (leave it out for an instant transfer). You cannot transfer more than the available balance; `GET /v3/finance/balance` reads it.

Inference: the transfer leaves the account whose key makes the call, so a seller's payout uses that seller's subaccount key. The docs say only that it leaves "the Asaas account".

- Statuses: `PENDING`, `SCHEDULED`, `BANK_PROCESSING`, `BLOCKED`, `DONE`, `CANCELLED`, `FAILED`. A failed transfer carries `failReason`.
- `authorized` is `false` while the transfer waits for a Token SMS. An unscheduled Pix transfer needs Token APP and Token SMS turned off.
- Events: `TRANSFER_CREATED`, `TRANSFER_PENDING`, `TRANSFER_IN_BANK_PROCESSING`, `TRANSFER_BLOCKED`, `TRANSFER_DONE`, `TRANSFER_FAILED`, `TRANSFER_CANCELLED`. Their payload carries `account.id`. Asaas prefers them to polling. They go to the webhooks of the account that made the transfer (inference, since each account owns its webhooks; seen in sandbox, see "What an approval looks like" below).
- Observed in sandbox on 2026-12-05, not in the docs: a Pix key that does not exist fails at once. The call itself returns `400` with code `invalid_action` and "A chave informada não foi encontrada."

This skill's rule: write your payout row with its `externalReference` before the call, and store the transfer `id` from the response. The withdrawal-validation webhook and the events find the row by them.

## Reading transfers back

- `GET /v3/transfers/{id}` with the key of the account that owns the transfer returns `200`. Observed in sandbox on 2026-12-05, not in the docs: the same call with another account's key, the root's included, returns `404` with an empty body. A root key cannot read a subaccount's transfer.
- `GET /v3/transfers` filters by `dateCreated[ge|le]`, `transferDate[ge|le]` and `type`. The reference lists no `externalReference` filter. Observed in sandbox on 2026-12-05, not in the docs: `?externalReference=x` is ignored and the list holds unrelated transfers. Filter on `externalReference` in your own code, or read the transfer by `id`.
- Unverified: the default order of `GET /v3/transfers`. Do not assume newest first; page through the whole list and pick by id or date.
- The Pix transfer fee in production is unverified. Observed in sandbox on 2026-12-05, not in the docs: `transferFee` was 0 and the balance fell by exactly the value. Read `transferFee` and `netValue` from the response instead of computing them.

## The withdrawal-validation webhook

If the root account turns on withdrawal validation, Asaas asks your endpoint to approve each outgoing operation before it moves money. The root's setting applies to its subaccounts. `references/subaccounts-and-split.md`, section 10, holds the setting, the answer format and what a refusal does to splits.

The `TRANSFER` body names no subaccount. Observed in sandbox on 2026-12-05, not in the docs, a transfer from a subaccount to a Pix key arrived as:

```json
{
  "type": "TRANSFER",
  "transfer": {
    "object": "transfer",
    "id": "…",
    "value": 5.00,
    "netValue": …,
    "transferFee": …,
    "status": "PENDING",
    "externalReference": "payout_123",
    "walletId": null,
    "description": "…",
    "operationType": "PIX",
    "authorized": true,
    "bankAccount": {
      "bank": { "code": "…", "name": "…", "ispb": "…" },
      "ownerName": "…",
      "cpfCnpj": "12.345.678/0001-90",
      "type": "PAYMENT_ACCOUNT",
      "pixAddressKey": "…"
    },
    "canBeCancelled": true
  }
}
```

- No account id, and `walletId` is `null`. The body alone does not tell you which subaccount asks.
- `externalReference` came back as sent, so it ties the call to your payout row.
- `bankAccount.cpfCnpj` came formatted with punctuation. The docs' example shows bare digits. For a key outside Asaas it came masked, such as `***.911.111-**`. `bankAccount.pixAddressKey` came back as the key you sent.
- Only `TRANSFER` was captured. In the docs, the `PAYMENT_SPLIT` example carries `originAccountId` and `destinationAccountId`; the other types were not tested.

This skill's rule, for a `TRANSFER`. Compare the destination by `pixAddressKey`, not by `cpfCnpj`, which can be masked:

1. Find your payout row by `externalReference`. The call can arrive before your code has saved the transfer `id`, so do not depend on the id. No row means refuse; Asaas's checklist says never approve an operation you do not know.
2. Read `GET /v3/transfers/{id}` with that row's subaccount key. Approve only on `200` with the same `externalReference`, value and destination as your row. For a Pix transfer the destination is `bankAccount.pixAddressKey`; the reference lists that field on a transfer, but the sandbox run saw it only in the webhook body, so check your read returns it. Untested: TEDs. Inference: a TED leaves `pixAddressKey` empty, so compare the `bankAccount` fields or refuse TEDs. A `404`, a timeout, a missing field or a mismatch means refuse.

One authenticated call per request keeps you inside the answer window, which the docs do not state. Three failed calls, or an answer without a valid status, cancel the operation.

What a refusal looks like. Observed in sandbox on 2026-12-05, not in the docs: a refused transfer is first created `PENDING` with `authorized: true`. About 5 seconds later it turns `FAILED`, with `failReason` "Autorização externa foi recusada."

With "Ativar autorização de saque para Splits de Pagamento" ticked, the docs say every settling split calls the same endpoint with `type: PAYMENT_SPLIT`. Inference: an endpoint that approves only transfers, and refuses what it does not know, refuses every split. Handle each `type` you turned on, or leave that box off.

What an approval looks like. Observed in sandbox on 2026-12-05, not in the docs: a transfer the endpoint answered `APPROVED` went from `PENDING` to `DONE` in about 90 seconds. `TRANSFER_CREATED`, then `TRANSFER_DONE`, reached the subaccount's webhook.

## Testing in sandbox

- Sandbox Pix transfers can go to Banco Central fictitious keys, such as `cliente-a00001@pix.bcb.gov.br` (owner CPF/CNPJ `99991111140`). The transfer is simulated as done, the value leaves the sandbox account, and no account is credited. The guide lists five such keys.
- Observed in sandbox on 2026-12-05, not in the docs: both forms work as keys. `pixAddressKey: "99991111140"` with `pixAddressKeyType: CPF`, and `cliente-a00001@pix.bcb.gov.br` with `EMAIL`, each answered `200` with `PENDING`. The CPF key resolved to a made-up owner and bank, different on each call (one was a Nubank account). The e-mail key resolved to "Banco Virtual - BACEN".
- A flow that requires the payout key to be the seller's own document cannot use these keys: their owner is made up, and the CPF key's owner changed on each call. Test that flow with a key registered in a second sandbox account.
- To see the credit side too, transfer to a Pix key registered in a second sandbox account.
- TED results are simulated by hand in the sandbox interface: confirm or fail.
- The API creates only `EVP` Pix keys. Observed in sandbox on 2026-12-05, not in the docs: a CNPJ key returned "tipo de chave não suportada", and a new subaccount's `EVP` key became `ACTIVE` by itself after approval.
- Add balance first by confirming a charge with `POST /v3/sandbox/payment/{id}/confirm`.
