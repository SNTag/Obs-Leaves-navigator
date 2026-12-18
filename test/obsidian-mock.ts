// Minimal stand-in for the `obsidian` module so index and study logic run in Node.
export class TFile {
	basename: string;
	extension = "md";
	stat = { mtime: 0, ctime: 0, size: 0 };
	constructor(public path: string) {
		this.basename = path.split("/").pop()!.replace(/\.md$/, "");
	}
}
export class Notice {
	static log: string[] = [];
	constructor(msg: string) {
		Notice.log.push(msg);
	}
}
export const setIcon = () => {};

export function mockApp(notes: Record<string, Record<string, unknown> | null>) {
	const files = Object.keys(notes).map((p) => new TFile(p));
	const byPath = new Map(files.map((f) => [f.path, f]));
	return {
		vault: {
			getMarkdownFiles: () => files,
			getAbstractFileByPath: (p: string) => byPath.get(p) ?? null,
		},
		metadataCache: {
			resolvedLinks: {} as Record<string, Record<string, number>>,
			getFileCache: (f: TFile) => (notes[f.path] ? { frontmatter: notes[f.path] } : {}),
			// Obsidian resolves a link by path, or by (unique) note name.
			getFirstLinkpathDest: (link: string) =>
				byPath.get(link) ?? byPath.get(link + ".md") ?? files.find((f) => f.basename === link) ?? null,
		},
	};
}
