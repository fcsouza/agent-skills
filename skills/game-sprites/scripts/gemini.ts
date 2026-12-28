/**
 * The Gemini Interactions API, and the log of paid calls that paint.ts and
 * clip.ts share.
 *
 * - `<out>/paint-log.json` holds one entry per call. A call is logged at its
 *   estimate before it is made, then rewritten with the answer, so a killed run
 *   still counts and two runs share one budget.
 * - The key is read from the environment and sent only to `baseUrl`.
 */

import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { inside } from './paths';

export const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export type Provider = 'gemini' | 'codex' | 'agy';
export type Step = 'master' | 'edit' | 'keys' | 'between' | 'icons' | 'clip' | 'import';

// ---- the log --------------------------------------------------------------

export interface LogEntry {
	/** One per call, so a run finds its own entry again. */
	key: string;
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

const logPath = (out: string) => join(out, 'paint-log.json');

/**
 * A log can come from someone else: every file it names must lie in `out`, and
 * a cost that is not a number would switch the budget off.
 */
export function readLog(out: string): PaintLog {
	const file = logPath(out);
	if (!existsSync(file)) return { version: 1, pictures: [] };
	const log = JSON.parse(readFileSync(file, 'utf8')) as PaintLog;
	if (log.version !== 1 || !Array.isArray(log.pictures)) throw new Error(`${file} is not a paint log of version 1`);
	for (const entry of log.pictures) {
		if (!(Number.isFinite(entry.costUsd) && entry.costUsd >= 0 && Array.isArray(entry.files) && typeof entry.key === 'string')) {
			throw new Error(`${file}: the entry '${entry.id}' has no valid key, costUsd or files`);
		}
		for (const name of entry.files) inside(out, name);
	}
	return log;
}

/** A change takes milliseconds, so a lock held for this long was left by a killed run. */
const LOCK_WAIT_MS = 10_000;

/**
 * Reads the log, changes it and writes it back, one process at a time. A lock
 * left behind is never removed here: two waiting runs could both take it over.
 */
export function updateLog<T>(out: string, change: (log: PaintLog) => T, waitMs = LOCK_WAIT_MS): T {
	mkdirSync(out, { recursive: true });
	const lock = `${logPath(out)}.lock`;
	const limit = Date.now() + waitMs;
	for (;;) {
		try {
			closeSync(openSync(lock, 'wx'));
			break;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
			if (Date.now() > limit) throw new Error(`the log is locked. If no other run is using this folder, delete ${lock}`);
			Bun.sleepSync(20);
		}
	}
	try {
		const log = readLog(out);
		const result = change(log);
		const tmp = `${logPath(out)}.tmp`;
		// A new file, so a planted link is not written through.
		rmSync(tmp, { force: true });
		writeFileSync(tmp, `${JSON.stringify(log, null, '\t')}\n`, { flag: 'wx' });
		renameSync(tmp, logPath(out));
		return result;
	} finally {
		rmSync(lock, { force: true });
	}
}

/** Writes one entry over its earlier state. */
export const saveEntry = (out: string, entry: LogEntry) =>
	updateLog(out, (log) => {
		const at = log.pictures.findIndex((e) => e.key === entry.key);
		if (at < 0) log.pictures.push(entry);
		else log.pictures[at] = entry;
	});

/** No live call runs without a budget. */
export function needBudget(budgetUsd: number | undefined): asserts budgetUsd is number {
	if (!(budgetUsd !== undefined && budgetUsd > 0)) throw new Error('--budget-usd is required for a live call: the most this folder may cost in all, in US dollars');
}

/**
 * Logs a call at its estimate before it is made, so a killed run still counts
 * and a second run sees the money as spent. Returns why it may not be made.
 */
export function reserve(out: string, entry: LogEntry, budgetUsd: number | undefined): string | undefined {
	needBudget(budgetUsd);
	return updateLog(out, (log) => {
		const spent = spentUsd(log);
		if (spent + entry.estimatedUsd > budgetUsd) {
			return `stopped: $${spent} spent and this call is about $${entry.estimatedUsd}, over the budget of $${budgetUsd}. Run again with a higher --budget-usd to go on.`;
		}
		log.pictures.push({ ...entry, costUsd: entry.estimatedUsd, error: 'stopped before the answer came: counted at the estimate' });
		return undefined;
	});
}

export const spentUsd = (log: PaintLog) => Number(log.pictures.reduce((sum, e) => sum + e.costUsd, 0).toFixed(4));

/** The newest finished entry of a picture whose file is still on disk. */
export function current(log: PaintLog, out: string, id: string): LogEntry | undefined {
	return log.pictures.findLast((e) => e.id === id && e.status === 'done' && e.files.every((f) => existsSync(join(out, f))));
}

// ---- requests -------------------------------------------------------------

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

/** A free file name: `<id>.png`, then `<id>.2.png`. Old pictures stay on disk. */
export function freeName(out: string, id: string, ext: string): string {
	let name = `${id}${ext}`;
	for (let n = 2; existsSync(join(out, name)); n += 1) name = `${id}.${n}${ext}`;
	inside(out, name);
	return name;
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

/** USD of an answer, at `price` per million tokens. */
export const usageUsd = (u: ReturnType<typeof tokenUsage>, price: { input: number; text: number; media: number }) =>
	Number(((u.input * price.input + (u.thought + u.text) * price.text + u.media * price.media) / 1e6).toFixed(4));
