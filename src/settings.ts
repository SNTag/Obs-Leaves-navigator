export type StudyOrder = "title" | "branch" | "modified" | "created" | "shuffle";

export interface LeavesNavigatorSettings {
	/** Folder that holds all leaves (the base's `Atlas/Leaves`). Empty = whole vault. */
	leavesRoot: string;
	/** Folder branch notes live in. Empty = anywhere. */
	branchFolder: string;
	/** Frontmatter property that marks a branch note. Empty = no property check. */
	branchProperty: string;
	/** Value `branchProperty` must have (case-insensitive). */
	branchValue: string;
	/** Frontmatter property on a leaf naming its branch(es) directly. Empty = not used. */
	branchField: string;
	/** Comma-separated frontmatter fields whose links attach a leaf to a branch. */
	membershipFields: string;
	/** Count notes that link *to* the current note as related, not just ones it links to. */
	includeBacklinks: boolean;
	/** When the current note has no related leaves in the branch, open a random leaf instead. */
	relatedFallbackToRandom: boolean;
	openInNewTab: boolean;
	/** How many recently opened leaves random picks try to avoid. */
	recentHistorySize: number;
	/** Path of the focused branch note. */
	focusedBranch: string;

	// ── Study mode ───────────────────────────────────────────────────────────
	/** Paths of the branch notes selected for study. */
	studyBranches: string[];
	studyOrder: StudyOrder;
	studyWrap: boolean;
	/** Open study notes in reading view so ←/→ are never taken by the editor. */
	studyReadingView: boolean;
	studyArrowKeys: boolean;
	/** Esc twice switches between reviewing and editing the note. */
	studyDoubleEsc: boolean;
	studyShowBar: boolean;
	/** Put each selected branch note before its leaves. */
	studyIncludeBranchNote: boolean;
}

export const DEFAULT_SETTINGS: LeavesNavigatorSettings = {
	leavesRoot: "Atlas/Leaves",
	branchFolder: "Atlas/Branches",
	branchProperty: "Obs type",
	branchValue: "Branch",
	branchField: "branch",
	membershipFields: "projects, related",
	includeBacklinks: true,
	relatedFallbackToRandom: true,
	openInNewTab: false,
	recentHistorySize: 10,
	focusedBranch: "",

	studyBranches: [],
	studyOrder: "title",
	studyWrap: true,
	studyReadingView: true,
	studyArrowKeys: true,
	studyDoubleEsc: true,
	studyShowBar: true,
	studyIncludeBranchNote: false,
};

export function trimSlashes(path: string): string {
	return path.trim().replace(/^\/+|\/+$/g, "");
}

export function parseFieldList(raw: string): string[] {
	return raw
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
}
