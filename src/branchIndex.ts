import { App, TFile } from "obsidian";
import { LeavesNavigatorSettings, parseFieldList, trimSlashes } from "./settings";
import { flattenValues, getProperty, linkpathOf } from "./util";

export { linkpathOf };

export interface RelatedLeaf {
	file: TFile;
	/** The current note links to it (body, embed, or frontmatter). */
	outgoing: boolean;
	/** It links to the current note. */
	incoming: boolean;
}

/**
 * Which leaves belong to which branch. Mirrors the branch base recipe:
 *
 *   file.path.startsWith("<leavesRoot>/" + branch.name)
 *   or (file.path.startsWith("<leavesRoot>") and (projects or related) contains branch)
 *
 * plus a direct `branch` field (configurable) naming the leaf's branch(es).
 *
 * A leaf may belong to several branches. Built lazily in one pass over the
 * vault and thrown away whenever metadata changes.
 */
export class BranchIndex {
	private branches: TFile[] | null = null;
	private leavesByBranch = new Map<string, Set<string>>();
	private branchesByLeaf = new Map<string, Set<string>>();

	constructor(private app: App, private getSettings: () => LeavesNavigatorSettings) {}

	invalidate(): void {
		this.branches = null;
	}

	getBranches(): TFile[] {
		this.ensureBuilt();
		return this.branches ?? [];
	}

	isBranch(file: TFile): boolean {
		return this.getBranches().some((b) => b.path === file.path);
	}

	getLeaves(branch: TFile): TFile[] {
		this.ensureBuilt();
		return this.toFiles(this.leavesByBranch.get(branch.path));
	}

	isLeafOf(file: TFile, branch: TFile): boolean {
		this.ensureBuilt();
		return this.leavesByBranch.get(branch.path)?.has(file.path) ?? false;
	}

	/** Branches the note belongs to as a leaf. */
	branchesOf(file: TFile): TFile[] {
		this.ensureBuilt();
		return this.toFiles(this.branchesByLeaf.get(file.path));
	}

	/**
	 * Leaves of `branch` connected to `file` by any link: body links, embeds,
	 * frontmatter links (incl. the membership fields), and optionally backlinks.
	 * Without a branch, connected notes anywhere in the vault except branch notes.
	 */
	related(file: TFile, branch: TFile | null): RelatedLeaf[] {
		this.ensureBuilt();
		const members = branch ? (this.leavesByBranch.get(branch.path) ?? new Set<string>()) : null;
		const found = new Map<string, RelatedLeaf>();
		const add = (path: string, dir: "outgoing" | "incoming") => {
			if (path === file.path || (members && !members.has(path))) return;
			const target = this.app.vault.getAbstractFileByPath(path);
			if (!(target instanceof TFile) || target.extension !== "md") return; // skip images etc.
			if (!branch && this.isBranchType(target)) return;
			const entry = found.get(path) ?? { file: target, outgoing: false, incoming: false };
			entry[dir] = true;
			found.set(path, entry);
		};

		const resolved = this.app.metadataCache.resolvedLinks;
		for (const target of Object.keys(resolved[file.path] ?? {})) add(target, "outgoing");
		// Belt and braces: resolve the membership fields ourselves too, in case
		// they hold plain names rather than links.
		for (const target of this.fieldTargets(file)) add(target.path, "outgoing");

		if (this.getSettings().includeBacklinks) {
			for (const [source, targets] of Object.entries(resolved)) {
				if (targets[file.path]) add(source, "incoming");
			}
		}

		return [...found.values()].sort((a, b) => a.file.basename.localeCompare(b.file.basename));
	}

	/**
	 * Every note in the vault that links to `file`, whatever its branch. Same as
	 * the base filter `file.hasLink(this.file)` and `file.path != this.file.path`,
	 * minus branch notes.
	 */
	linkedTo(file: TFile): TFile[] {
		const paths = new Set<string>();
		for (const [source, targets] of Object.entries(this.app.metadataCache.resolvedLinks)) {
			if (source !== file.path && targets[file.path]) paths.add(source);
		}
		return this.toFiles(paths).filter((f) => !this.isBranchType(f)).sort((a, b) =>
			a.basename.localeCompare(b.basename, undefined, { numeric: true }),
		);
	}

	private ensureBuilt(): void {
		if (this.branches) return;
		const s = this.getSettings();
		const markdown = this.app.vault.getMarkdownFiles();

		const branches = markdown
			.filter((f) => this.looksLikeBranch(f, s))
			.sort((a, b) => a.basename.localeCompare(b.basename));
		const byName = new Map<string, TFile[]>();
		for (const b of branches) {
			const key = b.basename.toLowerCase();
			byName.set(key, [...(byName.get(key) ?? []), b]);
		}
		const branchPaths = new Set(branches.map((b) => b.path));

		this.leavesByBranch = new Map(branches.map((b) => [b.path, new Set<string>()]));
		this.branchesByLeaf = new Map();
		const link = (leaf: TFile, branch: TFile) => {
			if (leaf.path === branch.path) return;
			this.leavesByBranch.get(branch.path)?.add(leaf.path);
			const set = this.branchesByLeaf.get(leaf.path) ?? new Set<string>();
			set.add(branch.path);
			this.branchesByLeaf.set(leaf.path, set);
		};

		const root = trimSlashes(s.leavesRoot);
		const prefix = root ? root + "/" : "";
		for (const file of markdown) {
			if (!file.path.startsWith(prefix)) continue;

			// Folder rule: <leavesRoot>/<Branch>/... belongs to that branch.
			const rest = file.path.slice(prefix.length);
			const slash = rest.indexOf("/");
			if (slash > 0) {
				for (const b of byName.get(rest.slice(0, slash).toLowerCase()) ?? []) link(file, b);
			}

			// Field rule: branch / projects / related point at the branch.
			for (const target of this.fieldTargets(file)) {
				if (branchPaths.has(target.path)) {
					const b = this.app.vault.getAbstractFileByPath(target.path);
					if (b instanceof TFile) link(file, b);
				}
			}
			for (const name of this.unresolvedFieldNames(file)) {
				for (const b of byName.get(name.toLowerCase()) ?? []) link(file, b);
			}
		}

		this.branches = branches;
	}

	private looksLikeBranch(file: TFile, s: LeavesNavigatorSettings): boolean {
		const folder = trimSlashes(s.branchFolder);
		if (folder && !file.path.startsWith(folder + "/")) return false;
		return !s.branchProperty.trim() || this.hasBranchProperty(file, s);
	}

	/**
	 * Marked as a branch by the property and value in settings, in any folder.
	 * With no property set, the branch folder decides; with neither, nothing does.
	 */
	private isBranchType(file: TFile): boolean {
		const s = this.getSettings();
		if (s.branchProperty.trim()) return this.hasBranchProperty(file, s);
		return !!trimSlashes(s.branchFolder) && this.looksLikeBranch(file, s);
	}

	private hasBranchProperty(file: TFile, s: LeavesNavigatorSettings): boolean {
		const prop = s.branchProperty.trim();
		const value = getProperty(this.app.metadataCache.getFileCache(file)?.frontmatter, prop);
		const wanted = s.branchValue.trim().toLowerCase();
		// Accept `Branch`, `[[Branch]]` and lists containing either.
		return flattenValues(value).some((v) => linkpathOf(v).toLowerCase() === wanted);
	}

	/** Raw string values of the branch field and the membership fields. */
	private fieldValues(file: TFile): string[] {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!fm) return [];
		const s = this.getSettings();
		const fields = new Set([s.branchField.trim(), ...parseFieldList(s.membershipFields)].filter(Boolean));
		const out: string[] = [];
		for (const field of fields) out.push(...flattenValues(getProperty(fm, field)));
		return out;
	}

	private fieldTargets(file: TFile): TFile[] {
		const out: TFile[] = [];
		for (const value of this.fieldValues(file)) {
			const dest = this.app.metadataCache.getFirstLinkpathDest(linkpathOf(value), file.path);
			if (dest) out.push(dest);
		}
		return out;
	}

	/** Field values that don't resolve to a file: matched against branch names. */
	private unresolvedFieldNames(file: TFile): string[] {
		const out: string[] = [];
		for (const value of this.fieldValues(file)) {
			const linkpath = linkpathOf(value);
			if (this.app.metadataCache.getFirstLinkpathDest(linkpath, file.path)) continue;
			out.push(linkpath.split("/").pop() ?? linkpath);
		}
		return out;
	}

	private toFiles(paths: Set<string> | undefined): TFile[] {
		if (!paths) return [];
		const out: TFile[] = [];
		for (const p of paths) {
			const f = this.app.vault.getAbstractFileByPath(p);
			if (f instanceof TFile) out.push(f);
		}
		return out.sort((a, b) => a.basename.localeCompare(b.basename));
	}
}
