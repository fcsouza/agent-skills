/**
 * Asks an image model for the pictures of one character: master, edits, key
 * drawings, in-betweens and sheets of icons, props or effects.
 *
 * Ported from agent-sprite-forge skills/generate2dsprite/references/prompt-rules.md and
 * painted-motion.md (MIT, Copyright (c) 2026 0x0funky), see NOTICE.md.
 *
 * Contract
 * - Input: a small JSON plan (`Plan` below). The script writes the prompt; the
 *   plan says who the character is and, per drawing, feet, weight and hands, or
 *   a `pose` picture (a clip frame) that shows where every limb is.
 * - The accepted master is reference image 1 of every later picture.
 * - `<out>/paint-log.json` records prompt, model, ids, cost and files of every
 *   call. A picture that is on disk is not painted again, and an accepted one
 *   is never painted again. Paths in the log are relative to `<out>`.
 * - `--budget-usd` is the most the whole log may cost. A live Gemini call that
 *   could pass it is not made. No Gemini call runs without it.
 * - Providers: `gemini` calls the Interactions API (Nano Banana 3, transparent
 *   PNG). `codex` and `agy` only write the prompt and print the command; bring
 *   the result back with `import`. They were not run by this skill.
 *
 * Money is USD, estimated from token counts and the prices read 2026-12-28.
 * Nano Banana 3 pictures were tried live on one character on one day.
 *
 *   bun paint.ts master  --plan p.json --out art/hero --budget-usd 1 [--takes 3]
 *   bun paint.ts accept  --out art/hero --id master-2
 *   bun paint.ts keys    --plan p.json --out art/hero --move attack --budget-usd 1 [--only 01-windup] [--strip 3]
 *   bun paint.ts poses   --plan p.json --move run --frames art/hd/frames/run --pick 30,33,36,39 [--replace]
 *   bun paint.ts between --plan p.json --out art/hero --move attack --after 01 --before 02 --say "..." --budget-usd 1
 *   bun paint.ts edit    --plan p.json --out art/hero --id attack-01 --change "..." --budget-usd 1
 *   bun paint.ts icons   --plan p.json --out art/hero --sheet potions --budget-usd 1
 *   bun paint.ts import  --out art/hero --id master-1 --file painted.png --provider codex
 *   bun paint.ts status  --out art/hero
 *   Add --dry-run to any painting command, or --provider codex|agy.
 */

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { alphaStats, fail, load, writeRgba } from './image';
import { inside } from './motion';

export const MODEL = 'gemini-nano-banana-3';
export const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
/** USD per million tokens, standard tier, read 2026-12-28. */
const PRICE = { input: 1.5, text: 7.5, image: 30 };
/** Output tokens of one image by size, from the pricing page. */
const IMAGE_TOKENS = { '1K': 1120, '2K': 1680, '4K': 3780 } as const;
/**
 * Thinking tokens to budget for. `medium`: the most seen in live pose-guided
 * calls was 4,531. `minimal` and `high`: from nano-banana-3's runs.
 */
const THOUGHT_TOKENS = { minimal: 500, medium: 4500, high: 10000 } as const;
const INPUT_IMAGE_TOKENS = 1100;

export type Provider = 'gemini' | 'codex' | 'agy';
export type Step = 'master' | 'edit' | 'keys' | 'between' | 'icons' | 'clip' | 'import';
export type ImageSize = keyof typeof IMAGE_TOKENS;
export type Thinking = keyof typeof THOUGHT_TOKENS;
export type Facing = 'e' | 'w' | 's' | 'n';

export interface Drawing {
	id: string;
	/** Which feet stand and where. Needed, like weight and hands, when there is no `pose`. */
	feet?: string;
	/** Where the hips and the weight are. */
	weight?: string;
	/** What each hand holds and where it points. */
	hands?: string;
	/** A picture that shows the pose only, such as a clip frame. Path relative to the plan. */
	pose?: string;
	/** Head, hair, cloth: anything else this drawing needs. */
	also?: string;
	/** The drawing where the blow lands. No in-between is painted into it. */
	blow?: boolean;
}

export interface Plan {
	name: string;
	style: 'pixel' | 'hd';
	/** Long description: face, hair, body, costume colours, held items. */
	identity: string;
	/** Head count and leg length, for example "3 heads tall, short legs". */
	proportions: string;
	facing?: Facing;
	/** Replaces the style line. */
	finish?: string;
	/** Height of the figure in percent of the canvas. 72 by default; use less for long weapons. */
	figurePct?: number;
	/** Extra reference pictures for the master, each with its role. Paths relative to the plan. */
	references?: Array<{ file: string; role: string }>;
	moves?: Record<string, { drawings: Drawing[] }>;
	sheets?: Record<string, { kind: 'icons' | 'props' | 'effects'; grid: string; items: string[] }>;
}

export interface Ref {
	file: string;
	role: string;
}

export interface Picture {
	id: string;
	prompt: string;
	refs: Ref[];
	aspect: string;
	size: ImageSize;
}

export interface LogEntry {
	id: string;
	step: Step;
	provider: Provider;
	model: string;
	prompt: string;
	references: Array<{ file: string; role: string; sha256: string }>;
	requestSha256: string;
	interactionId: string | null;
	files: string[];
	costUsd: number;
	estimatedUsd: number;
	usage?: Record<string, number>;
	status: 'done' | 'failed';
	error?: string;
	warnings?: string[];
	accepted?: boolean;
	/** Id of a generated file the API still holds, so a failed download is not paid twice. */
	remoteFile?: string;
	at: string;
}

export interface PaintLog {
	version: 1;
	pictures: LogEntry[];
}

/** Quotes one value for a POSIX shell. The printed commands get pasted and run. */
export const shq = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;

/** Move, sheet and drawing names become file names. */
const NAME = /^[a-z0-9][a-z0-9_-]*$/i;

const logPath = (out: string) => join(out, 'paint-log.json');

/** Every file the log names must lie in `out`: a log can come from someone else. */
export function readLog(out: string): PaintLog {
	const file = logPath(out);
	if (!existsSync(file)) return { version: 1, pictures: [] };
	const log = JSON.parse(readFileSync(file, 'utf8')) as PaintLog;
	if (log.version !== 1 || !Array.isArray(log.pictures)) throw new Error(`${file} is not a paint log of version 1`);
	for (const entry of log.pictures) for (const name of entry.files ?? []) inside(out, name);
	return log;
}

export function writeLog(out: string, log: PaintLog) {
	mkdirSync(out, { recursive: true });
	const tmp = `${logPath(out)}.tmp`;
	writeFileSync(tmp, `${JSON.stringify(log, null, '\t')}\n`);
	renameSync(tmp, logPath(out));
}

export const spentUsd = (log: PaintLog) => Number(log.pictures.reduce((sum, e) => sum + e.costUsd, 0).toFixed(4));

/** The newest finished entry of a picture whose file is still on disk. */
export function current(log: PaintLog, out: string, id: string): LogEntry | undefined {
	return log.pictures.findLast((e) => e.id === id && e.status === 'done' && e.files.every((f) => existsSync(join(out, f))));
}

export const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

export const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

export function imagePart(file: string) {
	const mime = MIME[extname(file).toLowerCase()];
	if (!mime) throw new Error(`${file}: use a PNG, JPEG or WebP`);
	if (!existsSync(file)) throw new Error(`no such file: ${file}`);
	return { type: 'image', mime_type: mime, data: readFileSync(file).toString('base64') };
}

/** A request body with the image bytes replaced by their length, for printing. */
export const elide = (body: unknown) =>
	JSON.parse(JSON.stringify(body, (key, value) => (key === 'data' ? `<${String(value).length} base64 chars>` : value))) as unknown;

// ---- the prompt -----------------------------------------------------------

const FORBIDDEN: Array<[RegExp, string]> = [
	[
		/\b(left|right)[ -](hand|arm|leg|foot|feet|knee|elbow|shoulder|fist|boot|glove|hip|thigh)/i,
		'the painter cannot tell a character\'s left from right: write NEAR (viewer\'s side) or FAR limb',
	],
	[/\d\s*(°|deg(ree)?s?\b)/i, 'give no angles: say where the thing points and what it is level with'],
	[/checkerboard|(white|black|magenta|solid|plain) background/i, 'do not name a background: the script sets it'],
	[/#[0-9a-f]{6}\b/i, 'no HEX lists: name colours in words'],
	[/(pixel|logical)[ -]?(grid|block)|\d+\s*x\s*\d+\s*(pixel|block|grid)/i, 'no pixel grid: the model ignores it, pixelgrid.ts finds the grid later'],
];

/** Refuses the words that the study found to spoil pictures. */
export function lint(text: string, where: string): string {
	for (const [pattern, why] of FORBIDDEN) {
		const hit = pattern.exec(text);
		if (hit) throw new Error(`${where}: '${hit[0]}': ${why}`);
	}
	return text.trim();
}

const STYLE = {
	hd: 'premium HD 2D game art: a clean, high-resolution hand-painted sprite with crisp sharp edges, a clean dark outline, rich but controlled colours, cel shading with soft highlights and clear light and shadow shapes, no blur, no photo-realism, no 3D render look',
	pixel: 'premium 16-bit pixel art (SNES era), crisp visible chunky pixels, limited palette, strong dark outline, 3-tone cel shading, no smooth gradients, no blur',
};

const FACING: Record<Facing, string> = {
	e: 'clearly FACING RIGHT (side view): face, gaze, chest and toes turn toward the RIGHT edge of the image; forward is RIGHT and the back is toward the LEFT edge',
	w: 'clearly FACING LEFT (side view): face, gaze, chest and toes turn toward the LEFT edge of the image; forward is LEFT and the back is toward the RIGHT edge',
	s: 'clearly FACING THE VIEWER (front view): face, chest and toes turn toward the viewer; forward is toward the bottom of the image and the back is not visible',
	n: 'clearly FACING AWAY (back view): the back of the head, the back and the heels are toward the viewer; forward is away from the viewer and the face is not visible',
};

const background = (transparent: boolean) =>
	transparent
		? 'Isolated on a transparent background, with no cast shadow, no ground and no glow.'
		: 'Background: solid flat pure magenta #FF00FF everywhere outside the subject, no shadow, no ground, no glow on the background.';
const OPAQUE_BODY = 'Every part is drawn with solid, fully opaque pixels: no soft aura, no motion trails, no dust, no effects.';
const NO_TEXT = 'No text, no letters, no numbers, no logo, no watermark, no border, no frame, no grid lines.';

const facing = (plan: Plan) => FACING[plan.facing ?? 'e'];
const style = (plan: Plan) => lint(plan.finish ?? STYLE[plan.style], 'finish');
const sizeFor = (plan: Plan): ImageSize => (plan.style === 'hd' ? '2K' : '1K');

export function readPlan(file: string): Plan {
	if (!existsSync(file)) throw new Error(`no such plan: ${file}`);
	const plan = JSON.parse(readFileSync(file, 'utf8')) as Plan;
	return checkPlan(plan, dirname(resolve(file)));
}

/** Throws on the first thing wrong. Reference paths become paths from `root`. */
export function checkPlan(plan: Plan, root = '.'): Plan {
	if (!/^[a-z0-9][a-z0-9_-]*$/i.test(plan.name ?? '')) throw new Error("plan.name: letters, digits, '-' and '_' only");
	if (plan.style !== 'pixel' && plan.style !== 'hd') throw new Error("plan.style is 'pixel' or 'hd'");
	if (!plan.identity?.trim()) throw new Error('plan.identity is missing: face, hair, body, costume and held items');
	if (!plan.proportions?.trim()) {
		throw new Error('plan.proportions is missing: say the head count and leg length, or the painter lengthens the legs');
	}
	lint(plan.identity, 'plan.identity');
	lint(plan.proportions, 'plan.proportions');
	if (plan.facing && !(plan.facing in FACING)) throw new Error('plan.facing is e, w, s or n');
	for (const name of [...Object.keys(plan.moves ?? {}), ...Object.keys(plan.sheets ?? {})]) {
		if (!NAME.test(name)) throw new Error(`plan: '${name}' is not a safe move or sheet name: letters, digits, '-' and '_' only`);
	}
	for (const [move, { drawings }] of Object.entries(plan.moves ?? {})) {
		const ids = new Set<string>();
		for (const d of drawings ?? []) {
			const where = `moves.${move}.${d.id}`;
			if (!/^[a-z0-9][a-z0-9_-]*$/i.test(d.id ?? '') || ids.has(d.id)) throw new Error(`${where}: each drawing needs its own id`);
			ids.add(d.id);
			for (const key of ['feet', 'weight', 'hands'] as const) {
				if (!d.pose && !d[key]?.trim()) throw new Error(`${where}.${key} is missing: one sentence for feet, weight and hands each, or give a pose picture`);
			}
			lint([d.feet, d.weight, d.hands, d.also].filter(Boolean).join(' '), where);
		}
		if (ids.size === 0) throw new Error(`moves.${move} has no drawings`);
	}
	const moves = Object.entries(plan.moves ?? {}).map(([name, { drawings }]) => [
		name,
		{ drawings: drawings.map((d) => (d.pose ? { ...d, pose: inside(root, d.pose) } : d)) },
	]);
	return {
		...plan,
		moves: Object.fromEntries(moves) as Plan['moves'],
		references: plan.references?.map((r) => ({ role: r.role, file: resolve(root, r.file) })),
	};
}

const move = (plan: Plan, name: string) => {
	const found = plan.moves?.[name];
	if (!found) throw new Error(`plan has no move '${name}' (it has: ${Object.keys(plan.moves ?? {}).join(', ') || 'none'})`);
	return found.drawings;
};

const drawing = (plan: Plan, name: string, id: string) => {
	const found = move(plan, name).find((d) => d.id === id);
	if (!found) throw new Error(`move '${name}' has no drawing '${id}'`);
	return found;
};

const sentences = (d: Drawing) =>
	(['feet', 'weight', 'hands', 'also'] as const)
		.flatMap((key) => (d[key]?.trim() ? [`${key[0]?.toUpperCase()}${key.slice(1)}: ${d[key].trim()}`] : []))
		.join(' ');

const MASTER_ROLE =
	'the approved master of this exact character: copy face, hair, costume, colours, outline, proportions, held items and drawing style from it exactly; change only the pose';

/** Names each reference by position, then says what to take from it. */
const roles = (refs: Ref[]) => refs.map((r, i) => `Reference image ${i + 1} is ${r.role}.`).join(' ');

const picture = (plan: Plan, id: string, refs: Ref[], lines: string[], aspect = '1:1'): Picture => ({
	id,
	refs,
	aspect,
	size: sizeFor(plan),
	prompt: [roles(refs), ...lines].filter(Boolean).join('\n'),
});

export function masterPictures(plan: Plan, takes: number, transparent: boolean): Picture[] {
	const margin = Math.round((100 - (plan.figurePct ?? 72)) / 2);
	const lines = [
		'Create exactly one picture of one game character, standing ready, the whole body visible.',
		`Style: ${style(plan)}.`,
		`The character: ${plan.identity.trim()} Proportions: ${plan.proportions.trim()}`,
		`The character is ${facing(plan)}.`,
		'Limbs on the viewer\'s side are NEAR, drawn at full brightness; limbs on the far side are FAR, one shade darker.',
		`Framing: the top of the figure about ${margin} percent below the top edge of the canvas and its lowest point about ${margin} percent above the bottom edge, centred, with empty margin on every side and nothing touching the edges.`,
		`${OPAQUE_BODY} ${NO_TEXT}`,
		background(transparent),
	];
	return Array.from({ length: takes }, (_, i) => picture(plan, `master-${i + 1}`, plan.references ?? [], lines));
}

const POSE_ROLE =
	'a pose guide only: copy from it where every limb is, which leg is in front and which leg is behind, the bend of each knee, the lean of the body, both arms, and where anything held points. Do not copy its drawing style, its lines or its shading';

/** The wording that was tried live: eight frames of one run cycle, all right at the first try. */
function posePicture(plan: Plan, name: string, d: Drawing, master: string, transparent: boolean): Picture {
	const refs = [
		{ file: master, role: 'the approved master of this exact character: copy face, hair, costume, colours, outline, pixel or line size, body size, proportions and held items from it exactly' },
		{ file: d.pose ?? '', role: POSE_ROLE },
	];
	return picture(plan, `${name}-${d.id}`, refs, [
		`Draw exactly one picture: the character of reference image 1 in the pose of reference image 2${plan.style === 'pixel' ? ', in true pixel art' : ''}.`,
		'The leg and arm on the far side are one clear shade darker than the near ones.',
		`Proportions, unchanged: ${plan.proportions.trim()}`,
		`The character is ${facing(plan)}.`,
		sentences(d),
		'Same size as in reference image 1. The whole figure and everything it holds stays inside the canvas.',
		`${OPAQUE_BODY} ${NO_TEXT}`,
		background(transparent),
	]);
}

export interface KeysOptions {
	only?: string[];
	/** Drawings per picture, side by side. 1 by default, at most 4. */
	strip?: number;
}

export function keyPictures(plan: Plan, name: string, master: string, transparent: boolean, options: KeysOptions = {}): Picture[] {
	const strip = options.strip ?? 1;
	if (!(Number.isInteger(strip) && strip >= 1 && strip <= 4)) throw new Error('--strip is 1 to 4 drawings per picture');
	for (const id of options.only ?? []) drawing(plan, name, id);
	const chosen = move(plan, name).filter((d) => !options.only || options.only.includes(d.id));
	const refs = [{ file: master, role: MASTER_ROLE }];
	const fixed = [
		`Proportions, unchanged: ${plan.proportions.trim()}`,
		`The character is ${facing(plan)}.`,
		'NEAR limbs are on the viewer\'s side and at full brightness; FAR limbs are behind, one shade darker.',
	];
	const tail = [`${OPAQUE_BODY} ${NO_TEXT}`, background(transparent)];
	if (strip > 1 && chosen.some((d) => d.pose)) throw new Error('a drawing with a pose picture is painted alone: drop --strip');
	const groups: Drawing[][] = [];
	for (let i = 0; i < chosen.length; i += strip) groups.push(chosen.slice(i, i + strip));
	return groups.map((group) => {
		const [first] = group;
		if (!first) throw new Error(`move '${name}' has no drawing to paint`);
		if (first.pose) return posePicture(plan, name, first, master, transparent);
		if (group.length === 1) {
			return picture(plan, `${name}-${first.id}`, refs, [
				`Draw one key drawing of the move "${name}" of this character.`,
				...fixed,
				sentences(first),
				'Same size as in reference image 1, with the ground line at the same height. The whole figure and everything it holds stays inside the canvas.',
				...tail,
			]);
		}
		const count = group.length;
		const aspect = ['3:2', '21:9', '4:1'][count - 2] ?? '4:1';
		return picture(
			plan,
			`${name}-strip-${first.id}-${group.at(-1)?.id}`,
			refs,
			[
				`Draw ${count} key drawings of the move "${name}" in one row of ${count} equal panels, read left to right, with wide empty space between them and no dividing lines.`,
				...fixed,
				...group.map((d, i) => `Drawing ${i + 1}: ${sentences(d)}`),
				'All drawings have the same scale and stand on one ground line. Nothing touches its neighbour or the canvas edges.',
				...tail,
			],
			aspect,
		);
	});
}

export function betweenPicture(
	plan: Plan,
	name: string,
	after: string,
	before: string,
	say: string,
	files: { master: string; after: string; before: string },
	transparent: boolean,
): Picture {
	drawing(plan, name, after);
	if (drawing(plan, name, before).blow) {
		throw new Error(`no in-between into '${before}': it is the blow, and speed is the gap before it`);
	}
	const refs = [
		{ file: files.master, role: MASTER_ROLE },
		{ file: files.after, role: 'the drawing just BEFORE the one you make' },
		{ file: files.before, role: 'the drawing just AFTER the one you make' },
	];
	return picture(plan, `${name}-${after}-${before}`, refs, [
		'Draw the single drawing halfway between reference images 2 and 3. It must differ from both.',
		lint(say, '--say'),
		`Proportions, unchanged: ${plan.proportions.trim()}`,
		`The character is ${facing(plan)}.`,
		'Same size and ground line as references 2 and 3. Both hands stay visible and hold what they hold there, in the same order.',
		`${OPAQUE_BODY} ${NO_TEXT}`,
		background(transparent),
	]);
}

export function editPicture(plan: Plan, id: string, source: string, change: string, master: string | undefined, transparent: boolean): Picture {
	const refs: Ref[] = [{ file: source, role: 'the picture to reproduce exactly' }];
	if (master && resolve(master) !== resolve(source)) {
		refs.push({ file: master, role: 'the approved character, only to check how the parts look; do not copy its pose' });
	}
	return picture(plan, id, refs, [
		'Reproduce reference image 1 exactly: the same single figure at exactly the same size and position on the canvas, the same pose.',
		`The character stays ${facing(plan)}. Same style as reference image 1.`,
		`THE ONLY CHANGE: ${lint(change, '--change')}`,
		'Everything else (costume, colours, silhouette, held items) stays exactly as in reference image 1.',
		background(transparent),
	]);
}

export function sheetPicture(plan: Plan, name: string, transparent: boolean): Picture {
	const sheet = plan.sheets?.[name];
	if (!sheet) throw new Error(`plan has no sheet '${name}'`);
	const grid = /^([1-9])x([1-9])$/.exec(sheet.grid ?? '');
	if (!grid) throw new Error(`sheets.${name}.grid is COLSxROWS, such as 4x4`);
	const [columns, rows] = [Number(grid[1]), Number(grid[2])];
	if (!sheet.items?.length || sheet.items.length > columns * rows) {
		throw new Error(`sheets.${name}.items: give 1 to ${columns * rows} items for a ${sheet.grid} grid`);
	}
	const ratios = { '1:1': 1, '3:2': 1.5, '2:3': 2 / 3, '4:3': 4 / 3, '3:4': 0.75, '16:9': 16 / 9, '9:16': 9 / 16, '21:9': 21 / 9, '4:1': 4, '1:4': 0.25 };
	const want = columns / rows;
	const aspect = Object.entries(ratios).sort((a, b) => Math.abs(Math.log(a[1] / want)) - Math.abs(Math.log(b[1] / want)))[0]?.[0];
	return picture(
		plan,
		`sheet-${name}`,
		[],
		[
			`A sheet of ${sheet.items.length} game ${sheet.kind} in a grid of ${columns} columns by ${rows} rows, read left to right, top row first.`,
			`Style: ${style(plan)}.`,
			...sheet.items.map((item, i) => `${i + 1}. ${lint(item, `sheets.${name}.items`)}`),
			'Each sits alone in the middle of its cell with a wide empty margin; nothing touches or crosses into another cell. Same scale, outline and light for all.',
			sheet.kind === 'effects' ? NO_TEXT : `${NO_TEXT} No cast shadows.`,
			background(transparent),
		],
		aspect,
	);
}

// ---- Gemini ---------------------------------------------------------------

export function estimateImageUsd(size: ImageSize, refs: number, thinking: Thinking): number {
	const tokens = refs * INPUT_IMAGE_TOKENS + 800;
	return Number(((tokens * PRICE.input + THOUGHT_TOKENS[thinking] * PRICE.text + IMAGE_TOKENS[size] * PRICE.image) / 1e6).toFixed(4));
}

export function imageBody(p: Picture, thinking: Thinking) {
	return {
		model: MODEL,
		input: [...p.refs.map((r) => imagePart(r.file)), { type: 'text', text: p.prompt }],
		response_format: { type: 'image', mime_type: 'image/png', background: 'transparent', aspect_ratio: p.aspect, image_size: p.size },
		generation_config: { thinking_level: thinking },
	};
}

export interface Api {
	baseUrl?: string;
	keyEnv?: string;
	/** Seconds for one request. */
	timeout?: number;
}

export interface Content {
	type: string;
	mime_type?: string;
	data?: string;
	uri?: string;
	text?: string;
}
export interface Interaction {
	id?: string;
	status?: string;
	steps?: Array<{ type: string; content?: Content[] }>;
	usage?: {
		total_input_tokens?: number;
		total_thought_tokens?: number;
		total_output_tokens?: number;
		output_tokens_by_modality?: Array<{ modality: string; tokens: number }>;
	};
	error?: { message?: string };
}

/** `billed` is false only when the API refused the request, so nothing was charged. */
export class ApiError extends Error {
	constructor(
		message: string,
		readonly billed: boolean,
	) {
		super(message);
	}
}

export function apiKey(api: Api): string {
	const name = api.keyEnv ?? 'GEMINI_API_KEY';
	const key = process.env[name]?.trim();
	if (!key) throw new Error(`${name} is empty: the model needs a paid-tier Gemini API key (or use --provider codex, or --dry-run)`);
	return key;
}

export async function interact(body: unknown, api: Api): Promise<Interaction> {
	const key = apiKey(api);
	const seconds = api.timeout ?? 600;
	let response: Response;
	let raw: string;
	try {
		response = await fetch(`${api.baseUrl ?? BASE_URL}/interactions`, {
			method: 'POST',
			headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(seconds * 1000),
		});
		raw = await response.text();
	} catch (error) {
		const why = error instanceof Error && error.name === 'TimeoutError' ? `no answer in ${seconds} s` : String(error);
		throw new ApiError(`${why}. The call may still be billed.`, true);
	}
	// An error for a bad key arrives as a one-item list; the rest as an object.
	let parsed: Interaction | undefined;
	try {
		const value: unknown = JSON.parse(raw);
		parsed = (Array.isArray(value) ? value[0] : value) as Interaction;
	} catch {
		parsed = undefined;
	}
	if (!response.ok || !parsed || parsed.error) {
		const message = parsed?.error?.message ?? raw.slice(0, 200);
		throw new ApiError(`HTTP ${response.status}: ${message}`, response.status >= 500 || response.ok);
	}
	return parsed;
}

export const outputs = (interaction: Interaction, type: 'image' | 'video'): Content[] =>
	(interaction.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).filter((c) => c.type === type);

export function tokenUsage(interaction: Interaction) {
	const u = interaction.usage;
	const media = (u?.output_tokens_by_modality ?? [])
		.filter((m) => m.modality === 'image' || m.modality === 'video')
		.reduce((sum, m) => sum + m.tokens, 0);
	return {
		input: u?.total_input_tokens ?? 0,
		thought: u?.total_thought_tokens ?? 0,
		media,
		text: Math.max(0, (u?.total_output_tokens ?? 0) - media),
	};
}

const imageCost = (u: ReturnType<typeof tokenUsage>) =>
	Number(((u.input * PRICE.input + (u.thought + u.text) * PRICE.text + u.media * PRICE.image) / 1e6).toFixed(4));

// ---- running --------------------------------------------------------------

export interface RunOptions extends Api {
	out: string;
	step: Step;
	provider?: Provider;
	budgetUsd?: number;
	thinking?: Thinking;
	dryRun?: boolean;
	/** Paint again even when a finished picture with this id exists. Never an accepted one. */
	redo?: boolean;
}

export interface Result {
	id: string;
	status: 'painted' | 'kept' | 'accepted' | 'stale' | 'failed' | 'dry-run' | 'command' | 'budget';
	files?: string[];
	costUsd?: number;
	estimatedUsd?: number;
	note?: string;
	warnings?: string[];
	request?: unknown;
	command?: string;
}

/** What a picture was asked with: change any of it and it is another request. */
const requestHash = (p: Picture, refs: LogEntry['references']) =>
	sha256(JSON.stringify([p.prompt, p.aspect, p.size, refs.map((r) => r.sha256)]));

const hashed = (out: string, refs: Ref[]) =>
	refs.map((r) => {
		if (!existsSync(r.file)) throw new Error(`no such reference: ${r.file}`);
		return { file: relative(out, r.file), role: r.role, sha256: sha256(readFileSync(r.file)) };
	});

/** A free file name: `<id>.png`, then `<id>.2.png`. Old pictures stay on disk. */
export function freeName(out: string, id: string, ext: string): string {
	let name = `${id}${ext}`;
	for (let n = 2; existsSync(join(out, name)); n += 1) name = `${id}.${n}${ext}`;
	inside(out, name);
	return name;
}

async function inspect(file: string): Promise<string[]> {
	const image = await load(file);
	const stats = alphaStats(image);
	const warnings: string[] = [];
	if (!stats.transparent) warnings.push('the background is not transparent: paint again or run matte.ts');
	else if (stats.bbox_xyxy) {
		const [x0, y0, x1, y1] = stats.bbox_xyxy as [number, number, number, number];
		if (x0 === 0 || y0 === 0 || x1 === image.width - 1 || y1 === image.height - 1) warnings.push('the drawing touches the canvas edge: it may be cut');
	}
	return warnings;
}

/** The command for a provider this skill cannot call. Prompt and input go to files beside the log. */
function handOff(p: Picture, o: RunOptions): Result {
	const provider = o.provider as 'codex' | 'agy';
	mkdirSync(inside(o.out, 'prompts'), { recursive: true });
	const list = p.refs.map((r, i) => `${i + 1}. ${relative(o.out, r.file)}`).join('\n');
	const art = `Aspect ratio ${p.aspect}.\n<art_direction>\n${p.prompt}\n</art_direction>`;
	let file: string;
	let command: string;
	if (provider === 'codex') {
		file = `prompts/${p.id}.codex.txt`;
		writeFileSync(
			inside(o.out, file),
			`Generate a new image using tools.image_gen__imagegen exactly once, called via functions.exec. Use no other tool.${p.refs.length ? ' The attached images are the reference images, in the order the art direction names them; pass them to the image tool as references.' : ''}\n${art}\nAfter success return only the generated image path.\n`,
		);
		const images = p.refs.map((r) => ` --image=${shq(relative(o.out, r.file))}`).join('');
		command = `cd -- ${shq(o.out)} && codex exec${images} --ignore-user-config --skip-git-repo-check --ephemeral --sandbox read-only --json --cd . -c 'web_search="disabled"' -c features.image_generation=true -c features.code_mode_host=true --disable shell_tool - < ${shq(file)}`;
	} else {
		file = `prompts/${p.id}.agy.jsonl`;
		const content = `Generate exactly one image with your image generator, giving it the art direction below verbatim.${p.refs.length ? ` Give it these reference images in this order:\n${list}\n` : ''} Use no other tool.\n${art}\nSave the image and reply with only its file path.`;
		writeFileSync(inside(o.out, file), `${JSON.stringify({ event: 'user', message: { role: 'user', content } })}\n`);
		command = `cd -- ${shq(o.out)} && agy --input-format stream-json --output-format stream-json --mode accept-edits < ${shq(file)}`;
	}
	return {
		id: p.id,
		status: 'command',
		command,
		note: `not tested here. The background is flat magenta: cut it with 'bun matte.ts <painted image> cut.png', then 'bun paint.ts import --out ${shq(o.out)} --id ${shq(p.id)} --file cut.png --provider ${provider}'.`,
	};
}

/**
 * Paints each picture in turn and writes the log after every call. Stops at the
 * first failure and before the first call that could pass the budget.
 */
export async function run(pictures: Picture[], o: RunOptions): Promise<Result[]> {
	const provider = o.provider ?? 'gemini';
	const thinking = o.thinking ?? 'medium';
	const results: Result[] = [];
	let checked = false;
	for (const p of pictures) {
		const log = readLog(o.out);
		const done = current(log, o.out, p.id);
		const refs = hashed(o.out, p.refs);
		const requestSha256 = requestHash(p, refs);
		if (done && (done.accepted || !o.redo)) {
			const stale = done.requestSha256 !== requestSha256 && done.provider === 'gemini';
			results.push({
				id: p.id,
				status: done.accepted ? 'accepted' : stale ? 'stale' : 'kept',
				files: done.files,
				...(stale ? { note: done.accepted ? 'the plan changed; an accepted picture is not repainted' : 'the plan changed since it was painted: add --redo to paint it again, or edit it' } : {}),
			});
			continue;
		}
		if (provider !== 'gemini') {
			results.push(handOff(p, o));
			continue;
		}
		const estimatedUsd = estimateImageUsd(p.size, p.refs.length, thinking);
		if (o.dryRun) {
			results.push({ id: p.id, status: 'dry-run', estimatedUsd, request: elide(imageBody(p, thinking)) });
			continue;
		}
		if (!(o.budgetUsd !== undefined && o.budgetUsd > 0)) throw new Error('--budget-usd is required for a live call: the most this folder may cost in all, in US dollars');
		const spent = spentUsd(log);
		if (spent + estimatedUsd > o.budgetUsd) {
			results.push({ id: p.id, status: 'budget', estimatedUsd, note: `stopped: $${spent} spent and this call is about $${estimatedUsd}, over the budget of $${o.budgetUsd}. Run again with a higher --budget-usd to go on.` });
			break;
		}
		if (!checked) apiKey(o);
		checked = true;
		const entry: LogEntry = {
			id: p.id,
			step: o.step,
			provider,
			model: MODEL,
			prompt: p.prompt,
			references: refs,
			requestSha256,
			interactionId: null,
			files: [],
			costUsd: 0,
			estimatedUsd,
			status: 'failed',
			at: new Date().toISOString(),
		};
		try {
			const interaction = await interact(imageBody(p, thinking), o);
			const usage = tokenUsage(interaction);
			entry.interactionId = interaction.id ?? null;
			entry.usage = usage;
			entry.costUsd = usage.media > 0 ? imageCost(usage) : estimatedUsd;
			const image = outputs(interaction, 'image').at(-1);
			if (!image?.data) {
				const text = (interaction.steps ?? []).flatMap((s) => s.content ?? []).map((c) => c.text ?? '').join(' ').trim();
				throw new ApiError(`no image in the answer (status ${interaction.status})${text ? `: ${text.slice(0, 200)}` : ''}`, true);
			}
			mkdirSync(o.out, { recursive: true });
			const name = freeName(o.out, p.id, image.mime_type === 'image/jpeg' ? '.jpg' : '.png');
			writeFileSync(join(o.out, name), Buffer.from(image.data, 'base64'));
			entry.files = [name];
			entry.status = 'done';
			entry.warnings = await inspect(join(o.out, name));
			results.push({ id: p.id, status: 'painted', files: entry.files, costUsd: entry.costUsd, ...(entry.warnings.length ? { warnings: entry.warnings } : {}) });
		} catch (error) {
			entry.error = error instanceof Error ? error.message : String(error);
			// Keep what the answer said it cost; a lost call is counted at the estimate.
			if (!entry.costUsd && (!(error instanceof ApiError) || error.billed)) entry.costUsd = estimatedUsd;
			results.push({ id: p.id, status: 'failed', note: entry.error, costUsd: entry.costUsd });
		}
		log.pictures.push(entry);
		writeLog(o.out, log);
		if (entry.status === 'failed') break;
	}
	return results;
}

/** Marks a picture as approved. It will not be painted again. */
export function accept(out: string, id: string): LogEntry {
	const log = readLog(out);
	const entry = current(log, out, id);
	if (!entry) throw new Error(`no finished picture '${id}' in ${logPath(out)}`);
	if (id.startsWith('master')) {
		for (const other of log.pictures) if (other.id.startsWith('master')) other.accepted = false;
	}
	entry.accepted = true;
	writeLog(out, log);
	return entry;
}

/** The file of the accepted master, or of the one named by hand. */
export function masterFile(out: string, given?: string): string {
	if (given) {
		if (!existsSync(given)) throw new Error(`no such master: ${given}`);
		return given;
	}
	const log = readLog(out);
	const entry = log.pictures.findLast((e) => e.accepted && e.id.startsWith('master'));
	const file = entry?.files[0];
	if (!file || !existsSync(join(out, file))) {
		throw new Error(`no accepted master in ${out}: run 'master', look at the takes, then 'accept --id master-N' (or pass --master <file>)`);
	}
	return join(out, file);
}

/** The file of a finished picture. */
export function pictureFile(out: string, id: string): string {
	const file = current(readLog(out), out, id)?.files[0];
	if (!file) throw new Error(`no finished picture '${id}' in ${out}: paint it first, or import it`);
	return join(out, file);
}

/** Registers a picture painted outside this script. JPEG and WebP become PNG. */
export async function importPicture(out: string, id: string, file: string, provider: Provider): Promise<LogEntry> {
	if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id)) throw new Error("--id: letters, digits, '-' and '_' only");
	if (!existsSync(file)) throw new Error(`no such file: ${file}`);
	const log = readLog(out);
	if (current(log, out, id)?.accepted) throw new Error(`'${id}' is accepted and is not replaced: import under another id`);
	const image = await load(file);
	mkdirSync(out, { recursive: true });
	const name = freeName(out, id, '.png');
	writeRgba(image.data, image, join(out, name));
	const entry: LogEntry = {
		id,
		step: 'import',
		provider,
		model: 'unknown',
		prompt: '',
		references: [],
		requestSha256: sha256(readFileSync(join(out, name))),
		interactionId: null,
		files: [name],
		costUsd: 0,
		estimatedUsd: 0,
		status: 'done',
		at: new Date().toISOString(),
	};
	log.pictures.push(entry);
	writeLog(out, log);
	return entry;
}

// ---- poses from a clip ----------------------------------------------------

/**
 * Makes the drawings of a move from clip frames: copies `<frames>/NN.png` to
 * `poses/<move>/` beside the plan, where a new take cannot change them, and
 * writes one drawing per frame into the plan file, in the order given.
 */
export function addPoses(planFile: string, name: string, frames: string, picks: number[], replace = false): Drawing[] {
	if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) throw new Error("--move: letters, digits, '-' and '_' only");
	if (!existsSync(planFile)) throw new Error(`no such plan: ${planFile}`);
	if (picks.length === 0 || picks.some((n) => !(Number.isInteger(n) && n >= 0))) {
		throw new Error('--pick is a list of frame numbers, such as 30,33,36,39');
	}
	const plan = JSON.parse(readFileSync(planFile, 'utf8')) as Plan;
	if (plan.moves?.[name] && !replace) throw new Error(`the plan already has the move '${name}': add --replace to write over its drawings`);
	const sources = picks.map((n) => {
		const file = join(frames, `${String(n).padStart(2, '0')}.png`);
		if (!existsSync(file)) throw new Error(`no such frame: ${file}`);
		return file;
	});
	const root = dirname(resolve(planFile));
	const drawings = sources.map((_, i) => {
		const id = String(i + 1).padStart(2, '0');
		return { id, pose: `poses/${name}/${id}.png` };
	});
	const targets = drawings.map((d) => inside(root, d.pose));
	mkdirSync(join(root, 'poses', name), { recursive: true });
	sources.forEach((source, i) => copyFileSync(source, targets[i]!));
	const next = { ...plan, moves: { ...plan.moves, [name]: { drawings } } };
	checkPlan(next, root);
	writeFileSync(planFile, `${JSON.stringify(next, null, '\t')}\n`);
	return drawings;
}

// ---- command line ---------------------------------------------------------

async function main(argv: string[]) {
	const { values: opt, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			plan: { type: 'string' },
			out: { type: 'string' },
			id: { type: 'string' },
			file: { type: 'string' },
			move: { type: 'string' },
			only: { type: 'string', multiple: true },
			strip: { type: 'string' },
			after: { type: 'string' },
			before: { type: 'string' },
			frames: { type: 'string' },
			pick: { type: 'string' },
			replace: { type: 'boolean', default: false },
			say: { type: 'string' },
			change: { type: 'string' },
			sheet: { type: 'string' },
			master: { type: 'string' },
			takes: { type: 'string', default: '3' },
			provider: { type: 'string', default: 'gemini' },
			thinking: { type: 'string', default: 'medium' },
			'budget-usd': { type: 'string' },
			'key-env': { type: 'string' },
			timeout: { type: 'string' },
			redo: { type: 'boolean', default: false },
			'dry-run': { type: 'boolean', default: false },
		},
	});
	const command = positionals[0] ?? '';
	const commands = ['master', 'accept', 'keys', 'poses', 'between', 'edit', 'icons', 'import', 'status'];
	if (!commands.includes(command)) throw new Error(`usage: bun paint.ts <${commands.join('|')}> ... (see the top of the file)`);
	const need = <K extends keyof typeof opt>(name: K) => {
		const value = opt[name];
		if (value === undefined) throw new Error(`'${command}' needs --${name}`);
		return value as string;
	};
	if (command === 'poses') {
		const picks = need('pick').split(',').map((s) => (s.trim() ? Number(s) : Number.NaN));
		const drawings = addPoses(need('plan'), need('move'), need('frames'), picks, opt.replace);
		return { plan: opt.plan, move: opt.move, drawings, next: 'keys --move with the same name paints them' };
	}
	const out = need('out');
	const provider = opt.provider as Provider;
	if (!['gemini', 'codex', 'agy'].includes(provider)) throw new Error('--provider is gemini, codex or agy');
	if (!(opt.thinking && opt.thinking in THOUGHT_TOKENS)) throw new Error('--thinking is minimal, medium or high');
	const number = (name: 'budget-usd' | 'timeout' | 'takes' | 'strip') => {
		if (opt[name] === undefined) return undefined;
		const value = Number(opt[name]);
		if (!(value > 0)) throw new Error(`--${name} is a number above 0`);
		return value;
	};

	if (command === 'status') {
		const log = readLog(out);
		return { spentUsd: spentUsd(log), pictures: log.pictures.map(({ id, status, accepted, files, costUsd, error }) => ({ id, status, accepted, files, costUsd, error })) };
	}
	if (command === 'accept') return { accepted: accept(out, need('id')) };
	if (command === 'import') return { imported: await importPicture(out, need('id'), need('file'), provider) };

	const plan = readPlan(need('plan'));
	const transparent = provider === 'gemini';
	const budgetUsd = number('budget-usd');
	const runOptions: RunOptions = {
		out,
		step: command as Step,
		provider,
		budgetUsd,
		thinking: opt.thinking as Thinking,
		dryRun: opt['dry-run'],
		redo: opt.redo,
		keyEnv: opt['key-env'],
		timeout: number('timeout'),
	};
	let pictures: Picture[];
	if (command === 'master') {
		pictures = masterPictures(plan, number('takes') ?? 3, transparent);
	} else if (command === 'keys') {
		pictures = keyPictures(plan, need('move'), masterFile(out, opt.master), transparent, { only: opt.only, strip: number('strip') });
	} else if (command === 'between') {
		const name = need('move');
		const [after, before] = [need('after'), need('before')];
		const files = { master: masterFile(out, opt.master), after: pictureFile(out, `${name}-${after}`), before: pictureFile(out, `${name}-${before}`) };
		pictures = [betweenPicture(plan, name, after, before, need('say'), files, transparent)];
	} else if (command === 'edit') {
		const id = need('id');
		const change = need('change');
		const source = pictureFile(out, id);
		const master = opt.master ?? (id.startsWith('master') ? undefined : masterFile(out));
		// The same change asked twice is the same picture, so a rerun does not pay again.
		const log = readLog(out);
		let n = 1;
		while (log.pictures.some((e) => e.id === `${id}-edit${n}` && !e.prompt.includes(`THE ONLY CHANGE: ${change.trim()}\n`))) n += 1;
		pictures = [editPicture(plan, `${id}-edit${n}`, source, change, master, transparent)];
	} else {
		pictures = [sheetPicture(plan, need('sheet'), transparent)];
	}
	const results = await run(pictures, runOptions);
	return { step: command, provider, results, spentUsd: spentUsd(readLog(out)), ...(budgetUsd === undefined ? {} : { budgetUsd }) };
}

if (import.meta.main) {
	try {
		const output = await main(process.argv.slice(2));
		console.log(JSON.stringify(output, null, 2));
		const stopped = 'results' in output && output.results?.some((r) => r.status === 'failed' || r.status === 'budget');
		if (stopped) process.exit(2);
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}
