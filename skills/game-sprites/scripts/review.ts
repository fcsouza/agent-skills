// A local page that shows every anim.json under a folder playing at real speed:
// ground line, pivot, boxes, sockets, mirror, onion skin, frame stepping, a
// moving ground that shows foot slide, and the motion.ts verdicts. It reloads
// when a file changes. No build step and nothing fetched from outside.
//
//   bun review.ts <folder> [--port 0]
//
// Prints {"url": …} and serves until stopped. Frames are read from the folder
// that holds each anim.json. Only listens on 127.0.0.1.

import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import {
	type AnimFile,
	type Box,
	type Clip,
	flipBox,
	flipSocket,
	frameAt,
	isMirror,
	resolveClip,
	tickStarts,
} from '../boilerplate/anim-types';
import { fail, usageError } from './image';
import { checkFile, readAnim, type Report } from './motion';
import { inside } from './paths';

type Entry = { path: string; file?: AnimFile; report?: Report; error?: string };

/** pack.ts leaves a copy of the anim.json beside the atlas, without the loose frames. */
const isPacked = (path: string, file: AnimFile) => {
	const first = Object.values(file.clips).find((clip) => !isMirror(clip)) as Clip | undefined;
	return existsSync(path.replace(/\.anim\.json$/, '.combat.json')) && !existsSync(join(dirname(path), `${first?.frames[0]}.png`));
};

/**
 * Every anim.json under `root` with its checks, or the reason it cannot be read.
 * Packed copies are left out, and files that cannot be read come last.
 */
export async function collect(root: string): Promise<Entry[]> {
	const paths = [...new Bun.Glob('**/*.anim.json').scanSync({ cwd: root })]
		.filter((p) => !p.includes('node_modules'))
		.sort();
	const entries = await Promise.all(
		paths.map(async (path): Promise<Entry | undefined> => {
			let file: AnimFile | undefined;
			try {
				file = await readAnim(inside(root, path));
				if (isPacked(join(root, path), file)) return undefined;
				return { path, file, report: await checkFile(file, join(root, dirname(path))) };
			} catch (error) {
				return { path, file, error: (error instanceof Error ? error.message : String(error)).replaceAll(`${resolve(root)}${sep}`, '') };
			}
		}),
	);
	return entries.filter((entry) => entry !== undefined).sort((a, b) => Number(Boolean(a.error)) - Number(Boolean(b.error)));
}

/** Changes when any anim.json or PNG under `root` is added, removed or rewritten. */
function stamp(root: string): string {
	const parts: string[] = [];
	for (const path of new Bun.Glob('**/*.{png,anim.json}').scanSync({ cwd: root })) {
		try {
			const info = statSync(join(root, path));
			parts.push(`${path}:${info.mtimeMs}:${info.size}`);
		} catch {
			// Removed between the scan and the stat.
		}
	}
	return String(Bun.hash(parts.sort().join('|')));
}

export function serve(folder: string, port = 0) {
	const root = resolve(folder);
	let cache: { version: string; body: string } | undefined;
	return Bun.serve({
		hostname: '127.0.0.1',
		port,
		async fetch(request) {
			const url = new URL(request.url);
			// A page on another site could point a hostname at 127.0.0.1.
			if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return new Response('no', { status: 403 });
			if (url.pathname === '/') return new Response(page(), { headers: { 'content-type': 'text/html; charset=utf-8' } });
			if (url.pathname === '/version') return Response.json({ version: stamp(root) });
			if (url.pathname === '/data') {
				const version = stamp(root);
				if (cache?.version !== version) {
					cache = { version, body: JSON.stringify({ version, root: root.split(sep).at(-1), entries: await collect(root) }) };
				}
				return new Response(cache.body, { headers: { 'content-type': 'application/json' } });
			}
			if (url.pathname.startsWith('/frames/')) {
				let path = '';
				try {
					// Decoded first, so an encoded `..` or `/` is judged like a plain one.
					path = inside(root, decodeURIComponent(url.pathname.slice('/frames/'.length)));
				} catch {
					return new Response('not found', { status: 404 });
				}
				const image = Bun.file(path);
				if (path.endsWith('.png') && (await image.exists())) {
					return new Response(image, { headers: { 'cache-control': 'no-store' } });
				}
			}
			return new Response('not found', { status: 404 });
		},
	});
}

/**
 * The browser side. Serialised into the page, so it only uses its arguments and
 * what the page defines. Names from files reach the page as text nodes and DOM
 * properties only, never as markup: keep it that way.
 */
function client() {
	type Data = { version: string; root: string; entries: Entry[] };
	const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
	const el = (tag: string, props: Record<string, unknown> = {}, ...children: (Node | string)[]) => {
		const node = Object.assign(document.createElement(tag), props);
		node.append(...children);
		return node;
	};
	const images = new Map<string, HTMLImageElement>();
	let data: Data;
	let entry: Entry | undefined;
	let clipName = '';
	let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
	let age = 0;
	let clock = 0;
	let speed = 1;
	let zoom = 0;
	let groundSpeed = 0;
	let travelled = 0;
	const show = { boxes: true, sockets: true, guides: true, onion: false, mirror: false };

	const dir = () => entry!.path.split('/').slice(0, -1).join('/');
	function image(frame: string, suffix = ''): HTMLImageElement {
		const path = [dir(), `${frame}${suffix}.png`].filter(Boolean).join('/');
		let img = images.get(path);
		if (!img) {
			img = new Image();
			img.src = `/frames/${path.split('/').map(encodeURIComponent).join('/')}?v=${data.version}`;
			images.set(path, img);
		}
		return img;
	}
	const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

	/** Size a canvas in CSS pixels and return a context that draws in them. */
	function surface(canvas: HTMLCanvasElement, width: number, height: number) {
		const ratio = devicePixelRatio || 1;
		if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);
			canvas.style.width = `${width}px`;
			canvas.style.height = `${height}px`;
		}
		const g = canvas.getContext('2d')!;
		g.setTransform(ratio, 0, 0, ratio, 0, 0);
		g.clearRect(0, 0, width, height);
		g.imageSmoothingEnabled = entry!.file!.style !== 'pixel';
		return g;
	}

	/** Draw one frame with its pivot at (x, y). */
	function sprite(g: CanvasRenderingContext2D, frame: string, x: number, y: number, k: number, flip: boolean, alpha = 1) {
		const file = entry!.file!;
		g.save();
		g.translate(x, y);
		g.scale(flip ? -k : k, k);
		g.globalAlpha = alpha;
		const draw = (img: HTMLImageElement) => {
			if (img.complete && img.naturalWidth) g.drawImage(img, -file.pivot.x, -file.pivot.y);
		};
		draw(image(frame));
		if (file.emission) {
			g.globalCompositeOperation = 'lighter';
			draw(image(frame, '.emission'));
		}
		g.restore();
	}

	function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string) {
		g.strokeStyle = color;
		g.lineWidth = 1;
		g.beginPath();
		g.moveTo(x0, y0);
		g.lineTo(x1, y1);
		g.stroke();
	}

	function current(name: string) {
		const file = entry!.file!;
		const { clip, flip } = resolveClip(file, name);
		const total = tickStarts(clip).at(-1)!;
		return { clip, flip, total };
	}

	/** A one-shot rests half a second on its last frame, then plays again. */
	const looped = (clip: Clip, total: number, ticks: number) => (clip.loop ? ticks : ticks % (total + 30));

	const lineupZoom = () => Math.max(1, Math.floor((innerWidth < 640 ? 96 : 144) / entry!.file!.frame.h));

	function drawLineup() {
		const file = entry!.file!;
		const k = lineupZoom();
		for (const canvas of $('lineup').querySelectorAll('canvas')) {
			const { clip, flip, total } = current(canvas.dataset.clip!);
			const width = Math.max(file.frame.w * k, 96);
			const g = surface(canvas, width, file.frame.h * k + 8);
			const y = file.pivot.y * k + 4;
			line(g, 0, Math.round(y) + 0.5, width, Math.round(y) + 0.5, css('--ground'));
			const at = (width - file.frame.w * k) / 2 + (flip ? file.frame.w - file.pivot.x : file.pivot.x) * k;
			const frame = clip.frames[frameAt(clip, looped(clip, total, clock))]!;
			sprite(g, frame, Math.round(at), y, k, flip);
		}
	}

	const stageZoom = () => {
		if (zoom) return zoom;
		const file = entry!.file!;
		const room = $('stagebox').clientWidth - 24;
		return Math.max(1, Math.min(Math.floor(room / file.frame.w), Math.floor(360 / file.frame.h)));
	};

	function view() {
		const file = entry!.file!;
		const { clip, flip: mirrored, total } = current(clipName);
		const flip = mirrored !== show.mirror;
		const ticks = looped(clip, total, age);
		return { file, clip, flip, total, ticks, index: frameAt(clip, ticks) };
	}

	function drawStage() {
		const { file, clip, flip, index } = view();
		const k = stageZoom();
		const width = $('stagebox').clientWidth;
		const height = file.frame.h * k + 24;
		const g = surface($<HTMLCanvasElement>('stage'), width, height);
		const x = Math.round((width - file.frame.w * k) / 2 + (flip ? file.frame.w - file.pivot.x : file.pivot.x) * k);
		const y = Math.round(file.pivot.y * k + 12);
		if (show.guides) {
			const left = Math.round((width - file.frame.w * k) / 2);
			g.strokeStyle = css('--line');
			g.strokeRect(left + 0.5, 12.5, file.frame.w * k - 1, file.frame.h * k - 1);
			line(g, 0, y + 0.5, width, y + 0.5, css('--ground'));
		}
		const count = clip.frames.length;
		if (show.onion && count > 1) {
			sprite(g, clip.frames[(index + count - 1) % count]!, x, y, k, flip, 0.35);
			sprite(g, clip.frames[(index + 1) % count]!, x, y, k, flip, 0.18);
		}
		sprite(g, clip.frames[index]!, x, y, k, flip);
		if (show.boxes) {
			for (const raw of (clip.boxes ?? []).filter((b: Box) => b.frame === index)) {
				const box = flip ? flipBox(raw) : raw;
				const color = css(`--${box.kind}`);
				g.fillStyle = `${color}14`;
				g.fillRect(x + box.x * k, y + box.y * k, box.w * k, box.h * k);
				g.strokeStyle = color;
				g.strokeRect(x + box.x * k + 0.5, y + box.y * k + 0.5, box.w * k - 1, box.h * k - 1);
			}
		}
		if (show.sockets) {
			g.font = '11px system-ui, sans-serif';
			for (const [name, points] of Object.entries(clip.sockets ?? {})) {
				const raw = points![index];
				if (!raw) continue;
				const at = flip ? flipSocket(raw) : raw;
				const [px, py] = [x + at.x * k, y + at.y * k];
				g.strokeStyle = g.fillStyle = css('--socket');
				g.beginPath();
				g.arc(px, py, 3.5, 0, Math.PI * 2);
				g.stroke();
				if (at.angle !== undefined) line(g, px, py, px + Math.cos(at.angle) * 16, py + Math.sin(at.angle) * 16, css('--socket'));
				g.fillText(name, px + 6, py - 6);
			}
		}
		if (show.guides) {
			line(g, x - 6, y + 0.5, x + 6, y + 0.5, css('--pivot'));
			line(g, x + 0.5, y - 6, x + 0.5, y + 6, css('--pivot'));
		}

		const one = surface($<HTMLCanvasElement>('actual'), file.frame.w, file.frame.h);
		sprite(one, clip.frames[index]!, flip ? file.frame.w - file.pivot.x : file.pivot.x, file.pivot.y, 1, flip);

		$('playhead').style.left = `${Math.min(1, view().ticks / tickStarts(clip).at(-1)!) * 100}%`;
		$('readout').textContent = `frame ${index + 1} of ${count}, ${clip.ticks[index]} ticks (${Math.round((clip.ticks[index]! * 1000) / 60)} ms), ${k}x`;
		for (const [i, node] of [...$('cells').children].entries()) node.setAttribute('aria-current', String(i === index));
	}

	function drawTreadmill() {
		const stride = entry!.report?.clips[resolveName()]?.stride;
		if (!stride?.speedPxPerSecond) return;
		const { file, clip, flip, ticks } = view();
		const k = Math.max(1, Math.min(stageZoom(), Math.floor(200 / file.frame.h)));
		const width = $('treadbox').clientWidth;
		const g = surface($<HTMLCanvasElement>('tread'), width, file.frame.h * k + 20);
		const y = Math.round(file.pivot.y * k + 4);
		const west = /(^|_)(w|nw|sw)$/.test(clipName) !== show.mirror;
		const gap = 16 * k;
		const shift = (((west ? travelled : -travelled) * k) % gap) + gap;
		line(g, 0, y + 0.5, width, y + 0.5, css('--ground'));
		for (let x = (shift % gap) - gap; x < width; x += gap) line(g, x, y + 1, x - 6, y + 12, css('--muted'));
		sprite(g, clip.frames[frameAt(clip, ticks)]!, Math.round(width / 2), y, k, flip);
	}

	const resolveName = () => {
		const found = entry!.file!.clips[clipName]!;
		return isMirror(found) ? found.mirrorOf : clipName;
	};

	function selectClip(name: string) {
		clipName = name;
		age = 0;
		travelled = 0;
		for (const button of $('lineup').children) {
			button.setAttribute('aria-pressed', String((button as HTMLElement).dataset.clip === name));
		}
		const { clip, total } = current(name);
		const report = entry!.report?.clips[resolveName()];
		$('title').textContent = name;
		$('facts').textContent = `${clip.frames.length} frames, ${total} ticks (${(total / 60).toFixed(2)} s), ${clip.loop ? 'loops' : 'plays once'}${isMirror(entry!.file!.clips[name]!) ? `, mirror of ${resolveName()}` : ''}`;

		const starts = tickStarts(clip);
		$('cells').replaceChildren(
			...clip.frames.map((frame, i) => {
				const thumb = el('img', { src: image(frame).src, alt: '' });
				const marks = el('span', { className: 'marks' });
				for (const e of clip.events ?? []) if (e.frame === i) marks.append(el('b', {}, e.name));
				const kinds = [...new Set((clip.boxes ?? []).filter((b) => b.frame === i).map((b) => b.kind))];
				const bars = el('span', { className: 'bars' }, ...kinds.map((kind) => el('i', { className: kind, title: `${kind} box` })));
				const cell = el('button', { type: 'button', title: `frame ${i + 1}, ${clip.ticks[i]} ticks` }, thumb, marks, el('small', {}, String(clip.ticks[i])), bars);
				cell.style.flexGrow = String(clip.ticks[i]);
				cell.onclick = () => seek(starts[i]!);
				return cell;
			}),
		);

		const checks = Object.entries(report?.checks ?? {});
		const rank = { bad: 0, look: 1, ok: 2 };
		checks.sort((a, b) => rank[a[1].verdict] - rank[b[1].verdict]);
		const names: Record<string, string> = { seam: 'loop seam', period: 'loop period', holds: 'held frames', duplicates: 'near duplicates', slide: 'foot slide', ground: 'ground line', size: 'size' };
		$('checks').replaceChildren(
			...checks.map(([key, check]) => {
				const frames = check.frames.map((f) => {
					const button = el('button', { type: 'button', className: 'jump' }, String(f + 1));
					button.onclick = () => seek(starts[f]!);
					return button;
				});
				return el(
					'li',
					{ className: check.verdict },
					el('span', { className: 'verdict' }, check.verdict),
					el('strong', {}, names[key] ?? key),
					el('span', { className: 'value' }, check.value === null ? '' : String(check.value)),
					el('p', {}, check.note, ...(frames.length ? [' Frames ', ...frames] : [])),
				);
			}),
		);
		if (entry!.error) $('checks').replaceChildren(el('li', { className: 'bad' }, el('p', {}, entry!.error)));

		const stride = report?.stride?.speedPxPerSecond;
		$('treadmill').hidden = !stride;
		if (stride) {
			const input = $<HTMLInputElement>('ground');
			input.max = String(Math.ceil(stride * 2.5));
			input.value = String(stride);
			setGround(stride, stride);
		}
	}

	function setGround(value: number, matched: number) {
		groundSpeed = value;
		$('groundvalue').textContent = `${Math.round(value)} px/s. The drawing matches ${matched} px/s, so play at ${(value / matched).toFixed(2)}x for this speed.`;
	}

	function seek(tick: number) {
		setPlaying(false);
		age = tick;
	}

	function step(by: number) {
		const { clip, index } = view();
		const count = clip.frames.length;
		seek(tickStarts(clip)[(index + by + count) % count]!);
	}

	function setPlaying(value: boolean) {
		playing = value;
		$('play').textContent = value ? 'Pause' : 'Play';
	}

	function selectFile(path: string) {
		entry = data.entries.find((e) => e.path === path) ?? data.entries[0];
		if (!entry) return;
		$<HTMLSelectElement>('files').value = entry.path;
		const file = entry.file;
		$('problem').textContent = entry.error ? `${entry.path}: ${entry.error}` : '';
		$('problem').hidden = !entry.error;
		$('work').hidden = !file;
		if (!file) return;
		const names = Object.keys(file.clips);
		// The ground line runs on past the last clip.
		const floor = el('div', { className: 'floor' });
		floor.style.marginTop = `${file.pivot.y * lineupZoom() + 4}px`;
		$('lineup').replaceChildren(
			...names.map((name) => {
				const clips = entry!.report?.clips ?? {};
				const found = file.clips[name]!;
				const verdicts = Object.values(clips[isMirror(found) ? found.mirrorOf : name]?.checks ?? {}).map((c) => c.verdict);
				const worst = verdicts.includes('bad') ? 'bad' : verdicts.includes('look') ? 'look' : 'ok';
				const canvas = el('canvas');
				canvas.dataset.clip = name;
				const button = el('button', { type: 'button', title: `${name}: ${worst}` }, canvas, el('span', { className: worst }, name));
				button.dataset.clip = name;
				button.onclick = () => selectClip(name);
				return button;
			}),
			floor,
		);
		selectClip(names.includes(clipName) ? clipName : names[0]!);
	}

	async function refresh() {
		data = await (await fetch('/data')).json();
		$('loading').hidden = true;
		images.clear();
		$('folder').textContent = data.root;
		$<HTMLSelectElement>('files').replaceChildren(
			...data.entries.map((e) => el('option', { value: e.path }, e.file?.name ? `${e.file.name} (${e.path})` : e.path)),
		);
		$<HTMLSelectElement>('files').hidden = data.entries.length === 0;
		if (data.entries.length === 0) {
			$('problem').textContent = 'No *.anim.json in this folder yet. Add one and it shows here.';
			$('problem').hidden = false;
			$('work').hidden = true;
			entry = undefined;
			return;
		}
		const keep = age;
		selectFile(entry?.path ?? data.entries[0]!.path);
		age = keep;
	}

	function pick(id: string, apply: (value: string) => void) {
		for (const button of $(id).querySelectorAll('button')) {
			button.onclick = () => {
				for (const other of $(id).querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button));
				apply(button.value);
			};
		}
	}

	pick('background', (value) => (document.body.dataset.bg = value));
	pick('zoom', (value) => (zoom = Number(value)));
	pick('rate', (value) => (speed = Number(value)));
	for (const key of Object.keys(show) as (keyof typeof show)[]) {
		const box = $<HTMLInputElement>(`show-${key}`);
		box.checked = show[key];
		box.onchange = () => (show[key] = box.checked);
	}
	$('play').onclick = () => setPlaying(!playing);
	$('back').onclick = () => step(-1);
	$('next').onclick = () => step(1);
	$<HTMLSelectElement>('files').onchange = (e) => selectFile((e.target as HTMLSelectElement).value);
	$<HTMLInputElement>('ground').oninput = (e) =>
		setGround(Number((e.target as HTMLInputElement).value), entry!.report!.clips[resolveName()]!.stride!.speedPxPerSecond!);

	document.addEventListener('keydown', (e) => {
		if (!entry?.file || e.metaKey || e.ctrlKey || e.altKey) return;
		const target = e.target as HTMLElement;
		if (/SELECT|INPUT/.test(target.tagName) && (target as HTMLInputElement).type !== 'checkbox') return;
		const names = Object.keys(entry.file.clips);
		const toggles: Record<string, keyof typeof show> = { b: 'boxes', s: 'sockets', g: 'guides', o: 'onion', m: 'mirror' };
		if (e.key === ' ') setPlaying(!playing);
		else if (e.key === 'ArrowLeft') step(-1);
		else if (e.key === 'ArrowRight') step(1);
		else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			const at = names.indexOf(clipName) + (e.key === 'ArrowUp' ? -1 : 1);
			selectClip(names[(at + names.length) % names.length]!);
		} else if (toggles[e.key]) {
			$<HTMLInputElement>(`show-${toggles[e.key]}`).click();
		} else return;
		e.preventDefault();
	});

	let last = performance.now();
	function frame(now: number) {
		const ticks = (Math.min(100, now - last) * 60) / 1000;
		last = now;
		clock += ticks;
		if (playing) {
			age += ticks * speed;
			travelled += (groundSpeed * ticks * speed) / 60;
		}
		if (entry?.file) {
			try {
				drawLineup();
				drawStage();
				drawTreadmill();
			} catch (error) {
				$('problem').textContent = String(error);
				$('problem').hidden = false;
			}
		}
		requestAnimationFrame(frame);
	}

	setPlaying(playing);
	refresh().then(() => {
		requestAnimationFrame(frame);
		setInterval(async () => {
			const next = await fetch('/version').then((r) => r.json()).catch(() => null);
			if (next && next.version !== data.version) await refresh();
		}, 1000);
	});
}

const STYLE = `
:root { color-scheme: dark; --bg:#151619; --raise:#1d1f24; --line:#2b2e36; --text:#e9eaee; --muted:#8d93a1; --accent:#8b93ff;
  --stage:#151619; --ground:#d9605a; --pivot:#f2c94c; --socket:#4fc3e8; --hit:#ff6257; --hurt:#43c67a; --block:#5b8cff; --ok:#43c67a; --look:#e6a93c; --bad:#ff6257; }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:13px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; font-variant-numeric: tabular-nums; }
body[data-bg=light] { --stage:#eceef1; --line-stage:#c9ccd3; }
body[data-bg=checker] #stagebox, body[data-bg=checker] #lineup, body[data-bg=checker] #treadbox, body[data-bg=checker] .actual, body[data-bg=checker] #cells button {
  background: repeating-conic-gradient(#3a3d45 0 25%, #2a2c33 0 50%) 0 0 / 16px 16px; }
body[data-bg=light] #stagebox, body[data-bg=light] #lineup, body[data-bg=light] #treadbox, body[data-bg=light] .actual, body[data-bg=light] #cells button { background:var(--stage); color:#1b1c20; }
button, select { font:inherit; color:inherit; }
button { background:none; border:0; cursor:pointer; padding:0; }
:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
[hidden] { display:none !important; }
header { display:flex; flex-wrap:wrap; align-items:center; gap:8px 16px; padding:12px 20px; border-bottom:1px solid var(--line); }
header h1 { font-size:13px; font-weight:600; margin:0; }
header .spacer { flex:1; }
select { background:var(--raise); border:1px solid var(--line); border-radius:6px; padding:4px 8px; max-width:100%; }
.segmented { display:inline-flex; background:var(--raise); border:1px solid var(--line); border-radius:7px; padding:2px; }
.segmented button, .key { padding:3px 10px; border-radius:5px; color:var(--muted); }
.segmented button[aria-pressed=true] { background:var(--line); color:var(--text); }
#problem, #loading { margin:0; padding:12px 20px; overflow-wrap:anywhere; }
#problem { color:var(--bad); }
#loading { color:var(--muted); }
#lineup { display:flex; overflow-x:auto; padding:16px 8px 0; border-bottom:1px solid var(--line); }
#lineup button { flex:none; display:flex; flex-direction:column; align-items:center; padding-bottom:8px; border-bottom:2px solid transparent; }
#lineup button[aria-pressed=true] { border-bottom-color:var(--accent); }
.floor { flex:1; height:1px; background:var(--ground); }
#lineup span { color:var(--muted); padding:4px 10px 0; }
#lineup button[aria-pressed=true] span { color:var(--text); }
body[data-bg=light] #lineup span { color:#4b4f5a; }
body[data-bg=light] #lineup button[aria-pressed=true] span { color:#111216; font-weight:600; }
body[data-bg=checker] #lineup span { background:var(--bg); border-radius:4px; margin-top:4px; padding:0 8px; }
#lineup span.look::after, #lineup span.bad::after { content:''; display:inline-block; width:6px; height:6px; border-radius:50%; margin-left:6px; vertical-align:middle; background:var(--look); }
#lineup span.bad::after { background:var(--bad); }
main { display:grid; grid-template-columns:minmax(0,1fr) 320px; }
.view { min-width:0; padding:16px 20px 32px; }
aside { border-left:1px solid var(--line); padding:16px 20px 32px; }
h2 { font-size:18px; font-weight:600; margin:0; letter-spacing:-0.01em; }
h3 { font-size:13px; font-weight:600; margin:24px 0 8px; }
aside h3 { margin-top:0; }
#facts { margin:2px 0 12px; color:var(--muted); }
#stagebox { position:relative; border:1px solid var(--line); border-radius:8px; overflow:hidden; }
canvas { display:block; }
.actual { position:absolute; top:8px; left:8px; border:1px solid var(--line); border-radius:4px; pointer-events:none; }
.controls { display:flex; flex-wrap:wrap; gap:8px 12px; align-items:center; margin-top:10px; }
.key { border:1px solid var(--line); background:var(--raise); color:var(--text); min-width:34px; }
#play { min-width:64px; }
.toggles { display:flex; flex-wrap:wrap; gap:4px 14px; margin-top:10px; color:var(--muted); }
.toggles label { display:inline-flex; align-items:center; gap:5px; cursor:pointer; }
.toggles input { accent-color:var(--accent); margin:0; }
#readout { color:var(--muted); }
#timeline { position:relative; margin-top:16px; overflow:hidden; }
#cells { display:flex; gap:2px; }
#cells button { flex:1 1 0; min-width:0; position:relative; display:flex; flex-direction:column; align-items:center; background:var(--raise); border-radius:4px; padding:14px 0 6px; }
#cells button[aria-current=true] { box-shadow:inset 0 0 0 1px var(--accent); }
#cells img { width:100%; height:64px; object-fit:contain; image-rendering:pixelated; }
#cells small { color:var(--muted); }
.marks { position:absolute; top:1px; left:4px; font-size:10px; color:var(--pivot); white-space:nowrap; }
.marks b { font-weight:600; margin-right:4px; }
.bars { display:flex; flex-direction:column; gap:1px; width:100%; min-height:10px; padding:2px 3px 0; }
.bars i { height:3px; border-radius:2px; }
.bars .hit { background:var(--hit); } .bars .hurt { background:var(--hurt); } .bars .block { background:var(--block); }
#playhead { position:absolute; top:0; bottom:0; width:1px; background:var(--accent); pointer-events:none; }
#treadbox { border:1px solid var(--line); border-radius:8px; overflow:hidden; padding-top:8px; }
#treadmill input { width:100%; accent-color:var(--accent); }
#treadmill p { margin:4px 0 0; color:var(--muted); }
ul { list-style:none; margin:0; padding:0; }
li { display:grid; grid-template-columns:42px minmax(0,1fr) auto; column-gap:8px; padding:10px 0; border-top:1px solid var(--line); }
li strong { font-weight:500; }
li p { grid-column:2 / -1; margin:2px 0 0; color:var(--muted); overflow-wrap:anywhere; }
.verdict { font-weight:600; color:var(--ok); }
li.look .verdict { color:var(--look); } li.bad .verdict { color:var(--bad); }
.jump { border:1px solid var(--line); border-radius:4px; min-width:22px; margin:2px 3px 0 0; color:var(--text); }
.keys { margin-top:16px; color:var(--muted); }
@media (max-width: 760px) {
  header { padding:10px 12px; } header .spacer { display:none; }
  main { grid-template-columns:minmax(0,1fr); }
  .view, aside { padding:12px; } aside { border-left:0; border-top:1px solid var(--line); }
  .keys { display:none; }
  #cells img { height:48px; }
}
`;

const BODY = `
<header>
  <h1 id="folder">review</h1>
  <select id="files" aria-label="Animation file"></select>
  <span class="spacer"></span>
  <span class="segmented" id="background" role="group" aria-label="Background">
    <button type="button" value="dark" aria-pressed="true">Dark</button><button type="button" value="light" aria-pressed="false">Light</button><button type="button" value="checker" aria-pressed="false">Checker</button>
  </span>
</header>
<p id="loading" role="status">Reading and checking the frames…</p>
<p id="problem" role="alert" hidden></p>
<div id="work" hidden>
  <nav id="lineup" aria-label="Clips"></nav>
  <main>
    <section class="view">
      <h2 id="title"></h2>
      <p id="facts"></p>
      <div id="stagebox"><canvas id="stage"></canvas><canvas id="actual" class="actual" title="Real size"></canvas></div>
      <div class="controls">
        <button type="button" class="key" id="back" aria-label="Previous frame">&#8249;</button>
        <button type="button" class="key" id="play">Pause</button>
        <button type="button" class="key" id="next" aria-label="Next frame">&#8250;</button>
        <span class="segmented" id="rate" role="group" aria-label="Playback speed">
          <button type="button" value="0.25" aria-pressed="false">0.25x</button><button type="button" value="0.5" aria-pressed="false">0.5x</button><button type="button" value="1" aria-pressed="true">Real speed</button>
        </span>
        <span class="segmented" id="zoom" role="group" aria-label="Zoom">
          <button type="button" value="0" aria-pressed="true">Fit</button><button type="button" value="1" aria-pressed="false">1x</button><button type="button" value="2" aria-pressed="false">2x</button><button type="button" value="4" aria-pressed="false">4x</button>
        </span>
        <span id="readout" aria-live="off"></span>
      </div>
      <div class="toggles">
        <label><input type="checkbox" id="show-boxes">Boxes</label>
        <label><input type="checkbox" id="show-sockets">Sockets</label>
        <label><input type="checkbox" id="show-guides">Ground and pivot</label>
        <label><input type="checkbox" id="show-onion">Onion skin</label>
        <label><input type="checkbox" id="show-mirror">Mirror</label>
      </div>
      <div id="timeline"><div id="cells"></div><span id="playhead"></span></div>
      <div id="treadmill" hidden>
        <h3>Moving ground</h3>
        <div id="treadbox"><canvas id="tread"></canvas></div>
        <input type="range" id="ground" min="0" step="0.1" aria-label="Ground speed in pixels per second">
        <p id="groundvalue"></p>
      </div>
    </section>
    <aside>
      <h3>Checks</h3>
      <ul id="checks"></ul>
      <p class="keys">Space plays or pauses. Left and right step one frame, up and down change clip. B boxes, S sockets, G guides, O onion, M mirror.</p>
    </aside>
  </main>
</div>
`;

// The page reuses the contract's own functions, so it cannot drift from them.
function page(): string {
	const script = [
		`const isMirror = ${isMirror.toString()}`,
		`const flipBox = ${flipBox.toString()}`,
		`const flipSocket = ${flipSocket.toString()}`,
		tickStarts.toString(),
		frameAt.toString(),
		resolveClip.toString(),
		`(${client.toString()})()`,
	].join(';\n');
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sprite review</title><link rel="icon" href="data:,"><style>${STYLE}</style></head><body data-bg="dark">${BODY}<script type="module">${script}</script></body></html>`;
}

if (import.meta.main) {
	const { values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string', default: '0' } } });
	const [folder] = positionals;
	const port = Number(values.port);
	if (!folder) usageError('review.ts', { review: '<folder> [--port 0]' });
	if (!(Number.isInteger(port) && port >= 0 && port < 65536)) fail('--port is a number from 0 to 65535');
	try {
		if (!statSync(folder).isDirectory()) fail(`${folder} is not a folder`);
	} catch {
		fail(`no such folder: ${folder}`);
	}
	try {
		console.log(JSON.stringify({ url: serve(folder, port).url.href }));
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
