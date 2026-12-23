import { test } from "node:test";
import * as assert from "node:assert/strict";
import { mockApp, TFile } from "obsidian";
import { BranchIndex } from "../src/branchIndex";
import { StudySession } from "../src/study";
import { DEFAULT_SETTINGS, LeavesNavigatorSettings } from "../src/settings";

const B = { "Obs type": "Branch" };
// A vault laid out like Atlas/Branches + Atlas/Leaves, using all three ways a
// leaf can join a branch: its folder, the `branch` field, and projects/related.
const vault: Record<string, Record<string, unknown> | null> = {
	"Atlas/Branches/Biology.md": B,
	"Atlas/Branches/Chemistry.md": B,
	"Atlas/Branches/Physics.md": { "Obs type": "[[Branch]]" },
	"Atlas/Branches/Draft.md": { "Obs type": "Note" }, // not a branch
	"Atlas/Leaves/Biology/Cell.md": null, // folder rule
	"Atlas/Leaves/Biology/deep/Ribosome.md": null, // folder rule, any depth
	"Atlas/Leaves/Lipids.md": { branch: ["[[Biology]]", "[[Chemistry]]"] }, // branch field, two branches
	"Atlas/Leaves/Mito.md": { branch: [["Biology"]] }, // unquoted branch: [[Biology]]
	"Atlas/Leaves/Bonds.md": { Branch: "Chemistry" }, // property case ignored, plain name
	"Atlas/Leaves/Entropy.md": { related: "[[Atlas/Branches/Physics|Physics]]" }, // field rule
	"Atlas/Leaves/Quarks.md": { projects: ["[[Physics]]"] },
	"Atlas/Leaves/Loose.md": { tags: ["x"] },
	"Inbox/Elsewhere.md": { branch: "[[Biology]]" }, // outside Atlas/Leaves
};

(globalThis as any).document = (globalThis as any).activeDocument = { querySelector: () => null };

function setup(over: Partial<LeavesNavigatorSettings> = {}) {
	const app = mockApp(vault) as any;
	const settings: LeavesNavigatorSettings = {
		...DEFAULT_SETTINGS,
		studyShowBar: false,
		...over,
	};
	const opened: { path: string; mode?: string }[] = [];
	let current: TFile | null = null;
	const plugin: any = {
		app,
		settings,
		opened,
		refresh() {},
		activateView: async () => {},
		saveSettings: async () => plugin.index.invalidate(),
		getFocusedBranch: () => app.vault.getAbstractFileByPath(settings.focusedBranch),
		currentFile: () => current,
		noteView: () => null,
		openFile: async (f: TFile, _newTab: boolean, mode?: string) => {
			current = f;
			opened.push({ path: f.path, mode });
		},
	};
	plugin.index = new BranchIndex(app, () => settings);
	plugin.study = new StudySession(plugin);
	const file = (p: string) => app.vault.getAbstractFileByPath(p) as TFile;
	return { plugin, index: plugin.index as BranchIndex, study: plugin.study as StudySession, file, opened };
}

const names = (fs: TFile[]) => fs.map((f) => f.basename);

test("branches: Atlas/Branches notes marked Obs type: Branch", () => {
	const { index } = setup();
	assert.deepEqual(names(index.getBranches()), ["Biology", "Chemistry", "Physics"]);
});

test("leaves: folder rule, branch field and projects/related all count", () => {
	const { index, file } = setup();
	const leaves = (b: string) => names(index.getLeaves(file(`Atlas/Branches/${b}.md`)));
	assert.deepEqual(leaves("Biology"), ["Cell", "Lipids", "Mito", "Ribosome"]);
	assert.deepEqual(leaves("Chemistry"), ["Bonds", "Lipids"]);
	assert.deepEqual(leaves("Physics"), ["Entropy", "Quarks"]);
	assert.deepEqual(names(index.branchesOf(file("Atlas/Leaves/Lipids.md"))), ["Biology", "Chemistry"]);
	assert.deepEqual(index.branchesOf(file("Inbox/Elsewhere.md")), []);
	assert.deepEqual(index.branchesOf(file("Atlas/Leaves/Loose.md")), []);
});

test("branch field can be switched off", () => {
	const { index, file } = setup({ branchField: "" });
	assert.deepEqual(names(index.getLeaves(file("Atlas/Branches/Chemistry.md"))), []);
	assert.deepEqual(names(index.getLeaves(file("Atlas/Branches/Biology.md"))), ["Cell", "Ribosome"]);
});

test("study: flips through only the selected branches, in reading view", async () => {
	const { study, opened } = setup({
		studyBranches: ["Atlas/Branches/Chemistry.md", "Atlas/Branches/Physics.md"],
	});
	await study.start();
	assert.deepEqual(names(study.queue), ["Bonds", "Entropy", "Lipids", "Quarks"]);
	assert.deepEqual(opened.at(-1), { path: "Atlas/Leaves/Bonds.md", mode: "preview" });
	await study.next();
	await study.next();
	assert.equal(opened.at(-1)?.path, "Atlas/Leaves/Lipids.md");
	await study.prev();
	assert.equal(study.current?.basename, "Entropy");
	await study.prev();
	await study.prev(); // wraps around
	assert.equal(study.current?.basename, "Quarks");
});

test("study: falls back to the focused branch when nothing is ticked", async () => {
	const { study, plugin } = setup({ focusedBranch: "Atlas/Branches/Physics.md", studyBranches: [] });
	await study.start();
	assert.deepEqual(plugin.settings.studyBranches, ["Atlas/Branches/Physics.md"]);
	assert.deepEqual(names(study.queue), ["Entropy", "Quarks"]);
});

test("study: arrow keys flip notes, but not while typing or with modifiers", async () => {
	const { study } = setup({ studyBranches: ["Atlas/Branches/Biology.md"] });
	await study.start();
	const tick = () => new Promise((r) => setTimeout(r));
	const key = async (k: string, extra: Record<string, unknown> = {}) => {
		study.onKeydown({ key: k, target: null, preventDefault() {}, stopPropagation() {}, ...extra } as any);
		await tick();
	};
	await key("ArrowRight");
	assert.equal(study.current?.basename, "Lipids");
	await key("ArrowLeft");
	assert.equal(study.current?.basename, "Cell");
	await key("ArrowRight", { shiftKey: true });
	assert.equal(study.current?.basename, "Cell");
	await key("ArrowRight", { target: { closest: () => ({}), isContentEditable: true } }); // editor
	assert.equal(study.current?.basename, "Cell");
	await key("ArrowRight", { target: { closest: () => null, isContentEditable: false, ownerDocument: { querySelector: () => null } } });
	assert.equal(study.current?.basename, "Lipids");
});

test("study: branch order with branch notes, and selection changes keep your place", async () => {
	const { study, plugin } = setup({
		studyBranches: ["Atlas/Branches/Chemistry.md", "Atlas/Branches/Biology.md"],
		studyOrder: "branch",
		studyIncludeBranchNote: true,
	});
	await study.start();
	assert.deepEqual(names(study.queue), ["Biology", "Cell", "Lipids", "Mito", "Ribosome", "Chemistry", "Bonds"]);
	await study.goTo(6); // Bonds
	plugin.settings.studyBranches = ["Atlas/Branches/Chemistry.md"];
	await study.rebuild();
	assert.deepEqual(names(study.queue), ["Chemistry", "Bonds", "Lipids"]);
	assert.equal(study.current?.basename, "Bonds");
});

const HUB = "Atlas/Leaves/Loose.md";
function setupLinked(over: Partial<LeavesNavigatorSettings> = {}) {
	const ctx = setup(over);
	ctx.plugin.app.metadataCache.resolvedLinks = {
		[HUB]: { [HUB]: 1, "Atlas/Leaves/Mito.md": 1 }, // self-link and an outgoing link: neither counts
		"Inbox/Elsewhere.md": { [HUB]: 2 }, // outside Atlas/Leaves
		"Atlas/Leaves/Bonds.md": { [HUB]: 1 },
		"Atlas/Leaves/Biology/Cell.md": { "Atlas/Leaves/Mito.md": 1 },
	};
	return ctx;
}

test("linked notes: every note linking here, anywhere in the vault, except itself", () => {
	const { index, file } = setupLinked();
	assert.deepEqual(names(index.linkedTo(file(HUB))), ["Bonds", "Elsewhere"]);
	assert.deepEqual(names(index.linkedTo(file("Atlas/Leaves/Quarks.md"))), []);
});

test("linked notes: flipping keeps the original stack, then goes back to branches", async () => {
	const { study, plugin, file } = setupLinked({ studyBranches: ["Atlas/Branches/Physics.md"], studyOrder: "branch" });
	await study.startLinked(file(HUB));
	assert.deepEqual(names(study.queue), ["Bonds", "Elsewhere"]);
	await study.next();
	await study.rebuild(false);
	assert.equal(study.current?.basename, "Elsewhere");
	assert.equal(study.hub?.path, HUB);

	plugin.app.metadataCache.resolvedLinks = {}; // all links removed
	await study.rebuild(false);
	assert.equal(study.active, false);
	assert.equal(study.hub, null);

	await study.startLinked(file(HUB)); // nothing to flip through
	assert.equal(study.active, false);
	await study.start();
	assert.deepEqual(names(study.queue), ["Entropy", "Quarks"]);
});

test("related: no branch means linked notes anywhere; a branch narrows them", () => {
	const { index, file } = setupLinked();
	const related = (b: TFile | null) => names(index.related(file(HUB), b).map((r) => r.file));
	assert.deepEqual(related(null), ["Bonds", "Elsewhere", "Mito"]);
	assert.deepEqual(related(file("Atlas/Branches/Biology.md")), ["Mito"]);
});

test("study: Esc twice edits the note, twice again goes back to reviewing", async () => {
	const { study, plugin, file, opened } = setupLinked();
	await study.startLinked(file(HUB));
	let mode = "preview";
	const view = { file: study.current, getMode: () => mode };
	plugin.noteView = () => view;
	plugin.setNoteMode = async (_v: unknown, m: string) => void (mode = m);
	const key = async (k: string, extra: Record<string, unknown> = {}) => {
		study.onKeydown({ key: k, target: null, preventDefault() {}, stopPropagation() {}, ...extra } as any);
		await new Promise((r) => setTimeout(r));
	};
	await key("Escape");
	assert.equal(mode, "preview");
	await key("Escape");
	assert.equal(mode, "source");
	await key("Escape");
	await key("a"); // another key in between
	await key("Escape");
	assert.equal(mode, "source");
	await key("Escape");
	assert.equal(mode, "preview");

	// Editing some other note: going back reopens the queued one.
	mode = "source";
	view.file = file("Atlas/Leaves/Quarks.md");
	await key("Escape");
	await key("Escape");
	assert.deepEqual(opened.at(-1), { path: "Atlas/Leaves/Bonds.md", mode: "preview" });

	plugin.settings.studyDoubleEsc = false;
	const before = opened.length;
	await key("Escape");
	await key("Escape");
	assert.equal(opened.length, before);
});

test("study: editing a note doesn't reorder a recently-modified queue", async () => {
	const { study, file } = setupLinked({ studyOrder: "modified" });
	file("Atlas/Leaves/Bonds.md").stat.mtime = 2;
	await study.startLinked(file(HUB));
	await study.next();
	file("Inbox/Elsewhere.md").stat.mtime = 9;
	await study.rebuild(false);
	assert.deepEqual(names(study.queue), ["Bonds", "Elsewhere"]);
	assert.equal(study.index, 1);
});

test("linked notes: branch notes are left out, using the property and value from settings", () => {
	const links = {
		"Atlas/Branches/Biology.md": { [HUB]: 1 }, // Obs type: Branch
		"Atlas/Branches/Physics.md": { [HUB]: 1 }, // Obs type: [[Branch]]
		"Atlas/Branches/Draft.md": { [HUB]: 1 }, // in the folder, but not a branch
		"Atlas/Leaves/Bonds.md": { [HUB]: 1 },
	};
	const check = (over: Partial<LeavesNavigatorSettings>, expected: string[]) => {
		const { index, plugin, file } = setup(over);
		plugin.app.metadataCache.resolvedLinks = links;
		assert.deepEqual(names(index.linkedTo(file(HUB))), expected);
		assert.deepEqual(names(index.related(file(HUB), null).map((r) => r.file)), expected);
	};
	check({}, ["Bonds", "Draft"]);
	check({ branchFolder: "Somewhere/Else" }, ["Bonds", "Draft"]); // the property decides, not the folder
	check({ branchValue: "Note" }, ["Biology", "Bonds", "Physics"]);
	check({ branchProperty: "" }, ["Bonds"]); // no property: the folder decides
	check({ branchProperty: "", branchFolder: "" }, ["Biology", "Bonds", "Draft", "Physics"]);
});

test("branch value can be a path, as in Obs type: Atlas/Branch", () => {
	const { index, plugin, file } = setup({ branchValue: "Atlas/Branch", branchFolder: "Atlas/Branches/" });
	const real = plugin.app.metadataCache.getFileCache;
	plugin.app.metadataCache.getFileCache = (f: TFile) =>
		f.basename === "Biology" ? { frontmatter: { "Obs type": "Atlas/Branch" } } : real(f);
	plugin.app.metadataCache.resolvedLinks = {
		"Atlas/Branches/Biology.md": { [HUB]: 1 },
		"Atlas/Leaves/Bonds.md": { [HUB]: 1 },
	};
	assert.deepEqual(names(index.getBranches()), ["Biology"]);
	assert.deepEqual(names(index.linkedTo(file(HUB))), ["Bonds"]);
});

test("exit returns to the original note as it was open; exit-here and branch study stay put", async () => {
	const { study, plugin, file, opened } = setupLinked({ studyBranches: ["Atlas/Branches/Physics.md"] });
	plugin.noteView = () => ({ file: file(HUB), getMode: () => "source" });
	await study.startLinked(file(HUB));
	await study.next();
	await study.exit();
	assert.equal(study.active, false);
	assert.deepEqual(opened.at(-1), { path: HUB, mode: "source" });

	await study.startLinked(file(HUB));
	study.stop();
	assert.equal(opened.at(-1)?.path, "Atlas/Leaves/Bonds.md");

	await study.start();
	await study.exit();
	assert.equal(opened.at(-1)?.path, "Atlas/Leaves/Entropy.md");
});
