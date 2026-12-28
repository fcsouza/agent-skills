/**
 * A local page to watch every effect of a folder play live, at real speed.
 *
 *   bun gallery.ts [--port 0] [--fx <folder>] [--sprites <folder with an anim.json>]
 *
 * Prints {"url": …} and serves on 127.0.0.1 until stopped. The page and each
 * effect are bundled with Bun.build; nothing comes from outside. An effect that
 * does not build or does not load shows its error on its own card. A saved
 * effect file is rebuilt and reloaded in the open page. The check.ts verdict of
 * the chosen effect is computed on demand in a child process.
 *
 * Effects are code: they run in the page and, for the check, in Bun. Point
 * `--fx` only at files you would run.
 *
 * Time in the page is in ticks of 1/60 s, sizes in art pixels.
 */

import { existsSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { type AnimFile, isMirror, isSafeName, validateAnim } from '../boilerplate/anim-types';
import { PAGE } from './gallery/page';
import { fail, usageError } from './image';
import type { CheckReport } from './vfx/check';

const HERE = import.meta.dir;
const VFX = join(HERE, 'vfx');

interface Built {
	code?: string;
	error?: string;
}

export interface SpriteFile {
	path: string;
	/** URL prefix of this file's frames. */
	base: string;
	file?: AnimFile;
	error?: string;
}

const message = (error: unknown): string => {
	if (error instanceof AggregateError) return error.errors.map(message).join('\n');
	const text = error instanceof Error ? error.message : String(error);
	const at = (error as { position?: { file?: string; line?: number } } | null)?.position;
	return at?.file ? `${basename(at.file)}:${at.line} ${text}` : text;
};

async function bundle(entry: string): Promise<Built> {
	try {
		const result = await Bun.build({ entrypoints: [entry], target: 'browser', format: 'esm' });
		const output = result.outputs[0];
		if (!result.success || !output) return { error: result.logs.map(message).join('\n') || 'the build failed' };
		return { code: await output.text() };
	} catch (error) {
		return { error: message(error) };
	}
}

/** The page's script. */
async function bundleApp(): Promise<string> {
	const built = await bundle(join(HERE, 'gallery/client.ts'));
	if (built.code === undefined) throw new Error(`the page does not build: ${built.error}`);
	return built.code;
}

/** Changes when a source file under one of the folders is added, removed or saved. */
function stampOf(...folders: string[]): string {
	const parts: string[] = [];
	for (const folder of folders) {
		for (const path of new Bun.Glob('**/*.{ts,json,png}').scanSync({ cwd: folder })) {
			if (path.includes('node_modules')) continue;
			try {
				const info = statSync(join(folder, path));
				parts.push(`${path}:${info.mtimeMs}:${info.size}`);
			} catch {
				// removed between the scan and the stat
			}
		}
	}
	return Bun.hash(parts.sort().join('|')).toString(36);
}

/** Effect files of a folder, by name. Files starting with `_` are helpers. */
function effectFiles(folder: string): Map<string, string> {
	const names = [...new Bun.Glob('*.ts').scanSync({ cwd: folder })]
		.map((file) => file.slice(0, -3))
		.filter((name) => isSafeName(name) && !name.startsWith('_') && !name.endsWith('.test') && !name.endsWith('.d'))
		.sort();
	return new Map(names.map((name) => [name, join(folder, `${name}.ts`)]));
}

/** The anim files under `root` and, for each URL they may ask for, the PNG behind it. */
async function sprites(root: string): Promise<{ files: SpriteFile[]; frames: Map<string, string> }> {
	const frames = new Map<string, string>();
	const inside = realpathSync(root) + sep;
	const paths = [...new Bun.Glob('**/*.anim.json').scanSync({ cwd: root })].filter((p) => !p.includes('node_modules')).sort();
	const files = await Promise.all(
		paths.map(async (path, i): Promise<SpriteFile> => {
			const base = `/sprite/${i}/`;
			try {
				const real = realpathSync(join(root, path));
				if (!real.startsWith(inside)) throw new Error('the file is outside the folder');
				const file = (await Bun.file(real).json()) as AnimFile;
				const errors = validateAnim(file);
				if (errors.length > 0) throw new Error(errors.join('; '));
				for (const clip of Object.values(file.clips)) {
					if (isMirror(clip)) continue;
					for (const name of clip.frames) {
						for (const suffix of file.emission ? ['.png', '.emission.png'] : ['.png']) {
							const png = join(root, dirname(path), `${name}${suffix}`);
							if (existsSync(png) && realpathSync(png).startsWith(inside)) frames.set(`${base}${name}${suffix}`, realpathSync(png));
						}
					}
				}
				return { path, base, file };
			} catch (error) {
				return { path, base, error: message(error) };
			}
		}),
	);
	return { files, frames };
}

/** A check.ts report; without `stats` when the check did not finish. */
export type CheckReply = Omit<CheckReport, 'stats'> & Partial<Pick<CheckReport, 'stats'>>;

export interface GalleryOptions {
	port?: number;
	/** Folder of effect modules. */
	fx?: string;
	/** Folder that holds anim.json files and their frames. */
	sprites?: string;
}

export async function serve(options: GalleryOptions = {}) {
	const fx = resolve(options.fx ?? join(HERE, 'fx'));
	const spriteRoot = options.sprites === undefined ? undefined : resolve(options.sprites);
	const app = await bundleApp();
	const builds = new Map<string, { stamp: string; built: Promise<Built> }>();
	const checks = new Map<string, { stamp: string; report: Promise<CheckReply> }>();
	let frames = new Map<string, string>();

	const version = () => stampOf(fx, VFX) + (spriteRoot ? stampOf(spriteRoot) : '');

	const build = (name: string, path: string, stamp: string) => {
		let found = builds.get(name);
		if (found?.stamp !== stamp) {
			found = { stamp, built: bundle(path) };
			builds.set(name, found);
		}
		return found.built;
	};

	const check = (name: string, path: string, stamp: string) => {
		let found = checks.get(name);
		if (found?.stamp !== stamp) {
			const run = async (): Promise<CheckReply> => {
				const child = Bun.spawn([process.execPath, join(VFX, 'check.ts'), path], { stdout: 'pipe', stderr: 'pipe', timeout: 60_000 });
				const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
				await child.exited;
				try {
					const report = (JSON.parse(out) as { effects: CheckReport[] }).effects[0];
					if (report) return report;
				} catch {
					// check.ts stopped before it could report
				}
				return { effect: name, ok: false, errors: [err.trim() || 'check.ts did not finish'], warnings: [] };
			};
			found = { stamp, report: run() };
			checks.set(name, found);
		}
		return found.report;
	};

	const reply = (body: string, type: string) => new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' } });
	const missing = () => new Response('not found', { status: 404 });

	return Bun.serve({
		hostname: '127.0.0.1',
		port: options.port ?? 0,
		idleTimeout: 90,
		async fetch(request) {
			const url = new URL(request.url);
			// A page on another site could point a hostname at 127.0.0.1.
			if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return new Response('no', { status: 403 });
			const { pathname } = url;
			if (pathname === '/') return reply(PAGE, 'text/html');
			if (pathname === '/app.js') return reply(app, 'text/javascript');
			if (pathname === '/version') return Response.json({ version: version() });
			if (pathname === '/data') {
				const now = version();
				const code = stampOf(fx, VFX);
				const effects = await Promise.all(
					[...effectFiles(fx)].map(async ([name, path]) => ({
						name,
						error: (await build(name, path, code)).error,
					})),
				);
				const found = spriteRoot ? await sprites(spriteRoot) : { files: [], frames: new Map<string, string>() };
				frames = found.frames;
				return Response.json({ version: now, code, folder: basename(fx), effects, sprites: found.files });
			}
			const route = /^\/(fx|check)\/([^/]+?)(\.js)?$/.exec(pathname);
			if (route) {
				const name = route[2] ?? '';
				const path = effectFiles(fx).get(name);
				if (!path) return missing();
				const code = stampOf(fx, VFX);
				if (route[1] === 'check') return Response.json(await check(name, path, code));
				const built = await build(name, path, code);
				return built.code === undefined ? missing() : reply(built.code, 'text/javascript');
			}
			if (pathname.startsWith('/sprite/')) {
				let key = '';
				try {
					key = decodeURIComponent(pathname);
				} catch {
					return missing();
				}
				const png = frames.get(key);
				if (png) return new Response(Bun.file(png), { headers: { 'cache-control': 'no-store' } });
			}
			return missing();
		},
	});
}

async function main(): Promise<void> {
	let values: { port?: string; fx?: string; sprites?: string };
	try {
		values = parseArgs({ options: { port: { type: 'string', default: '0' }, fx: { type: 'string' }, sprites: { type: 'string' } } }).values;
	} catch {
		usageError('gallery.ts', { gallery: '[--port 0] [--fx <folder>] [--sprites <folder with an anim.json>]' });
	}
	const port = Number(values.port);
	if (!(Number.isInteger(port) && port >= 0 && port < 65536)) fail('--port is a number from 0 to 65535');
	for (const [flag, folder] of [['--fx', values.fx], ['--sprites', values.sprites]] as const) {
		if (folder === undefined) continue;
		if (!existsSync(folder) || !statSync(folder).isDirectory()) fail(`${flag}: no such folder: ${folder}`);
	}
	if (values.sprites !== undefined && new Bun.Glob('**/*.anim.json').scanSync({ cwd: values.sprites }).next().done) {
		fail(`--sprites: no .anim.json under ${values.sprites}`);
	}
	try {
		const server = await serve({ port, fx: values.fx, sprites: values.sprites });
		console.log(JSON.stringify({ url: server.url.href }));
	} catch (error) {
		fail(message(error));
	}
}

if (import.meta.main) await main();
