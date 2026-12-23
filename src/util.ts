/** Pure helpers with no Obsidian imports, so they can be unit-tested in Node. */

/**
 * Flatten a frontmatter value into a list of non-empty strings. Handles:
 *   field: Foo                 -> ["Foo"]
 *   field: "[[Foo]]"           -> ["[[Foo]]"]
 *   field: [[Foo]]             -> YAML reads this as [["Foo"]] -> ["Foo"]
 *   field: [Foo, "[[Bar]]"]    -> ["Foo", "[[Bar]]"]
 */
export function flattenValues(value: unknown): string[] {
	const out: string[] = [];
	const walk = (v: unknown): void => {
		if (Array.isArray(v)) v.forEach(walk);
		else if (typeof v === "string") {
			if (v.trim()) out.push(v.trim());
		} else if (typeof v === "number") out.push(String(v));
	};
	walk(value);
	return out;
}

/** Frontmatter lookup that ignores the property name's case, as Obsidian does. */
export function getProperty(frontmatter: Record<string, unknown> | undefined, name: string): unknown {
	if (!frontmatter || !name) return undefined;
	if (name in frontmatter) return frontmatter[name];
	const lower = name.toLowerCase();
	const key = Object.keys(frontmatter).find((k) => k.toLowerCase() === lower);
	return key === undefined ? undefined : frontmatter[key];
}

/** `[[Path/Note#h|Alias]]`, `[Alias](Path/Note.md)` or `Note` → `Path/Note`. */
export function linkpathOf(value: string): string {
	let s = value.trim().replace(/^["']|["']$/g, "");
	const wiki = s.match(/^!?\[\[([^\]]+)\]\]$/);
	const md = s.match(/^!?\[[^\]]*\]\(([^)]+)\)$/);
	if (wiki) {
		s = wiki[1];
	} else if (md) {
		try {
			s = decodeURI(md[1]);
		} catch {
			s = md[1];
		}
	}
	s = s.split("|")[0].split("#")[0].trim();
	return s.replace(/\.md$/i, "");
}

/** True on the second of two calls to `press` within `windowMs`, with no `reset` between. */
export class DoublePress {
	private last = -Infinity;

	constructor(private windowMs: number) {}

	press(now: number): boolean {
		const double = now - this.last <= this.windowMs;
		this.last = double ? -Infinity : now;
		return double;
	}

	reset(): void {
		this.last = -Infinity;
	}
}

/** Fisher–Yates shuffle into a new array. */
export function shuffled<T>(items: T[], rand: () => number = Math.random): T[] {
	const a = items.slice();
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

/** Move `index` by `delta` within [0, len), wrapping or clamping. -1 when empty. */
export function step(index: number, delta: number, len: number, wrap: boolean): number {
	if (len <= 0) return -1;
	const n = index + delta;
	if (wrap) return ((n % len) + len) % len;
	return Math.max(0, Math.min(len - 1, n));
}

/** True when every word of `query` appears somewhere in `text` (any case, any order). */
export function matchesQuery(text: string, query: string): boolean {
	const haystack = text.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.every((word) => haystack.includes(word));
}
