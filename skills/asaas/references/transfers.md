# Transfers and payouts

How money leaves an Asaas account: a Pix or TED transfer to another institution, or a move between linked Asaas accounts. A marketplace uses this to pay a seller's balance out of their subaccount. Read this before you build payouts or test them in sandbox. Every claim is traced in `references/sources.md`. Lines marked "observed in sandbox on 2026-12-05, not in the docs" come from one sandbox run and may change without notice.

## Creating a transfer

`POST /v3/transfers`, with the key of the account the money leaves. Main fields: `value`, `operationType` (`PIX` or `TED`), `pixAddressKey` or `bankAccount`, `description`, `externalReference`. You cannot transfer more than the account's available balance; `GET /v3/finance/balance` reads it.

- Statuses: `PENDING`, `SCHEDULED`, `BANK_PROCESSING`, `BLOCKED`, `DONE`, `CANCELLED`, `FAILED`. A failed transfer carries `failReason`.
- Events: `TRANSFER_CREATED`, `TRANSFER_PENDING`, `TRANSFER_IN_BANK_PROCESSING`, `TRANSFER_BLOCKED`, `TRANSFER_DONE`, `TRANSFER_FAILED`, `TRANSFER_CANCELLED`. Asaas prefers them to polling. Inference: they go to the webhooks of the account that made the transfer, since each account owns its webhooks. A subaccount webhook created with every event includes them (see `references/subaccounts-and-split.md`, section 4).
- Observed in sandbox on 2026-12-05, not in the docs: a Pix key that does not exist fails at once. The call itself returns `400` with code `invalid_action` and "A chave informada não foi encontrada."

This skill's rule: write your payout row with its `externalReference` before the call, so the withdrawal-validation webhook (below) and the events can find it.

## Reading transfers back

- `GET /v3/transfers/{id}` with the key of the account that owns the transfer returns `200`. Observed in sandbox on 2026-12-05, not in the docs: the same call with another account's key, the root's included, returns `404` with an empty body. A root key cannot read a subaccount's transfer.
- `GET /v3/transfers` filters by `dateCreated[ge|le]`, `transferDate[ge|le]` and `type`. The reference lists no `externalReference` filter. Observed in sandbox on 2026-12-05, not in the docs: `?externalReference=x` is ignored and the list holds unrelated transfers. Filter on `externalReference` in your own code, or keep the transfer `id` and read it directly.
- Unverified: the default order of `GET /v3/transfers`. Do not assume newest first; page through the whole list and pick by id or date.
- Unverified: the Pix transfer fee. Read `transferFee` and `netValue` from the response instead of computing them.

## The withdrawal-validation webhook

If the root account turns on withdrawal validation, Asaas asks your endpoint to approve every transfer before it moves money. `references/subaccounts-and-split.md`, section 10, holds the setting, the answer format and what a refusal does to splits. What matters for transfers:

The request body names no subaccount. Observed in sandbox on 2026-12-05, not in the docs, a transfer from a subaccount to a Pix key arrived as:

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

- No account id, and `walletId` is `null`. Your endpoint cannot tell from the body which subaccount asks.
- `bankAccount.cpfCnpj` came formatted with punctuation. The docs' example shows bare digits. Strip punctuation before you compare.
- `authorized: true` arrives before your answer, so it does not mean your endpoint approved.

This skill's rule: find the subaccount by `externalReference` in your own payout rows, then confirm it with `GET /v3/transfers/{id}` using that subaccount's key. Only the owner gets `200`. If you cannot narrow it down, try each candidate subaccount's key and approve only when exactly one returns `200` and the value and payee match your record. Refuse anything else.

What a refusal looks like. Observed in sandbox on 2026-12-05, not in the docs: a transfer your endpoint refuses is first created `PENDING` with `authorized: true`. About 5 seconds later it turns `FAILED`, with `failReason` "Autorização externa foi recusada."

With "Ativar autorização de saque para Splits de Pagamento" ticked, Asaas also calls the same endpoint with `type: PAYMENT_SPLIT` for every split that settles. An endpoint that approves only transfers, and refuses what it does not know, refuses every split. Handle each `type` you turned on.

Still unverified: an approved transfer through this webhook, end to end to `DONE`.

## Testing in sandbox

- Sandbox Pix transfers can go to Banco Central fictitious keys, such as `cliente-a00001@pix.bcb.gov.br` (owner CPF/CNPJ `99991111140`). The transfer is simulated as done, the value leaves the sandbox account, and no account is credited. The guide lists five such keys.
- To see the credit side too, transfer to a Pix key registered in a second sandbox account.
- TED results are simulated by hand in the sandbox interface: confirm or fail.
- The only Pix key type the API creates is `EVP`. Observed in sandbox on 2026-12-05, not in the docs: a CNPJ key returns "tipo de chave não suportada", and a new subaccount's `EVP` key became `ACTIVE` by itself after approval.
- Add balance first by confirming a charge with `POST /v3/sandbox/payment/{id}/confirm`.
