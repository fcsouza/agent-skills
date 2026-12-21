---
name: meta-ads
description: >-
  Use when creating or editing Meta (Facebook and Instagram) campaigns, ad sets, creatives and ads through the Meta Ads MCP connector: the `mcp__meta-ads__*` tools such as `ads_create_campaign`, `ads_create_ad_set`, `ads_creative_upload_media`, `ads_create_creative`, `ads_create_ads`, `ads_update_entity` and `ads_activate_entity`. Covers the call order, required fields and valid values, the errors these calls return and their fixes, the confirm-first and create-paused rule, and launch practice: UTM tags, in-app browser tests, price match, pixel privacy and the optimization event. Also use when the user says Meta Ads, Facebook Ads, Instagram Ads, Gerenciador de Anúncios, subir anúncio, criar campanha or conjunto de anúncios.
---

# Meta Ads through the MCP

The Meta Ads MCP writes to a real ad account that spends real money. Every claim below is traced in `references/sources.md`. Lines marked "this skill's rule" are advice, not vendor facts. Lines marked "MCP description" come from the connector's own tool descriptions, which change between releases: when a call fails in a way this file does not predict, reread the tool's description before you retry.

The worked example throughout is Noel Virtual, a Brazilian site that sells personalized Santa videos: ad account in BRL, ads named by concept and audience, such as `A · Criança · M25-54` and `C · Família · M25-54`, conversion event Purchase on a Pix checkout.

## Safety rule

This skill's rule, with no exceptions:

1. **Confirm before every write.** Before any create, update, upload, duplicate or activate call, show the user what you will send (names, budget in reais and in centavos, audience, link, text) and wait for a clear yes. A yes covers that one call, not the rest of the flow.
2. **Create paused.** Campaigns, ad sets and ads are created `PAUSED`, or staged as drafts when draft mode is on (MCP description). Never pass a status that starts delivery on create.
3. **Activate only on an explicit ask.** `ads_activate_entity` starts spending. Call it only when the user says to publish or activate those exact objects. In draft mode one call on a campaign publishes its whole staged subtree, so first list every campaign, ad set and ad it will publish, and pass `object_ids` when the user approved only some of them. Leave `publish_as_active` and `ignore_validation_errors` unset unless the user asks for them.
4. **Read back after each write.** Call `ads_get_ad_entities` with the returned id and report what Meta stored, not what you sent. After a session of writes, read `ads_account_get_activity_logs` for the account to see what really changed.
5. **Never delete without a separate yes.** `status: DELETED` is permanent (MCP description).

## Before the first write

Run these reads once per session. They cost nothing and answer most of the fields the creates need.

| Read | What you take from it |
| --- | --- |
| `ads_get_ad_accounts` | `ad_account_id` (digits, no `act_`), `currency`, `currency_offset`, `min_daily_budget`, `has_payment_method` |
| `ads_get_ad_account_pages` | `page_id` for every creative; `leadgen_tos_accepted` for lead ads |
| `ads_get_ig_accounts` | `instagram_user_id`, needed when the ad delivers on Instagram, Advantage+ placements included |
| `ads_get_datasets` / `ads_get_dataset_stats` | the pixel id, and proof that the conversion event fires |
| `ads_get_ad_entities` | existing campaigns and their budget mode before you add an ad set |

Every Meta Ads call takes `client_conversation_id`: one 20-character string of letters and digits for the whole conversation, reused on every call, and replaced by the value a response returns (MCP description). Send `client_model` with the exact model id from your system context, and keep one `advertiser_job` value across the request (`create_and_launch_new_ads` for a new launch, `update_existing_campaigns` for edits).

## Order of calls

```
ads_get_ad_accounts → pages, IG accounts, datasets           (reads)
ads_create_campaign                                          (PAUSED or draft)
ads_create_ad_set           campaign_id from the step above
ads_creative_upload_media   → image_hash or video_id
  (video: poll ads_get_ad_videos until video_status = ready)
ads_create_creative         → creative_id
ads_create_ads              ad_set_id + {"creative_id": "..."}
ads_get_ad_entities         read back; in draft mode use object_state=draft and fix active_errors
ads_activate_entity         only after the user says so
```

`ads_create_creative` is optional: `ads_create_ads` accepts an inline `object_story_spec`. Use the separate creative when you need several text variants, `url_tags`, placement-specific media or a reusable creative.

## Campaign: `ads_create_campaign`

Required: `ad_account_id`, `campaign_name`, `objective`, `buying_type`.

- `objective` takes ODAX values only: `OUTCOME_AWARENESS`, `OUTCOME_TRAFFIC`, `OUTCOME_ENGAGEMENT`, `OUTCOME_LEADS`, `OUTCOME_SALES`, `OUTCOME_APP_PROMOTION`. Legacy values such as `CONVERSIONS`, `LINK_CLICKS` or `REACH` fail with `VALIDATION`.
- `buying_type`: always send it, `AUCTION` unless the user asks for reservation.
- `special_ad_categories`: `"[]"` for an ordinary product. It is a JSON string, as are `promoted_object`, `adlabels` and the other object fields.
- Budget mode. CBO (the default the tool recommends): put the budget on the campaign as `campaign_daily_budget` or `campaign_lifetime_budget`. ABO: leave all three campaign budget fields unset and put the budget on each ad set. Setting any campaign budget field turns the campaign into CBO.
- Budgets are integers in the currency's smallest unit: amount × `currency_offset`. For BRL the offset is 100, so R$ 40,00 a day is `4000`. Never infer a cadence: a monthly figure is neither daily nor lifetime, so ask.
- The response lists `valid_optimization_goals` and `recommended_optimization_goal`. Keep them for the ad set.

## Ad set: `ads_create_ad_set`

Required: `ad_account_id`, `campaign_id`, `ad_set_name`, `billing_event`, `optimization_goal`, `targeting`.

- `billing_event`: `IMPRESSIONS` works with every goal. Other values must pair with their goal.
- `optimization_goal`: only a value from the campaign response's list. Sales on a website: `OFFSITE_CONVERSIONS` (or `VALUE` for value optimization), `destination_type: WEBSITE`.
- `promoted_object` is required for `OFFSITE_CONVERSIONS`, `VALUE`, lead and app goals. A `pixel_id` must come with `custom_event_type`: `{"pixel_id":"<id>","custom_event_type":"PURCHASE"}`. An `OUTCOME_SALES` website ad set with no conversion signal has no valid goal at all.
- Budget: under a CBO campaign send no `daily_budget`, `lifetime_budget` or `bid_strategy`; the tool rejects them. Under ABO send one of the two budgets, at or above `min_daily_budget`; `lifetime_budget` also needs `end_time`.
- `targeting` is a JSON string. Broad is the default: `{"geo_locations":{"countries":["BR"]}}`. Do not invent interest ids; use only ids the user gives you.
- Advantage+ Audience: omit `targeting_automation` and the server turns it on. Under it, age, gender and interests are suggestions. Send an age preference as `"age_range":[25,54]`, keep hard `age_min` between 18 and 25 and omit hard `age_max`. Turn it off (`{"advantage_audience":0}` plus `advantage_audience_off_reason`) only for one of the four reasons the tool lists: the user asked, the user said people outside an age range must not see the ad and that limit is a maximum below 65 or a minimum above 25, a custom-audience-only ad set, or the backend says it is unavailable. A persona such as "mães 25-54" is not a reason.
- Placements: omit every placement field for Advantage+ placements. To restrict, put `publisher_platforms` and the `*_positions` arrays inside `targeting`.
- Depending on the ad account, Brazil, the US and some other countries need a verified advertiser and payer. The server may fill them from the account's default advertiser; `advertiser_autofill` then names them. See "Common errors".

## Media: `ads_creative_upload_media`

- `upload_source: "URL"` with `media_type` (`IMAGE` or `VIDEO`) and a direct public `media_url` that returns the file bytes. Google Drive, Dropbox and Canva share links fail. For a file on disk: `LOCAL_FILE` where the client shows MCP Apps, otherwise `ads_create_upload_url`, upload, then `ads_finalize_upload`.
- An image returns an `image_hash`. A video returns a `video_id` that is `processing`; poll `ads_get_ad_videos` until `video_status` is `ready` before any creative uses it. `error`, `upload_failed` or `expired` means upload again.
- Upload the original file. Ask the user before you resize or compress it.

## Creative: `ads_create_creative`

Image ad: `ad_account_id`, `page_id`, `link_url`, and exactly one of `image_hash` or `image_url`. Video ad: `ad_account_id`, `page_id`, `video_id`; add `link_url` when there is a button or description.

- `instagram_user_id` is required when the ad can deliver on Instagram, which Advantage+ placements always can. `instagram_actor_id` is rejected.
- `call_to_action_type` takes an exact upper-case enum: `SHOP_NOW`, `BUY_NOW`, `ORDER_NOW`, `LEARN_MORE`, `SIGN_UP`, `WHATSAPP_MESSAGE` and the others the tool lists. Every value except `NO_BUTTON` and `VIEW_INSTAGRAM_PROFILE` needs `link_url`.
- Text variants: `primary_texts`, `headlines`, `descriptions` take 1 to 5 distinct values each. Two or more variants need an Awareness, Engagement, Leads or Sales objective; a Traffic campaign rejects them at ad creation.
- Set now what you cannot add later: `url_tags` (UTM parameters), `self_ai_disclosure` (ask the user; never decide it for them) and `display_link`. `url_tags` is still rolling out per calling app: where it is not enabled the create is rejected and nothing is written. Then retry without it and tell the user to add the UTMs in Ads Manager before the ad runs. Meta's reference lists only `name`, `status` and `adlabels` as updatable on a creative.
- `name` is optional but shows in the creative library. Use the ad's name.

## Ads: `ads_create_ads`

The tool is `ads_create_ads` (plural; some descriptions still say `ads_create_ad`). It takes `ad_account_id` at the root and an `ads` array of 1 to 5 items, each with `ad_set_id`, `ad_name` and `creative`.

- `creative` is a JSON string: `{"creative_id":"<id>"}`, or an inline `{"object_story_spec":{"page_id":"<id>","link_data":{...}}}`. `page_id` inside `object_story_spec` is mandatory.
- Inline video: `video_data` needs a thumbnail (`image_hash` or `image_url`), and `link_description` needs a `call_to_action`.
- A result marked `UNKNOWN` may still have been written. Reconcile with `ads_get_ad_entities` before you retry, and never replay the whole batch.

## Draft mode and activation

When the connector says draft mode is on, creates stage objects in the Ads Manager draft and return `status: DRAFT`. Nothing exists live until `ads_activate_entity` publishes it.

- After each create or edit, read `active_errors` in the response, or `ads_get_ad_entities` with `object_state=draft`, and fix blocking errors with `ads_update_entity`. Activation refuses to publish while any object has one.
- The campaign description says published objects go live `ACTIVE`; the activation description says staged status is kept unless `publish_as_active` is set. Read `effective_status` back after publishing and report it.
- Outside draft mode, activate top-down, one object per call: campaign, then ad set, then ads. A child does not deliver while a parent is paused.
- A publish returns `PUBLISHING`, a handoff. Confirm with a live read, not with the draft disappearing.

## Edits: `ads_update_entity`

Required: `ad_account_id` (the entity's real owner), `entity_id` (one numeric id), `entity_type` (`campaign`, `ad_set`, `ad`), and `fields` as a JSON-encoded object.

- `fields` uses API names, not create-tool argument names: `name`, `daily_budget`, `lifetime_budget`, `bid_strategy`, `start_time`, `stop_time`. `campaign_name`, `campaign_daily_budget`, `ad_set_name` and `ad_name` are rejected.
- To pause a live object send only `{"status":"PAUSED"}`. Do not call `ads_activate_entity` afterwards to "commit" it: that can undo the pause.
- Do not set `ACTIVE` here; use `ads_activate_entity`.
- `targeting` replaces the whole spec. Send every field you want to keep, `targeting_automation` included.
- A live ad's creative cannot change outside draft mode. Create a new creative and ad, then pause the old ad.
- Outside draft mode, a real edit on an `ACTIVE` object is paused by the tool unless `fields` sets `PAUSED`, `ARCHIVED` or `DELETED`. `status_forced_to_paused: true` tells you it happened.

## Common errors

No failed call was captured in this account's transcripts. The table lists the rejections the connector and Meta document for these calls, so the next session avoids them up front.

| Call | Symptom | Cause | Fix |
| --- | --- | --- | --- |
| any | call rejected for a missing `client_conversation_id` | the field is required on every call | one 20-character id per conversation |
| `ads_create_campaign` | `VALIDATION` on `objective` | legacy objective (`CONVERSIONS`, `LINK_CLICKS`) | ODAX value: `OUTCOME_SALES`, `OUTCOME_TRAFFIC`… |
| `ads_create_campaign` / `ads_create_ad_set` | budget rejected as too low, or 100× too high | amount sent in reais | multiply by `currency_offset`: R$ 40 → `4000`; check `min_daily_budget` |
| `ads_create_ad_set` | budget or `bid_strategy` rejected | the campaign is CBO | drop ad set budget fields, or create the campaign as ABO |
| `ads_create_ad_set` | "Performance goal isn't available" | `OUTCOME_SALES` + `WEBSITE` with no conversion signal, or a goal outside the objective's list | `promoted_object` with `pixel_id` + `custom_event_type`; pick from `valid_optimization_goals` |
| `ads_create_ad_set` | `pixel_id` rejected | no `custom_event_type` | add `"custom_event_type":"PURCHASE"` |
| `ads_create_ad_set` | hard `age_max` rejected | Advantage+ Audience is on | `"age_range":[25,54]` as a suggestion |
| `ads_create_ad_set` | interest rejected | invented or placeholder id | drop interests; go broad |
| `ads_create_ad_set` / `ads_activate_entity` | `error_subcode` 3858634 (advertiser missing) or 3858636 (payer missing) | the account must name a verified advertiser and payer for Brazil or another regulated country | set `regional_regulation_identities` to `{"universal_beneficiary":"<id>","universal_payer":"<id>"}` from `advertiser_verification.candidates` |
| `ads_creative_upload_media` | URL upload fails | share link, not the file bytes | download the file, then upload it as a local file or through `ads_create_upload_url` |
| `ads_create_creative` | rejected media | both `image_hash` and `image_url`, or neither | exactly one |
| `ads_create_creative` | CTA rejected | invented label, or no `link_url` | exact enum value plus `link_url` |
| `ads_create_creative` | rejected, nothing created, with `url_tags` set | `url_tags` not yet enabled for this calling app | retry without it; the user adds UTMs in Ads Manager |
| `ads_create_ads` | "Facebook Page is Missing" | no `page_id` inside `object_story_spec` | add it, or use a `creative_id` |
| `ads_create_ads` | video rejected | `video_id` still processing | poll `ads_get_ad_videos` until `ready` |
| `ads_create_ads` | "Your ad needs a video thumbnail" | inline `video_data` without image | add `image_hash` or `image_url` to `video_data` |
| `ads_create_ads` | several headlines rejected | Traffic objective | one variant, or a Sales/Leads/Engagement/Awareness campaign |
| `ads_create_ads` / `ads_create_creative` | Instagram identity rejected | `instagram_actor_id` sent | `instagram_user_id` from `ads_get_ig_accounts` |
| `ads_update_entity` | `VALIDATION`, unknown field | create-tool name such as `campaign_daily_budget` | API name such as `daily_budget` |
| `ads_update_entity` | `creative` rejected on a live ad | creatives of live ads are immutable | new creative and new ad, pause the old one |
| `ads_activate_entity` | refuses to publish | an object still has `active_errors` | read the draft, fix with `ads_update_entity`, retry |

## Launch practice

Lessons from the Noel Virtual account, in general terms. All are this skill's rule except where a source is named.

1. **Tag every link with UTMs.** Set `url_tags` on the creative: `utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content=a_crianca`. Without them, analytics cannot say which ad brought which buyer. `{{campaign.name}}` is the macro the connector's own example uses. For any other macro (the ad's name, the placement), copy it from Ads Manager's URL parameter builder, or write the ad's slug by hand as above, because `url_tags` cannot be added after the creative exists.
2. **Test the landing page in the in-app browsers before spending.** Nearly all ad clicks open in Instagram's or Facebook's own browser on a phone, not in Chrome. Test the full purchase there on Android, Samsung included. Observed at Noel Virtual in December 2026 (its own analytics, not public): 9 Samsung buyers in Instagram's browser reached the WhatsApp field and none reached the Pix step, because the field's per-key mask lost keystrokes.
3. **The price in the ad matches the product the link opens.** Observed at Noel Virtual (not public): an ad that led with R$ 19,90, the price of one child's video, sent a family-video buyer (R$ 29,90) to a page where the number did not match, and they asked about the price and left. Name the product with its own price, or link to the matching option.
4. **Pixel and privacy when the site handles children's data.** Turn off automatic configuration with `fbq('set', 'autoConfig', false, '<PIXEL_ID>')` before `init`: it sends button text and page metadata, and a button can hold a child's name. Send form events with no parameters. Keep the pixel off pages whose address is a private key (order, gift and referral links). Report purchases server-side through the Conversions API with the same `event_name` and an `event_id` equal to the browser's `eventID`, so Meta drops the duplicate.
5. **Optimize for the event that pays.** `promoted_object` uses `PURCHASE`, or the deepest event with enough volume, not page views. Before you create the ad set, check in `ads_get_dataset_stats` or Events Manager that the event really fires.
6. **Paused, confirmed, read back.** See "Safety rule". Check the activity log for what changed, since it also records Meta's own changes.
7. **Do not build the funnel on WhatsApp marketing messages.** They are not ads, but a launch plan often adds one. WhatsApp Cloud API error 131049 means Meta did not deliver a marketing message "to maintain healthy ecosystem engagement", and retrying does not guarantee delivery. This skill's rule: do not plan a funnel step on a marketing template to a lead who never wrote to the business.

## Pitfalls

- Do not send a budget in reais. Multiply by `currency_offset`.
- Do not create anything active, and do not call `ads_activate_entity` without the user's yes for those objects.
- Do not put a budget on an ad set under a CBO campaign.
- Do not send `pixel_id` without `custom_event_type`.
- Do not turn Advantage+ Audience off because of a persona. Send the age as `age_range`.
- Do not invent interest ids, CTA values or macro names.
- Do not reuse create-tool argument names in `ads_update_entity`.
- Do not retry a batch item marked `UNKNOWN`. Reconcile first.
- Do not create the creative before you set `url_tags` and ask the user about `self_ai_disclosure`. Neither can be added later.
- Do not spend before the landing page works in Instagram's browser on Android.

## Files

- `references/sources.md`: read when you need the page behind a claim or want to recheck one.
