// The gallery server: what it serves, what it refuses, and how names reach the page.

import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeRgba } from '../../skills/game-sprites/scripts/image';
import { collect, serve } from '../../skills/game-sprites/scripts/review';

const base = mkdtempSync(join(tmpdir(), 'review-test-'));
const root = join(base, 'art');
const dot = Buffer.from([255, 0, 0, 255]);
writeRgba(dot, { width: 1, height: 1 }, join(root, 'dot/idle/00.png'));
writeRgba(dot, { width: 1, height: 1 }, join(base, 'secret.png'));
mkdirSync(join(base, 'private'));
writeRgba(dot, { width: 1, height: 1 }, join(base, 'private/secret.png'));
symlinkSync(join(base, 'private'), join(root, 'linked'));
const anim = {
	version: 1,
	name: 'dot',
	style: 'pixel',
	tickHz: 60,
	frame: { w: 1, h: 1 },
	pivot: { x: 0, y: 1 },
	clips: { idle: { frames: ['dot/idle/00'], ticks: [1], loop: true, events: [{ frame: 0, name: '<img src=x>' }] } },
};
await Bun.write(join(root, 'dot.anim.json'), JSON.stringify(anim));
await Bun.write(join(base, 'outside.anim.json'), JSON.stringify(anim));
symlinkSync(join(base, 'outside.anim.json'), join(root, 'link.anim.json'));

const server = serve(root);
afterAll(() => {
	server.stop(true);
	rmSync(base, { recursive: true, force: true });
});
const status = async (path: string, init?: RequestInit) => (await fetch(`${server.url}${path}`, init)).status;

test('listens on this machine only and checks the host name', async () => {
	expect(server.hostname).toBe('127.0.0.1');
	expect(await status('', { headers: { host: 'evil.example' } })).toBe(403);
});

test('serves frames of the folder and nothing outside it', async () => {
	expect(await status('frames/dot/idle/00.png')).toBe(200);
	for (const path of [
		'frames/..%2Fsecret.png',
		'frames/%2E%2E%2Fsecret.png',
		`frames/${encodeURIComponent(join(base, 'secret.png'))}`,
		'frames/linked/secret.png',
		'frames/dot.anim.json',
		'frames/%E0%A4%A',
		'secret.png',
	]) {
		expect([path, await status(path)]).toEqual([path, 404]);
	}
});

test('never builds markup from names in the files', async () => {
	const html = await (await fetch(server.url)).text();
	expect(html).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
	expect(html).not.toContain('<img src=x>');
	const data = (await (await fetch(`${server.url}data`)).json()) as { entries: { path: string; file?: unknown }[] };
	// A linked anim.json that points outside is not listed or not read.
	expect(data.entries.filter((e) => e.file).map((e) => e.path)).toEqual(['dot.anim.json']);
});

test('leaves out the packed copy and puts unreadable files last', async () => {
	await Bun.write(join(root, 'atlas/dot.anim.json'), JSON.stringify(anim));
	await Bun.write(join(root, 'atlas/dot.combat.json'), '{}');
	await Bun.write(join(root, 'a-broken.anim.json'), JSON.stringify({ ...anim, name: 'gone', clips: { idle: { ...anim.clips.idle, frames: ['gone/00'] } } }));
	const entries = (await collect(root)).filter((e) => e.path !== 'link.anim.json');
	expect(entries.map((e) => e.path)).toEqual(['dot.anim.json', 'a-broken.anim.json']);
	expect(entries[1]?.error).not.toContain(root);
});
