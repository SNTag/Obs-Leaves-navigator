import { Notice, TFile, setIcon } from "obsidian";
import type LeavesNavigatorPlugin from "./main";
import { DoublePress, shuffled, step } from "./util";

/**
 * Study mode: an ordered queue of leaves from the selected branches, flipped
 * through with the floating ◀ ▶ bar, ←/→, or commands (hotkey-assignable).
 */
export class StudySession {
	active = false;
	queue: TFile[] = [];
	index = -1;
	/** Set when flipping through the notes linked to this one instead of the selected branches. */
	hub: TFile | null = null;
	/** How the hub was open before we started, to put it back the same way. */
	private hubMode: "preview" | "source" | undefined;
	private barEl: HTMLElement | null = null;
	/** Set while we open a file ourselves, so file-open doesn't fight us. */
	private navigating = false;
	private escape = new DoublePress(500);

	constructor(private plugin: LeavesNavigatorPlugin) {}

	get current(): TFile | null {
		return this.queue[this.index] ?? null;
	}

	/** Selected branch notes that still exist and still count as branches. */
	selectedBranches(): TFile[] {
		const wanted = new Set(this.plugin.settings.studyBranches);
		return this.plugin.index.getBranches().filter((b) => wanted.has(b.path));
	}

	/** Flip through the notes that link to `hub`. */
	async startLinked(hub: TFile): Promise<void> {
		if (!this.plugin.index.linkedTo(hub).length) {
			new Notice(`Leaves navigator: no notes link to ${hub.basename}.`);
			return;
		}
		this.hub = hub;
		const view = this.plugin.noteView(hub);
		this.hubMode = view?.file?.path === hub.path ? view.getMode() : undefined;
		await this.begin();
	}

	async start(): Promise<void> {
		this.hub = null;
		// Nothing ticked yet: fall back to the focused branch.
		if (!this.selectedBranches().length) {
			const focused = this.plugin.getFocusedBranch();
			if (!focused) {
				new Notice("Leaves navigator: tick at least one branch to study.");
				void this.plugin.activateView();
				return;
			}
			this.plugin.settings.studyBranches = [focused.path];
			await this.plugin.saveSettings();
		}
		await this.begin();
	}

	private async begin(): Promise<void> {
		this.queue = this.buildQueue();
		if (!this.queue.length) {
			new Notice("Leaves navigator: the selected branches have no leaves.");
			return;
		}
		this.active = true;
		// Start at the open note if it's in the queue; otherwise at the top.
		const open = this.plugin.currentFile();
		const at = open ? this.queue.findIndex((f) => f.path === open.path) : -1;
		this.index = at >= 0 ? at : 0;
		await this.openCurrent();
		new Notice(`Studying ${this.queue.length} notes. Use ◀ ▶ or ←/→.`);
		this.changed();
	}

	/** Stop, and when flipping through linked notes, return to the note they link to. */
	async exit(): Promise<void> {
		const { hub, hubMode } = this;
		this.stop();
		if (!hub || this.plugin.currentFile()?.path === hub.path) return;
		if (!this.plugin.app.vault.getAbstractFileByPath(hub.path)) return; // deleted meanwhile
		await this.plugin.openFile(hub, false, hubMode);
	}

	/** Stop and stay on the open note. */
	stop(): void {
		if (!this.active) return;
		this.active = false;
		this.hub = null;
		this.queue = [];
		this.index = -1;
		this.changed();
	}

	async toggle(): Promise<void> {
		if (this.active) await this.exit();
		else await this.start();
	}

	/**
	 * Rebuild after the selection or vault changed, keeping the current note if
	 * possible. `navigate` = open another note if the current one dropped out.
	 */
	async rebuild(navigate = true): Promise<void> {
		if (!this.active) return;
		const keep = this.current;
		const order = this.plugin.settings.studyOrder;
		// Keep an existing shuffle stable: only re-sort the membership. Likewise
		// "recently modified" when a note is edited mid-study, or it would jump to
		// the front of the queue and lose your place.
		const fresh = this.buildQueue();
		if (order === "shuffle" || (order === "modified" && !navigate)) {
			const freshPaths = new Set(fresh.map((f) => f.path));
			const kept = this.queue.filter((f) => freshPaths.has(f.path));
			const keptPaths = new Set(kept.map((f) => f.path));
			this.queue = [...kept, ...fresh.filter((f) => !keptPaths.has(f.path))];
		} else {
			this.queue = fresh;
		}
		if (!this.queue.length) {
			const hub = this.hub;
			this.stop();
			new Notice(
				hub
					? `Leaves navigator: no notes link to ${hub.basename} any more.`
					: "Leaves navigator: no leaves left in the selected branches.",
			);
			return;
		}
		const at = keep ? this.queue.findIndex((f) => f.path === keep.path) : -1;
		this.index = at >= 0 ? at : Math.min(Math.max(this.index, 0), this.queue.length - 1);
		if (at < 0 && navigate) await this.openCurrent();
		this.changed();
	}

	reshuffle(): void {
		if (!this.active) return;
		const keep = this.current;
		this.queue = shuffled(this.queue);
		// Put the current note first so the next press shows something new.
		if (keep) this.queue = [keep, ...this.queue.filter((f) => f !== keep)];
		this.index = 0;
		this.changed();
		new Notice("Study queue shuffled.");
	}

	async next(): Promise<void> {
		await this.move(1);
	}

	async prev(): Promise<void> {
		await this.move(-1);
	}

	async goTo(i: number): Promise<void> {
		if (!this.active || i < 0 || i >= this.queue.length) return;
		this.index = i;
		await this.openCurrent();
		this.changed();
	}

	private async move(delta: number): Promise<void> {
		if (!this.active) {
			await this.start();
			return;
		}
		const n = step(this.index, delta, this.queue.length, this.plugin.settings.studyWrap);
		if (n === this.index) {
			new Notice(delta > 0 ? "Last note in the study queue." : "First note in the study queue.");
			return;
		}
		this.index = n;
		await this.openCurrent();
		this.changed();
	}

	/** Reading → edit the note in front; editing → back to reviewing the queued note. */
	async toggleEdit(): Promise<void> {
		if (!this.active) return;
		const view = this.plugin.noteView(this.current);
		if (view?.getMode() === "preview") {
			await this.plugin.setNoteMode(view, "source");
		} else if (view && view.file?.path === this.current?.path) {
			await this.plugin.setNoteMode(view, "preview");
		} else {
			await this.openCurrent("preview"); // wandered off to another note
		}
	}

	private async openCurrent(
		mode: "preview" | undefined = this.plugin.settings.studyReadingView ? "preview" : undefined,
	): Promise<void> {
		const file = this.current;
		if (!file) return;
		this.navigating = true;
		try {
			await this.plugin.openFile(file, false, mode);
		} finally {
			this.navigating = false;
		}
	}

	/** Keep the position in sync when a queued note is opened some other way. */
	onFileOpen(file: TFile | null): void {
		if (!this.active || this.navigating || !file) return;
		const i = this.queue.findIndex((f) => f.path === file.path);
		if (i >= 0 && i !== this.index) {
			this.index = i;
			this.changed();
		}
	}

	onKeydown(evt: KeyboardEvent): void {
		if (!this.active) return;
		if (evt.key === "Escape") {
			this.onEscape(evt);
			return;
		}
		this.escape.reset();
		if (!this.plugin.settings.studyArrowKeys) return;
		if (evt.key !== "ArrowLeft" && evt.key !== "ArrowRight") return;
		if (evt.ctrlKey || evt.metaKey || evt.altKey || evt.shiftKey) return;
		if (isTyping(evt.target)) return;
		const doc = (evt.target as Node | null)?.ownerDocument ?? activeDocument;
		if (doc.querySelector(".modal-container")) return;
		evt.preventDefault();
		evt.stopPropagation();
		void (evt.key === "ArrowLeft" ? this.prev() : this.next());
	}

	private onEscape(evt: KeyboardEvent): void {
		if (!this.plugin.settings.studyDoubleEsc || evt.repeat || evt.isComposing) return;
		const target = evt.target as HTMLElement | null;
		const doc = target?.ownerDocument ?? activeDocument;
		// Esc that closes a dialog, menu or link suggestions, or that is pressed
		// in a text box outside the note, isn't meant for us.
		if (
			evt.ctrlKey || evt.metaKey || evt.altKey || evt.shiftKey ||
			doc.querySelector(".modal-container, .suggestion-container, .menu") ||
			(isTyping(target) && !target?.closest("[data-type='markdown']"))
		) {
			this.escape.reset();
			return;
		}
		if (!this.escape.press(Date.now())) return;
		evt.preventDefault();
		evt.stopPropagation();
		void this.toggleEdit();
	}

	buildQueue(): TFile[] {
		const s = this.plugin.settings;
		const index = this.plugin.index;
		// "Branch, then title" has no branches to go by here, so it means title.
		if (this.hub) return this.sorted(index.linkedTo(this.hub));

		const branches = this.selectedBranches(); // already sorted by name
		const seen = new Set<string>();
		const dedupe = (files: TFile[]) =>
			files.filter((f) => (seen.has(f.path) ? false : (seen.add(f.path), true)));

		if (s.studyOrder === "branch") {
			return dedupe(
				branches.flatMap((b) => [...(s.studyIncludeBranchNote ? [b] : []), ...index.getLeaves(b)]),
			);
		}

		const head = s.studyIncludeBranchNote ? dedupe(branches) : [];
		return [...head, ...this.sorted(dedupe(branches.flatMap((b) => index.getLeaves(b))))];
	}

	private sorted(files: TFile[]): TFile[] {
		switch (this.plugin.settings.studyOrder) {
			case "modified":
				return files.sort((a, b) => b.stat.mtime - a.stat.mtime);
			case "created":
				return files.sort((a, b) => b.stat.ctime - a.stat.ctime);
			case "shuffle":
				return shuffled(files);
			default:
				return files.sort((a, b) => a.basename.localeCompare(b.basename, undefined, { numeric: true }));
		}
	}

	private changed(): void {
		this.renderBar();
		this.plugin.refresh();
	}

	/** Floating ◀ n / N ▶ bar at the bottom of the window. */
	renderBar(): void {
		if (!this.active || !this.plugin.settings.studyShowBar) {
			this.barEl?.remove();
			this.barEl = null;
			return;
		}
		if (!this.barEl) this.barEl = document.body.createDiv({ cls: "leaves-nav-bar" });
		const bar = this.barEl;
		bar.empty();

		const button = (icon: string, label: string, onClick: () => void, cls = "") => {
			const b = bar.createEl("button", { cls: `clickable-icon leaves-nav-bar-btn ${cls}` });
			b.setAttr("aria-label", label);
			setIcon(b, icon);
			b.addEventListener("click", (e) => {
				e.preventDefault();
				onClick();
			});
		};

		button("chevron-left", "Previous (←)", () => void this.prev(), "is-big");
		const info = bar.createDiv({ cls: "leaves-nav-bar-info" });
		info.createDiv({ cls: "leaves-nav-bar-pos", text: `${this.index + 1} / ${this.queue.length}` });
		const file = this.current;
		if (file) {
			info.createDiv({ cls: "leaves-nav-bar-title", text: file.basename });
			const selected = new Set(this.plugin.settings.studyBranches);
			const names = this.hub
				? [`Linked to ${this.hub.basename}`]
				: this.plugin.index
						.branchesOf(file)
						.filter((b) => selected.has(b.path))
						.map((b) => b.basename);
			if (names.length) info.createDiv({ cls: "leaves-nav-bar-branch", text: names.join(", ") });
		}
		button("chevron-right", "Next (→)", () => void this.next(), "is-big");
		button("pencil", "Edit / back to review (Esc twice)", () => void this.toggleEdit());
		button("shuffle", "Shuffle queue", () => this.reshuffle());
		button("x", this.hub ? `Exit to ${this.hub.basename}` : "Stop studying", () => void this.exit());
	}

	destroy(): void {
		this.barEl?.remove();
		this.barEl = null;
	}
}

function isTyping(target: EventTarget | null): boolean {
	// Duck-typed: `instanceof HTMLElement` fails for pop-out windows.
	const el = target as HTMLElement | null;
	if (!el || typeof el.closest !== "function") return false;
	if (el.isContentEditable) return true;
	return !!el.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']");
}
