// The effect gallery: the page and bundles load, a broken effect stays on its own
// card, and nothing outside the known files is served.

import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeRgba } from '../../skills/game-vfx/scripts/image';
import { serve } from '../../skills/game-vfx/scripts/gallery';

const core = join(import.meta.dir, '../../skills/game-vfx/scripts/vfx');
const base = mkdtempSync(join(tmpdir(), 'gallery-test-'));
const fx = join(base, 'fx');
const art = join(base, 'art');
mkdirSync(fx);
writeFileSync(
	join(fx, 'dot.ts'),
	`/**
 * A dot.
 */
import { defineEffect } from ${JSON.stringify(join(core, 'effect.ts'))};
export default defineEffect({
	name: 'dot', size: { w: 8, h: 8 }, origin: { x: 4, y: 4 }, loop: false, cooldownTicks: 30,
	timeline: { durationTicks: 6, impactTick: 0, windupTicks: 0, hitStopTicks: 0, shake: null, cues: [] },
	ramps: { dot: ['#000000', '#888888', '#ffffff'] },
	create: (ctx) => ({ draw: (p) => p.px(0, 0, ctx.ramp('dot')[2] ?? 0) }),
});
`,
);
writeFileSync(join(fx, 'broken.ts'), 'export default {{{ nope');
writeFileSync(join(base, 'secret.ts'), "export default 'TOPSECRET';");

writeRgba(Buffer.from([255, 0, 0, 255]), { width: 1, height: 1 }, join(art, 'hero/attack/00.png'));
writeRgba(Buffer.from([255, 0, 0, 255]), { width: 1, height: 1 }, join(art, 'unlisted.png'));
writeRgba(Buffer.from([255, 0, 0, 255]), { width: 1, height: 1 }, join(base, 'secret.png'));
symlinkSync(join(base, 'secret.png'), join(art, 'hero/attack/01.png'));
writeFileSync(
	join(art, 'hero.anim.json'),
	JSON.stringify({
		version: 1,
		name: 'hero',
		style: 'pixel',
		tickHz: 60,
		frame: { w: 1, h: 1 },
		pivot: { x: 0, y: 1 },
		clips: { attack: { frames: ['hero/attack/00', 'hero/attack/01'], ticks: [2, 2], loop: false, events: [{ frame: 1, name: 'hit' }] } },
	}),
);

const server = await serve({ fx, sprites: art });
afterAll(() => {
	server.stop(true);
	rmSync(base, { recursive: true, force: true });
});

const get = (path: string) => fetch(new URL(path, server.url));
/** The path as written: `fetch` would fold `..` before sending it. */
const raw = (path: string, headers: Record<string, string> = {}) =>
	new Promise<number>((done, failed) => {
		request({ host: '127.0.0.1', port: server.port, path, headers }, (response) => {
			response.resume();
			done(response.statusCode ?? 0);
		})
			.on('error', failed)
			.end();
	});

test('the page and its script load from this machine only', async () => {
	expect(server.hostname).toBe('127.0.0.1');
	const page = await (await get('/')).text();
	expect(page).toContain('src="/app.js"');
	expect(page).not.toMatch(/(src|href)="https?:/);
	const app = await (await get('/app.js')).text();
	expect(() => new Bun.Transpiler({ loader: 'js' }).transformSync(app)).not.toThrow();
	expect(app).toContain('createEffect');
	expect(await raw('/', { host: 'evil.example' })).toBe(403);
});

test('a broken effect carries its error and leaves the others working', async () => {
	const data = (await (await get('/data')).json()) as { effects: Array<{ name: string; error?: string }> };
	expect(data.effects.map((e) => e.name)).toEqual(['broken', 'dot']);
	expect(data.effects[0]?.error).toContain('broken.ts');
	expect(data.effects[1]?.error).toBeUndefined();
	expect((await get('/fx/broken.js')).status).toBe(404);
	const code = await (await get('/fx/dot.js')).text();
	const module = (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as { default: { name: string } };
	expect(module.default.name).toBe('dot');
});

test('the check verdict comes back for the chosen effect', async () => {
	const report = (await (await get('/check/dot')).json()) as { effect: string; errors: string[] };
	expect(report.effect).toBe('dot');
	const broken = (await (await get('/check/broken')).json()) as { ok: boolean };
	expect(broken.ok).toBe(false);
}, 20_000);

test('only listed effects and frames are served', async () => {
	await get('/data');
	expect((await get('/sprite/0/hero/attack/00.png')).status).toBe(200);
	for (const path of [
		'/fx/../secret.js',
		'/fx/%2e%2e%2fsecret.js',
		'/check/%2e%2e%2fsecret',
		'/sprite/0/unlisted.png',
		'/sprite/0/hero/attack/01.png',
		'/sprite/0/../secret.png',
		'/sprite/0/%2e%2e%2fsecret.png',
		'/sprite/0/%',
		'/secret.ts',
		'/vfx/effect.ts',
	]) {
		expect([path, await raw(path)]).toEqual([path, 404]);
	}
});

test('a saved effect changes the version and is built again', async () => {
	const version = async () => ((await (await get('/version')).json()) as { version: string }).version;
	const before = await version();
	writeFileSync(join(fx, 'broken.ts'), 'export default 1;\n');
	expect(await version()).not.toBe(before);
	expect((await get('/fx/broken.js')).status).toBe(200);
});
