import { ItemView, WorkspaceLeaf, setIcon } from "obsidian";
import type LeavesNavigatorPlugin from "./main";
import { directionMark } from "./modals";

export const VIEW_TYPE_LEAVES_NAVIGATOR = "leaves-navigator-view";

export class LeavesNavigatorView extends ItemView {
	private studyFilter = "";
	private studyListOpen = true;

	constructor(leaf: WorkspaceLeaf, private plugin: LeavesNavigatorPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_LEAVES_NAVIGATOR;
	}

	getDisplayText(): string {
		return "Leaves navigator";
	}

	getIcon(): string {
		return "git-branch";
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	render(): void {
		const root = this.contentEl;
		const scroll = root.querySelector(".leaves-nav-study-list")?.scrollTop ?? 0;
		const hadFocus = root.querySelector(".leaves-nav-filter") === activeDocument.activeElement;
		root.empty();
		root.addClass("leaves-nav");
		this.renderFocus(root.createDiv({ cls: "leaves-nav-group" }));
		this.renderStudy(root.createDiv({ cls: "leaves-nav-group leaves-nav-study" }));
		const list = root.querySelector(".leaves-nav-study-list");
		if (list) list.scrollTop = scroll;
		if (hadFocus) {
			const input = root.querySelector<HTMLInputElement>(".leaves-nav-filter");
			input?.focus();
			input?.setSelectionRange(input.value.length, input.value.length);
		}
	}

	private renderFocus(el: HTMLElement): void {
		const { plugin } = this;

		const branch = plugin.getFocusedBranch();
		const branches = plugin.index.getBranches();

		// Branch picker
		const pickRow = el.createDiv({ cls: "leaves-nav-row" });
		const select = pickRow.createEl("select", { cls: "dropdown leaves-nav-select" });
		select.createEl("option", { text: "— Choose a branch —", value: "" });
		for (const b of branches) {
			const opt = select.createEl("option", { text: b.basename, value: b.path });
			if (branch && b.path === branch.path) opt.selected = true;
		}
		select.addEventListener("change", () => {
			void plugin.setFocusedBranchPath(select.value);
		});
		if (branch) {
			this.iconButton(pickRow, "file-symlink", "Open branch note", (evt) =>
				void plugin.openFile(branch, isNewTab(evt)),
			);
		}

		if (!branch) {
			el.createDiv({
				cls: "leaves-nav-empty",
				text: branches.length
					? "Pick a branch to focus on."
					: "No branch notes found. Check the plugin settings.",
			});
		} else {
			const leaves = plugin.index.getLeaves(branch);
			el.createDiv({ cls: "leaves-nav-meta", text: `${leaves.length} leaves in ${branch.basename}` });
		}

		// Actions
		const actions = el.createDiv({ cls: "leaves-nav-actions" });
		if (branch) this.textButton(actions, "shuffle", "Random leaf", () => void plugin.openRandomLeaf());
		this.textButton(actions, "dices", "Random related", () => void plugin.openRandomRelatedLeaf());

		// Current note
		const current = plugin.currentFile();
		if (!current) return;

		const section = el.createDiv({ cls: "leaves-nav-section" });
		const heading = section.createDiv({ cls: "leaves-nav-heading" });
		heading.createSpan({ text: "Related to " });
		heading.createEl("strong", { text: current.basename });

		const others = plugin.index.branchesOf(current).filter((b) => b.path !== branch?.path);
		if (others.length) {
			const also = section.createDiv({ cls: "leaves-nav-also" });
			also.createSpan({ text: branch ? "Also in: " : "In: " });
			for (const b of others) {
				const chip = also.createEl("a", { cls: "leaves-nav-chip", text: b.basename });
				chip.setAttr("aria-label", `Focus on ${b.basename}`);
				chip.addEventListener("click", () => void plugin.setFocusedBranchPath(b.path));
			}
		}

		const related = plugin.index.related(current, branch);
		if (!related.length) {
			section.createDiv({
				cls: "leaves-nav-empty",
				text: branch ? `No links to other ${branch.basename} leaves.` : "No linked notes.",
			});
			return;
		}
		const list = section.createEl("ul", { cls: "leaves-nav-list" });
		for (const item of related) {
			const li = list.createEl("li", { cls: "leaves-nav-item" });
			li.createSpan({ cls: "leaves-nav-direction", text: directionMark(item) });
			const a = li.createEl("a", { cls: "leaves-nav-link", text: item.file.basename });
			a.addEventListener("click", (evt) => void plugin.openFile(item.file, isNewTab(evt)));
			a.addEventListener("auxclick", (evt) => {
				if (evt.button === 1) void plugin.openFile(item.file, true);
			});
		}
	}

	private renderStudy(el: HTMLElement): void {
		const { plugin } = this;
		const { study, settings } = plugin;
		const branches = plugin.index.getBranches();
		if (!branches.length) return;

		const header = el.createDiv({ cls: "leaves-nav-study-header" });
		header.createDiv({ cls: "leaves-nav-heading leaves-nav-study-title", text: "Study" });
		const startBtn = header.createEl("button", {
			cls: study.active ? "" : "mod-cta",
			text: study.active ? "Stop" : "Start",
		});
		startBtn.addEventListener("click", () => void study.toggle());

		if (study.active) {
			const nav = el.createDiv({ cls: "leaves-nav-row leaves-nav-study-nav" });
			this.iconButton(nav, "chevron-left", "Previous (←)", () => void study.prev());
			nav.createSpan({ cls: "leaves-nav-study-pos", text: `${study.index + 1} / ${study.queue.length}` });
			this.iconButton(nav, "chevron-right", "Next (→)", () => void study.next());
			this.iconButton(nav, "shuffle", "Shuffle queue", () => study.reshuffle());
		}

		// Branch checklist
		const selected = new Set(settings.studyBranches);
		const count = branches.filter((b) => selected.has(b.path)).length;
		const details = el.createEl("details", { cls: "leaves-nav-study-branches" });
		details.open = this.studyListOpen;
		details.addEventListener("toggle", () => (this.studyListOpen = details.open));
		const summary = details.createEl("summary");
		summary.createSpan({ text: `Branches to study (${count} selected)` });

		const tools = details.createDiv({ cls: "leaves-nav-row" });
		const filter = tools.createEl("input", {
			type: "search",
			cls: "leaves-nav-filter",
			attr: { placeholder: "Filter…" },
		});
		filter.value = this.studyFilter;
		filter.addEventListener("input", () => {
			this.studyFilter = filter.value;
			this.render();
		});
		const q = this.studyFilter.trim().toLowerCase();
		const visible = branches.filter((b) => b.basename.toLowerCase().includes(q));
		const link = (text: string, fn: () => void) => {
			const a = tools.createEl("a", { cls: "leaves-nav-study-link", text });
			a.addEventListener("click", fn);
		};
		link("All", () => void plugin.setStudyBranches([...new Set([...settings.studyBranches, ...visible.map((b) => b.path)])]));
		link("None", () => {
			const hide = new Set(visible.map((b) => b.path));
			void plugin.setStudyBranches(settings.studyBranches.filter((p) => !hide.has(p)));
		});

		const list = details.createDiv({ cls: "leaves-nav-study-list" });
		for (const b of visible) {
			const row = list.createEl("label", { cls: "leaves-nav-study-row" });
			const cb = row.createEl("input", { type: "checkbox" });
			cb.checked = selected.has(b.path);
			cb.addEventListener("change", () => {
				const next = new Set(plugin.settings.studyBranches);
				if (cb.checked) next.add(b.path);
				else next.delete(b.path);
				void plugin.setStudyBranches([...next]);
			});
			row.createSpan({ cls: "leaves-nav-study-name", text: b.basename });
			row.createSpan({ cls: "leaves-nav-study-count", text: String(plugin.index.getLeaves(b).length) });
		}

		// Queue
		if (study.active) {
			const queue = el.createEl("details", { cls: "leaves-nav-study-queue" });
			queue.createEl("summary", { text: "Queue" });
			const ol = queue.createEl("ol");
			study.queue.forEach((f, i) => {
				const li = ol.createEl("li", { text: f.basename });
				if (i === study.index) li.addClass("is-current");
				li.addEventListener("click", () => void study.goTo(i));
			});
		}
	}

	private iconButton(parent: HTMLElement, icon: string, label: string, onClick: (evt: MouseEvent) => void): void {
		const btn = parent.createEl("button", { cls: "clickable-icon leaves-nav-icon-btn" });
		setIcon(btn, icon);
		btn.setAttr("aria-label", label);
		btn.addEventListener("click", onClick);
	}

	private textButton(parent: HTMLElement, icon: string, label: string, onClick: () => void): void {
		const btn = parent.createEl("button", { cls: "leaves-nav-btn" });
		setIcon(btn.createSpan({ cls: "leaves-nav-btn-icon" }), icon);
		btn.createSpan({ text: label });
		btn.addEventListener("click", onClick);
	}
}

function isNewTab(evt: MouseEvent): boolean {
	return evt.ctrlKey || evt.metaKey;
}
