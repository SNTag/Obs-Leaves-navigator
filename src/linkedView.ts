import { ItemView, TFile, WorkspaceLeaf, getAllTags, setIcon } from "obsidian";
import type LeavesNavigatorPlugin from "./main";
import { flattenValues, getProperty, matchesQuery } from "./util";

export const VIEW_TYPE_LINKED_NOTES = "leaves-navigator-linked-view";

/**
 * The stack of notes linking to the current note, with a search box.
 * Needs no branches: any note can be the hub.
 */
export class LinkedNotesView extends ItemView {
	private query = "";
	private pinned: TFile | null = null;
	private shownHub = "";

	constructor(leaf: WorkspaceLeaf, private plugin: LeavesNavigatorPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_LINKED_NOTES;
	}

	getDisplayText(): string {
		return "Linked notes";
	}

	getIcon(): string {
		return "layers";
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	/** The stack being flipped through, else the pinned note, else the current note. */
	private hub(): TFile | null {
		if (this.pinned && !this.app.vault.getAbstractFileByPath(this.pinned.path)) this.pinned = null;
		return this.plugin.study.hub ?? this.pinned ?? this.plugin.currentFile();
	}

	render(): void {
		const { plugin } = this;
		const { study } = plugin;
		const root = this.contentEl;
		const hub = this.hub();
		const sameHub = (hub?.path ?? "") === this.shownHub;
		if (!sameHub) {
			this.shownHub = hub?.path ?? "";
			this.query = "";
		}

		// Re-rendering must not disturb someone who is typing or scrolling.
		const oldInput = root.querySelector<HTMLInputElement>(".leaves-nav-filter");
		const caret =
			oldInput && oldInput === oldInput.ownerDocument.activeElement
				? ([oldInput.selectionStart, oldInput.selectionEnd] as const)
				: null;
		const scroll = sameHub ? root.scrollTop : 0;

		root.empty();
		root.addClass("leaves-nav");
		if (!hub) {
			root.createDiv({ cls: "leaves-nav-empty", text: "Open a note to see the notes that link to it." });
			return;
		}

		const flipping = study.hub !== null;
		const files = flipping ? study.queue : plugin.index.linkedTo(hub);

		const header = root.createDiv({ cls: "leaves-nav-row" });
		const heading = header.createDiv({ cls: "leaves-nav-heading leaves-nav-stack-title" });
		heading.createSpan({ text: "Linked to " });
		const hubLink = heading.createEl("a", { cls: "leaves-nav-link", text: hub.basename });
		hubLink.setAttr("aria-label", `Open ${hub.path}`);
		hubLink.addEventListener("click", (evt) => void plugin.openFile(hub, evt.ctrlKey || evt.metaKey || undefined));
		if (!flipping) {
			const isPinned = this.pinned !== null;
			const pin = header.createEl("button", { cls: "clickable-icon" });
			pin.toggleClass("is-active", isPinned);
			pin.setAttr("aria-label", isPinned ? "Unpin: follow the current note" : "Pin: keep this stack");
			setIcon(pin, isPinned ? "pin-off" : "pin");
			pin.addEventListener("click", () => {
				this.pinned = isPinned ? null : hub;
				this.render();
			});
		}

		if (!files.length) {
			root.createDiv({ cls: "leaves-nav-empty", text: "No notes link here." });
			return;
		}

		const flip = root.createEl("button", { cls: flipping ? "" : "mod-cta" });
		flip.setText(flipping ? "Stop flipping" : `Flip through all ${files.length}`);
		flip.addEventListener("click", () => {
			if (flipping) void study.exit();
			else void study.startLinked(hub);
		});

		const input = root.createEl("input", {
			type: "search",
			cls: "leaves-nav-filter leaves-nav-stack-search",
			attr: { placeholder: "Search title, alias, folder or #tag…" },
		});
		input.value = this.query;
		const count = root.createDiv({ cls: "leaves-nav-meta" });
		const list = root.createDiv({ cls: "leaves-nav-stack" });

		const entries = files.map((file) => ({ file, text: this.searchText(file) }));
		const total = `${files.length} note${files.length === 1 ? "" : "s"}`;
		let shown = files;
		const fill = () => {
			shown = entries.filter((e) => matchesQuery(e.text, this.query)).map((e) => e.file);
			count.setText(this.query.trim() ? `${shown.length} of ${total}` : total);
			list.empty();
			if (!shown.length) list.createDiv({ cls: "leaves-nav-empty", text: "No matches." });
			for (const file of shown) this.renderCard(list, file);
		};
		fill();
		input.addEventListener("input", () => {
			this.query = input.value;
			fill();
		});
		input.addEventListener("keydown", (evt) => {
			if (evt.key !== "Enter" || evt.isComposing || !shown.length) return;
			evt.preventDefault();
			void plugin.openFile(shown[0], evt.ctrlKey || evt.metaKey || undefined);
		});

		if (caret) {
			input.focus({ preventScroll: true });
			input.setSelectionRange(caret[0], caret[1]);
		}
		root.scrollTop = scroll;
	}

	private renderCard(list: HTMLElement, file: TFile): void {
		const { plugin } = this;
		const card = list.createDiv({ cls: "leaves-nav-card" });
		card.toggleClass("is-current", plugin.currentFile()?.path === file.path);
		card.createDiv({ cls: "leaves-nav-card-title", text: file.basename });
		const folder = file.parent?.path;
		if (folder && folder !== "/") card.createDiv({ cls: "leaves-nav-card-path", text: folder });
		card.addEventListener("click", (evt) => void plugin.openFile(file, evt.ctrlKey || evt.metaKey || undefined));
		card.addEventListener("auxclick", (evt) => {
			if (evt.button === 1) void plugin.openFile(file, true);
		});
	}

	private searchText(file: TFile): string {
		const cache = this.app.metadataCache.getFileCache(file);
		const fm = cache?.frontmatter;
		return [
			file.path,
			...flattenValues(getProperty(fm, "title")),
			...flattenValues(getProperty(fm, "aliases")),
			...flattenValues(getProperty(fm, "alias")),
			...((cache && getAllTags(cache)) ?? []),
		].join("\n");
	}
}
