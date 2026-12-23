# Leaves Navigator

An Obsidian plugin for moving around a **branch** (a hub note such as `Atlas/Branches/Finance.md`) by jumping between its **leaves** (the notes that belong to it).

- **Focus a branch.** Pick one from the panel dropdown, the status bar (`🌿 Finance`), or a command.
- **Random leaf.** Opens a random note from the focused branch.
- **Random related leaf.** Opens a random leaf *of the same branch* that the current note is linked to, through any body link, embed, or frontmatter link (`related`, `projects`, …). Backlinks count too, unless you turn them off.
- **Choose related leaf.** The same set of leaves, in a fuzzy picker.
- **Study mode.** Tick one or more branches, then flip through their leaves in order with an on-screen **◀ 3 / 27 ▶** bar, the **← / →** keys, or hotkeys. Useful for review.
- **Linked notes.** A searchable stack of every note that links to the one you're on. Works on any note, no branch needed.

A leaf can belong to several branches. The panel shows the current note's other branches as "Also in: …" chips. Click one to switch focus.

## How your vault is read

### Branches

A **branch** is a note in `Atlas/Branches/` whose frontmatter has `Obs type: Branch`:

```yaml
---
title: Finance
Obs type: Branch
---
```

You can change both the folder and the property in settings. Leave either one empty to skip that check. The settings page shows how many branches the plugin found, which is a quick way to confirm the setup.

### Leaves

Each branch has a matching folder under `Atlas/Leaves/`, named after the branch note. With the default settings, a note is a leaf of `Accounting` if either of these holds:

1. **Folder rule:** it is inside `Atlas/Leaves/Accounting/`, at any depth.
2. **Branch field:** it is anywhere under `Atlas/Leaves/` and its `branch` property names the branch: `branch: "[[Accounting]]"`, `branch: Accounting`, or a list for a leaf in several branches.
3. **Field rule:** it is anywhere under `Atlas/Leaves/` (for example in another branch's folder) and its `projects` or `related` frontmatter points to the `Accounting` branch note. A link (`"[[Atlas/Branches/Accounting|Accounting]]"`) or the plain name (`Accounting`) both work.

Rules 1 and 3 are the same logic as the branch base; rule 2 adds the `branch` property:

```yaml
filters:
  and:
    - or:
        - file.path.startsWith("Atlas/Leaves/" + this.file.name)
        - and:
            - file.path.startsWith("Atlas/Leaves")
            - or:
                - projects.contains(this.file.name)
                - related.contains(this.file.name)
```

The plugin is slightly stricter about the folder rule. It matches the folder `Atlas/Leaves/Accounting/` exactly, so `Atlas/Leaves/Accounting Extras/` is not counted as part of `Accounting`.

A note that satisfies these rules for several branches is a leaf of each of them.

Every property can be written in any of the usual styles: quoted or unquoted links (`[[Accounting]]` without quotes reaches the plugin as a nested list, and that's handled), aliases and paths (`"[[Atlas/Branches/Accounting|Acc]]"`), plain names, or lists. Property names are not case-sensitive.

### Related leaves

Given the current note and the focused branch, a related leaf is any leaf of that branch that:

- the current note links to: body links, embeds (`![[Discount rate#^024d8b]]`), and frontmatter links, or
- links to the current note (backlinks; can be turned off in settings).

The branch note itself and the current note are never offered. In the panel and the picker, `→` means the current note links to the leaf, `←` means the leaf links back, and `↔` means both.

## Using it

### Panel

Run **Open panel**, or click the branch ribbon icon. The panel opens in the right sidebar and shows:

- a dropdown to pick the focused branch, and a button to open the branch note
- the number of leaves in the branch
- **Random leaf** and **Random related** buttons
- the related leaves of the note you're on. Click one to open it; Ctrl/Cmd-click or middle-click opens it in a new tab.
- "Also in: …" chips for the current note's other branches

### Linked notes

Run **Open linked notes panel**, or click the layers ribbon icon. The panel lists every note in the vault that links to the note you're on, and follows you as you move between notes. It uses the same rule as this base filter:

```yaml
filters:
  and:
    - file.hasLink(this.file)
    - file.path != this.file.path
```

Links in the body, embeds and frontmatter links all count. Branch notes are left out: any note whose **Branch property** has the **Branch property value** from settings (`Obs type: Branch` by default), in whatever folder. If no property is set, notes in the branch folder are left out instead.

- **Search** narrows the stack by title, alias, folder or tag (not note text). Words can be in any order. Enter opens the first match.
- Click a card to open it; Ctrl/Cmd-click or middle-click opens it in a new tab.
- **Pin** keeps the current stack while you open notes from it. Without it, the panel moves on to the note you opened.
- **Flip through all** goes through the whole stack with the study controls below (◀ ▶ bar, ← / →, hotkeys), using the study order setting. The panel stays on the original note until you stop. **Stop flipping**, the bar's ✕ and **Study: exit** take you back to that note; **Study: exit and stay on this note** leaves you on the one you reached.

### Study mode

1. In the panel's **Study** section, tick the branches you want to review. Each row shows how many leaves it has; use the filter box and **All** / **None** for long lists. If nothing is ticked, the focused branch is used.
2. Click **Start** (or run **Start/stop studying the selected branches**).
3. Move through the queue with any of:
   - the floating **◀ n / N ▶** bar at the bottom of the window, which also shows the note's branch and has shuffle and stop buttons (large buttons, so it works on mobile);
   - the **← / →** keys;
   - **Study: next note** / **Study: previous note**, which you can bind to any hotkey;
   - the panel's ◀ ▶ buttons, or clicking a note in its **Queue** list.

**To edit a note mid-review,** press **Esc** twice. The note switches to editing with the cursor ready, and ← / → move the cursor as usual. Press **Esc** twice again to go back to reviewing where you left off. The bar's pencil button and the **Study: edit note / back to review** command do the same.

Notes open in reading view by default. ←/→ are ignored while you are typing in the editor or a text box, so reading view lets them always flip notes. Ticking or unticking a branch while studying updates the queue and keeps your place, and opening a queued note any other way moves the position to it. **Study the current note's branches only** narrows the queue to the branches of the note you're on and starts studying.

### Commands

| Command | What it does |
| --- | --- |
| Open panel | Opens the navigator in the right sidebar |
| Choose focused branch | Fuzzy-pick the branch to focus on |
| Focus on the current note's branch | Focuses the current note if it is a branch; otherwise its branch, asking if there are several |
| Open random leaf | Random leaf of the focused branch |
| Open random related leaf | Random leaf linked to or from the current note, within the focused branch |
| Choose related leaf | Pick from those related leaves |
| Open focused branch note | Jump back to the hub note |
| Open linked notes panel | Opens the stack of notes linking to the current note |
| Search notes linked to the current note | Find one note in the stack by name and jump to it |
| Flip through notes linked to the current note | Review the whole stack one note after another |
| Start/stop studying the selected branches | Toggle study mode |
| Study: next note / Study: previous note | Move through the study queue (starts studying if it's off) |
| Study: exit | Stop. When flipping through linked notes, go back to the note you started from; when studying branches, stay where you are |
| Study: exit and stay on this note | Stop and stay on the open note |
| Study: edit note / back to review | Same as pressing Esc twice while studying |
| Study: shuffle queue | Shuffle the remaining queue |
| Study the current note's branches only | Select the current note's branches and start studying |

Assign hotkeys in **Settings → Hotkeys** (search "Leaves Navigator"). The plugin sets no default hotkeys, following Obsidian's plugin guidelines.

**Open random leaf** and **Open focused branch note** open the branch picker first when none is focused. Commands about the current note's links never ask: with no focused branch, the related-leaf commands and the panel's related list cover every note linked to or from the current one, except branch notes.

### Random picks

- A random pick never returns the note you're on.
- It also skips the last few leaves you opened (10 by default) while other choices remain, so repeated presses keep finding new notes.
- If the current note has no related leaves in the branch, **Random related** opens a random leaf instead. You can turn this fallback off.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| Branch folder | `Atlas/Branches` | Folder branch notes live in. Empty means anywhere. |
| Branch property | `Obs type` | Frontmatter property that marks a branch. Empty means no property check. |
| Branch property value | `Branch` | Value the property must have (not case-sensitive). |
| Leaves folder | `Atlas/Leaves` | Root of the leaves. `<folder>/<Branch>/` holds a branch's own leaves. |
| Branch field | `branch` | Property on a leaf naming its branch(es). Empty means not used. |
| Membership fields | `projects, related` | Frontmatter fields that attach a leaf to other branches. |
| Count backlinks as related | on | Leaves linking *to* the current note count as related. |
| Fall back to a random leaf | on | "Random related" opens a random leaf when nothing is related. |
| Open in new tab | off | Open leaves in a new tab instead of the current one. |
| Avoid recent leaves | 10 | How many recently opened leaves random picks skip. |
| Study: order | Title | Title, branch then title, recently modified, recently created, or shuffle. |
| Study: wrap around | on | After the last note, go back to the first. |
| Study: open in reading view | on | So ←/→ always flip notes. |
| Study: arrow keys | on | ←/→ go to the previous/next note while studying. |
| Study: Esc twice to edit | on | Esc twice switches between reviewing and editing the note. |
| Study: floating buttons | on | Show the ◀ ▶ bar while studying. |
| Study: include branch notes | off | Put each selected branch note before its leaves. |

## Install

### Manual

1. Download `main.js`, `manifest.json` and `styles.css`, either from the latest release or from this repository.
2. Copy them into `<vault>/.obsidian/plugins/leaves-navigator/`.
3. Reload Obsidian, then enable **Leaves Navigator** under **Settings → Community plugins**.

### BRAT

Add this repository in [BRAT](https://github.com/TfTHacker/obsidian42-brat).

## Future development

- **Branch leaves outside `Atlas/Leaves/`.** Notes elsewhere in the vault (for example `Efforts/…` or `Atlas/Clippings/…`) whose `projects` or `related` points to a branch could count as leaves of that branch. This would be an optional setting that applies the field rule to the whole vault, while the folder rule stays tied to `Atlas/Leaves/<Branch>/`. It is off for now so the plugin matches the branch base exactly.

## Develop

```bash
npm install
npm run build   # type-check + production bundle → main.js
npm run dev     # watch mode, rebuilds main.js on change
npm test        # unit tests + integration tests against a mock vault
```

Source lives in `src/`, tests in `test/`:

| File | Role |
| --- | --- |
| `main.ts` | Plugin entry: commands, ribbon, status bar, random picking, opening files |
| `branchIndex.ts` | Finds branches, works out which leaves belong to them, and finds related leaves |
| `view.ts` | Sidebar panel |
| `linkedView.ts` | Linked notes panel |
| `study.ts` | Study mode: queue, floating bar, arrow keys |
| `util.ts` | Frontmatter and link parsing helpers |
| `modals.ts` | Branch, related-leaf and linked-note pickers |
| `settings.ts`, `settingsTab.ts` | Settings and their UI |

To release, bump the version in `manifest.json`, `package.json` and `versions.json`, then push a matching tag (e.g. `0.1.1`). The release workflow builds the plugin and attaches `main.js`, `manifest.json` and `styles.css` to a GitHub release.

## License

[MPL-2.0](LICENSE)
