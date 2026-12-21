# Sources

Each line names the page or tool description read and the claim it supports. "MCP description" lines come from the Meta Ads MCP connector's tool descriptions, read through the connector on 2026-12-21; the link on those lines is the Marketing API page for the object the tool writes, so you can check the API side. Lines marked "this skill's rule" are advice. Lines marked "observed in the Noel Virtual account" come from that account's activity log and analytics, with no docs page.

## Connector conventions

- MCP description, every `ads_*` tool (2026-12-21) - https://developers.facebook.com/docs/marketing-api/ - supports: `client_conversation_id` of exactly 20 letters and digits on every call, reused and replaced by the value a response returns; `client_model`; `advertiser_job` kept across a request; JSON-string object fields - checked 2026-12-21
- MCP description, `ads_create_campaign`, `ads_create_ad_set`, `ads_update_entity`, `ads_activate_entity` (2026-12-21) - https://developers.facebook.com/docs/marketing-api/ - supports: draft mode stages objects with `status: DRAFT` and `active_errors`; `ads_activate_entity` refuses to publish with blocking errors; publish returns `PUBLISHING`; a staged campaign publishes its subtree; `object_ids`, `allow_partial_publish`, `publish_as_active`, `ignore_validation_errors`; live activation is top-down; a live pause must not be followed by activation - checked 2026-12-21

## Campaigns

- MCP description, `ads_create_campaign` (2026-12-21) - https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-group/ - supports: required fields; ODAX-only objectives and `VALIDATION` on legacy values; `buying_type` always set; CBO vs ABO fields; budgets × `currency_offset`; `valid_optimization_goals` and `recommended_optimization_goal` in the response; created PAUSED - checked 2026-12-21
- Meta, "Budgets" (developers.facebook.com) - https://developers.facebook.com/docs/marketing-api/bidding/overview/budgets - supports: budgets are set in the account currency's minimum denomination, such as cents - checked 2026-12-21

## Ad sets

- MCP description, `ads_create_ad_set` (2026-12-21) - https://developers.facebook.com/docs/marketing-api/reference/ad-campaign/ - supports: required fields; `IMPRESSIONS` valid for every goal; goal list per objective and "Performance goal isn't available"; budget fields rejected under CBO; `min_daily_budget`; `lifetime_budget` needs `end_time`; Advantage+ Audience defaults, `age_range`, the four off reasons and `advantage_audience_off_reason`; no invented interest ids; placements inside `targeting`; error_subcodes 3858634 and 3858636 and `regional_regulation_identities`, Brazil named among the countries "depending on the ad account"; `advertiser_autofill` - checked 2026-12-21
- Meta, "Ad Promoted Object" (developers.facebook.com) - https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-promoted-object - supports: a `pixel_id` must come with `custom_event_type`; `pixel_id` is used with offsite conversion campaigns - checked 2026-12-21
- Meta Business Help Center, "Budget is too low" - https://www.facebook.com/business/help/1870791083202806 - supports: an ad set below the minimum budget cannot run; the minimum is a daily amount that also applies to lifetime budgets - checked 2026-12-21
- Meta Business Help Center, "About advertiser and payer transparency for ads" - https://www.facebook.com/business/help/721913190475838 - supports: some countries require the advertiser and payer of an ad; a default can be set in Advertising Settings - checked 2026-12-21

## Media and creatives

- MCP description, `ads_creative_upload_media` (2026-12-21) - https://developers.facebook.com/docs/marketing-api/reference/ad-image/ - supports: `URL` uploads need `media_type` and a direct link; share links fail; `LOCAL_FILE` and the `ads_create_upload_url` / `ads_finalize_upload` path; video `processing` until `ready`; upload the original and ask before resizing - checked 2026-12-21
- MCP description, `ads_create_creative` (2026-12-21) - https://developers.facebook.com/docs/marketing-api/reference/ad-creative/ - supports: required fields per format; exactly one of `image_hash` / `image_url`; CTA enum and `link_url` rule with the `NO_BUTTON` and `VIEW_INSTAGRAM_PROFILE` exceptions; `url_tags` rejected where not yet enabled for the calling app; `instagram_user_id` for Instagram delivery; 1 to 5 text variants and the objective limit; `url_tags` example with `{{campaign.name}}` and no adding it later; `self_ai_disclosure` is the advertiser's call and cannot be set afterwards; `display_link` immutable - checked 2026-12-21
- Meta, "Ad Creative" reference (developers.facebook.com) - https://developers.facebook.com/docs/marketing-api/reference/ad-creative/ - supports: `url_tags` are query parameters appended to clicked URLs; the update endpoint lists only `name`, `status`, `adlabels` (and `account_id`) - checked 2026-12-21
- Meta Business Help Center, dynamic URL parameters article (title read, body behind a login on 2026-12-21) - https://www.facebook.com/business/help/2360940870872492 - supports: nothing beyond the page's existence; macro names other than `{{campaign.name}}` are not confirmed here - checked 2026-12-21

## Ads and edits

- MCP description, `ads_create_ads` (2026-12-21) - https://developers.facebook.com/docs/marketing-api/reference/adgroup/ - supports: 1 to 5 ads per call; `ad_set_id`, `ad_name`, `creative`; `page_id` required in `object_story_spec` ("Facebook Page is Missing"); video readiness, thumbnail and `link_description` rules; `instagram_actor_id` rejected; reconcile `UNKNOWN` items, never replay a batch - checked 2026-12-21
- MCP description, `ads_update_entity` (2026-12-21) - https://developers.facebook.com/docs/marketing-api/reference/adgroup/ - supports: API field names, not create-tool names; pause with `{"status":"PAUSED"}` only; no `ACTIVE`; `targeting` replaces the spec; live creatives immutable outside draft mode; `status_forced_to_paused`; `DELETED` is permanent - checked 2026-12-21

## Pixel, Conversions API, WhatsApp

- Meta, "Meta Pixel advanced" (developers.facebook.com) - https://developers.facebook.com/docs/meta-pixel/advanced/ - supports: `fbq('set', 'autoConfig', false, '<PIXEL_ID>')` above `init` stops button click and page metadata collection - checked 2026-12-21
- Meta, "Handling duplicate Pixel and Conversions API events" (developers.facebook.com) - https://developers.facebook.com/docs/marketing-api/conversions-api/deduplicate-pixel-and-server-events - supports: the Pixel `eventID` must match the Conversions API `event_id`, and `event` must match `event_name`; dedup within 48 hours - checked 2026-12-21
- Meta, "WhatsApp Cloud API error codes" (developers.facebook.com) - https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes - supports: 131049, marketing message not delivered "to maintain healthy ecosystem engagement"; retrying does not guarantee delivery - checked 2026-12-21

## Noel Virtual account

These observations have no public page, so they sit outside the cited list. The account's activity log, read through the connector on 2026-12-21, shows its two ads and their ad set created through "ads MCP server" on 2026-12-18. The in-app browser case (lesson 2) and the price case (lesson 3) come from the site's own analytics and support conversations in December 2026.
