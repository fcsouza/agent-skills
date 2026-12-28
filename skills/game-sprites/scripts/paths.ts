// Names and paths that may come from files other people made.

import { lstatSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';

/** A move, sheet, clip or picture id: it becomes a file name. */
export const NAME = /^[a-z0-9][a-z0-9_-]*$/i;

/**
 * `relative` under `root`, as an absolute path. Throws when it leaves `root`,
 * by `..` or through a symlink anywhere on the way, the last step included.
 */
export function inside(root: string, relative: string): string {
	const base = resolve(root);
	const path = resolve(base, relative);
	const refuse = () => new Error(`refused: '${relative}' leaves ${base}`);
	if (!path.startsWith(base + sep)) throw refuse();
	let found = path;
	while (found !== base && !lstatSync(found, { throwIfNoEntry: false })) found = dirname(found);
	if (found !== base) {
		let real: string;
		try {
			real = realpathSync(found);
		} catch {
			// A link to nothing: writing through it would create the far end.
			throw refuse();
		}
		if (!real.startsWith(realpathSync(base) + sep)) throw refuse();
	}
	return path;
}
