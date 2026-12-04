# Publishing a children's game on Google Play

What one Godot 4.7.2 game for ages 6 to 10 needed to reach production review, done in Play Console on 2026-12-03 on a business account that already had production access. Play Console screens change; treat the order as a checklist from one account's experience, not as Google's documentation. Timings and screen behaviour below were observed, not taken from a Google page.

## Order of work

1. **Bundle on the production track.** Upload the signed AAB (`android.md`) to a draft production release, with release notes per language.
2. **App content**, every item on the dashboard:
   - Privacy policy URL. A children's game needs its own page that names what the game sends, to whom, and how a parent asks for deletion.
   - Ads: say whether the build shows ads today, not whether it will.
   - Target audience and content: targeting children puts the app under the Families policies. Apps that meet them can opt in to Teacher Approved; Google does not guarantee inclusion.
   - Content rating (IARC questionnaire). Accepting its terms is the account owner's call.
   - Data safety: list each data type the build and its SDKs send, such as crash logs, diagnostics, an app-generated ID or approximate location from an IP. Answer for the build being uploaded; update it when ads or purchases arrive.
   - Advertising ID, government, financial and health declarations.
3. **Store settings.** App category and the store contact e-mail. The contact editor has its own "Save and publish" and then a second "Save and publish" in a confirmation dialog; closing the editor after the first click saves nothing.
4. **Store listing.** Name, short and full description, icon 512x512, feature graphic 1024x500, phone screenshots, and an optional YouTube trailer. Play refuses a private video; use unlisted or public.
5. **Countries.** Add them in the production track's Countries / regions tab, then Save. Countries can be added later without a new bundle.
6. **Release.** Edit release, Next, read the errors and warnings, Save.
7. **Send for review** from Publishing overview. Play runs quick checks for up to about 15 minutes, then the changes are "in review"; the Console showed a wait of up to 7 days. With managed publishing off, the app goes live when approved.

Warnings about a missing deobfuscation file or native debug symbols do not block a release. They only make crash reports harder to read.

## Play Games Services

Observed with the `godot-play-game-services` plugin on Godot 4.7.2, 2026-12-04:

- The Play Games SDK signs the player in when the app starts. Removing `PlayGamesInitProvider` from the manifest to stop that broke every later call with "PlayGamesSdk has not been initialized". Keep the provider. The start-up sign-in then runs before any parental switch can act, so name Play Games in the privacy page and the Data safety form; a switch can gate only the later calls.
- The OAuth consent screen's brand (name and logo) shows to users only after Google verifies it. The domains in the home page, privacy and terms links must be authorized on the Branding page and verified in Google Search Console by an owner or editor of the Cloud project. The Cloud console asked each account we signed in with to turn on 2-step verification; with several Google accounts in one browser, add `authuser=N` to the console URL to pick the account that owns the project.

## Decisions the agent leaves to the owner

- Accepting terms (IARC, program agreements) and ticking legal certifications, such as compliance with children's privacy laws.
- Sending for review: it is outward-facing and starts Google's clock.
- Countries outside the home market. A children's game that ships first in Brazil under LGPD and ECA Digital needs legal advice before EU countries: GDPR article 8 asks for parental consent for under-16s (member states may lower it to 13), and the privacy page cites only Brazilian law.
- The store contact e-mail and website, which are public.

## Browser automation notes

- Material checkboxes and radios in the Console tick only when the click lands on the box itself (`.mdc-checkbox__background`), not on the label text. Scroll the box to the middle of the screen first, then read the checked state back with a script before moving on.
- Typing into a field that shows placeholder text can leave the model empty; set the value through the form input instead and check it.
- Screenshots can lag behind the page. Read the page text to confirm a save.
