# Crash reporting for a browser client

The server logs what it saw. This is what the player's browser saw. Godot builds: `game-godot/references/sentry.md`. Alert rules: `references/sentry-alerts.md`.

### Crash reporting

What: the client sends each unhandled failure, with its stack, build and recent context, to a collector.
Apply: use a service SDK (Sentry's `@sentry/browser`, checked at 11.29.0) unless you have a reason to own the pipeline. Then add the game parts below.
Best on: every client that reaches players. Do not use it as an analytics stream or for expected errors such as a lost network.
Check: throw on purpose in a production build. The report arrives once, with readable file and line, the release and the last game events.

## What to catch

| Failure | How |
|---|---|
| Uncaught exception | `window` `error` event. The SDK's global handlers do it. |
| Rejected promise with no handler | `unhandledrejection` event. Same. |
| WebGL context lost | `webglcontextlost` on the canvas. It is not an exception: capture a message yourself. The recovery steps are in `game-client`. |
| WebGPU device lost | the `device.lost` promise; ignore `reason === 'destroyed'`, which is your own `destroy()`. |
| Frozen or desynced game | your own check, for example no server snapshot applied for some seconds. Capture one message. |

An error from a script on another origin, loaded without CORS, arrives as "Script error." with no file or line. Serve game scripts from your origin, or load them with `crossorigin` and the matching CORS header.

```ts
import * as Sentry from '@sentry/browser';

Sentry.init({
	dsn: SENTRY_DSN,
	release: BUILD_ID, // the same id you upload source maps for
	environment: ENVIRONMENT,
	dataCollection: { userInfo: false }, // on by default in version 11
	maxBreadcrumbs: 50, // default 100
});

canvas.addEventListener('webglcontextlost', () => {
	Sentry.captureMessage('webglcontextlost', 'warning');
});
```

## Release and source maps

Without a release and source maps a minified stack says nothing. Build with `bun build --sourcemap=external`, then in CI run `sentry sourcemap inject <dir>` and `sentry sourcemap upload <dir>` on the exact files you deploy. Inject changes the files, so inject before publishing them. Whether to serve the `.map` files to the public is your choice; upload works either way. Send the build id to the server in the handshake too, so both sides of a bug can be matched.

## Breadcrumbs of game state

A stack shows where, not what the player was doing. Add a short trail with `Sentry.addBreadcrumb`:

```ts
Sentry.addBreadcrumb({ category: 'game', message: 'room_joined', data: { roomId, mode, tick } });
```

Record changes, not frames: scene loaded, room joined, match ended, reconnect, quality setting changed, flag values. Add the seed and tick when the client has them: with the server's input log they replay the bug (`game-testing`).

## Dedupe and volume

A bug inside the frame loop throws on every frame. The SDK's dedupe integration drops repeats of the previous event, and the service groups the rest. This skill's rule: also stop after a set number of reports per session (starting value 20) in `beforeSend`, and stop the loop on a fatal error instead of throwing forever. `sampleRate` drops events at random; keep 1.0 until volume forces it, or you lose rare crashes.

## What not to send

- Names, emails, chat text, typed input.
- Session tokens and cookies, including tokens in the WebSocket URL. Scrub them in `beforeSend` and `beforeBreadcrumb`; automatic breadcrumbs include console lines and request URLs.
- The full game state: other players' data is in it.
- Anything before consent where the law or a children's audience asks for it.

## Without a service

A small route on your own server can take `{ message, stack, release, breadcrumbs }`, sent with `navigator.sendBeacon` (64 KiB queue limit). Cap the body size and rate limit it: anyone can call it. You then own grouping, source-map decoding and alerts.
