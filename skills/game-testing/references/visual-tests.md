# Visual tests, review and bisecting

For what a state hash cannot see: the picture, the motion, the feel.

## Pick

| Need | Term |
|---|---|
| Compare before and after a change | A/B captures |
| Judge without bias toward your own work | Blind review |
| Move toward a target picture | Reference matching |
| Judge materials and models on neutral ground | Look development |
| Catch an unwanted change of picture | Visual regression testing |
| Find the commit that broke it | Bisecting regressions |
| Learn what a real player does | Playtesting |

### A/B captures

What: two captures of the same moment, one without and one with a change.
Apply: fix everything except the change: seed, input log, camera, time of day, resolution, device pixel ratio, quality settings. Toggle the change with a flag or URL parameter in one build, so nothing else differs. Capture a still for look, and a short clip for motion (screen shake, easing, hitstop): a still cannot show them. Save as `<scene>-a.png` and `<scene>-b.png`, and keep the key apart.
Best on: rendering, post-processing, animation and feel tuning. Useless when the two builds also differ in content.
Check: capture A twice. If the two differ, the setup is not fixed yet.

### Blind review

What: the judge does not know which capture is new.
Apply: rename to X and Y in random order. Write the question first, about one quality: "In which is the enemy easier to see?". Allow "no difference". Then open the key. With people, ask several and alternate the order. When an AI agent judges its own work:

1. Same camera, seed and resolution for both.
2. Shuffle the names, and keep file names, commit messages and the diff away from the reviewer.
3. Give the images to a fresh agent that did not make the change and was not told there was one.
4. Ask twice with the order swapped. Language-model judges are sensitive to which answer comes first. If the two verdicts disagree, call it no difference.
5. Require the reason to point at something visible: a place in the frame, an edge, a colour.

Best on: any choice made by taste. It does not say whether players will enjoy it; playtest for that.
Check: hand the judge two identical images now and then. A confident winner means the verdicts are worth little.

### Reference matching

What: working toward a chosen photo, painting or game frame and measuring the gap.
Apply: pick one reference per scene and write what to match, in order: exposure and contrast, main light direction and softness, colour of light and shadow, material response, detail density, atmosphere. Match the camera (field of view, height, angle) first. Compare side by side at the same size, in greyscale for values, then in colour. Change one thing per capture. Use a reference you may look at; do not ship it or its pixels.
Best on: a realistic or strongly defined art direction. Skip for flat UI, and do not chase a photo with a renderer budgeted for a phone (`game-rendering` owns the techniques).
Check: a blind reviewer ranks the new capture closer to the reference than the old one.

### Look development

What: tuning assets and materials in a fixed, neutral scene before they meet game lighting.
Apply: build one test scene: neutral environment light, no colour grade, no bloom, a fixed camera and a turntable. Add a mid-grey ball (base colour 0.18 in linear space is the common value) to read light strength and shadow, a chrome ball to read where light comes from and what reflects, and a colour chart to compare colour. In three.js, `RoomEnvironment` through `PMREMGenerator.fromScene` gives a neutral environment without an HDR file. Godot and Unity: a scene with the same three objects and one sky. Then check each asset again under two or three game lightings. Tone mapping changes the values you see, so keep it the same as the game's (`game-rendering`).
Best on: PBR materials and many assets from different sources. Little use for hand-painted unlit sprites: there, compare against the style sheet.
Check: the grey ball reads grey, not tinted or clipped. If it does not, fix the scene before the asset.

### Visual regression testing

What: an automated comparison of a new screenshot with an approved one.
Apply (web): Playwright's `toHaveScreenshot` writes the reference on the first run and compares after that; `bunx playwright test --update-snapshots` replaces it after a change you checked. `threshold` is the per-pixel colour difference allowed (0 to 1, default 0.2); `maxDiffPixels` or `maxDiffPixelRatio` allow some differing pixels. Start strict and loosen only for noise you have seen.

```ts
import { expect, test } from '@playwright/test';

test.use({
	viewport: { width: 1280, height: 720 },
	deviceScaleFactor: 1,
	launchOptions: {
		args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'],
	},
});

test('level 1 at tick 300', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
	await page.goto('/?test=1&seed=42');
	// The game's own hook: run exactly 300 fixed steps, draw once, stop the loop.
	await page.evaluate(() => (window as unknown as { step(n: number): void }).step(300));
	await expect(page.locator('canvas')).toHaveScreenshot('level-1.png', {
		maxDiffPixels: 100, // starting value, tune to the noise you see
		mask: [page.locator('[data-test="fps"]')],
	});
});
```

A canvas game keeps animating, and the screenshot waits for two equal frames, so the loop must stop. `animations: 'disabled'` covers CSS and Web Animations only. Software rendering (SwiftShader) is stable across machines of one image but is not what players see; a GPU run catches driver problems but needs a fixed machine. References are named per browser and platform, so make them where CI runs.

Godot: capture with a rendering window (not `--headless`, which selects a headless display driver; use a virtual display on Linux CI, not verified here), run with `--fixed-fps 60`, `await RenderingServer.frame_post_draw`, take `get_viewport().get_texture().get_image()`, and compare with `Image.compute_image_metrics`. Unity: the Graphics Test Framework package renders test images and compares them with references; its docs describe 9.0 as a pre-release. Do not pass `-nographics`, which skips the graphics device.
Best on: menus, HUD, level layouts, shader output at a frozen frame. Skip screens that change with every content edit, and particles you cannot seed.
Check: change one colour; the test fails and the diff image shows the place.

### Bisecting regressions

What: a binary search through commits for the first bad one.
Apply: write a script that exits 0 for good, 1 to 127 except 125 for bad, and 125 when the commit cannot be tested. Keep it outside the repository, because bisect checks out old files over it. Run in a separate worktree so your work stays put.

```ts
// bisect-check.ts
const install = Bun.spawnSync(['bun', 'install', '--frozen-lockfile']);
if (!install.success) process.exit(125);
const run = Bun.spawnSync(['bun', 'test', 'replay'], { stdout: 'inherit', stderr: 'inherit' });
process.exit(run.success ? 0 : 1);
```

```bash
git bisect start <bad-commit> <good-commit>
git bisect run bun /path/outside/the/repo/bisect-check.ts
git bisect reset
```

A test that did not exist at the old commit fails for the wrong reason: copy it in from the script, or return 125. For a flaky failure, run it several times in the script and call one failure bad. Migrations run forward only, so give each step a fresh local database.
Best on: deterministic failures and many commits: broken hashes, a slower tick, a changed screenshot. For a judgement call, mark each step yourself with `git bisect good` or `bad`.
Check: the found commit, reverted on top of the current branch, makes the check pass.

### Playtesting

What: a person plays while you watch, to learn what they do and understand. It tests the design, not the code.
Apply: decide the one question before the session, do not explain the game, and record the screen and the seed so a bug can be replayed. Planning and questions are in `game-design-fundamentals`. A paper playtest with simulated players, before anything is built, is the `game-playtest` command.
Best on: clarity, difficulty, onboarding, feel. Poor for rare bugs: that is fuzzing's job.
Check: each session ends with a change to make or a question answered.
