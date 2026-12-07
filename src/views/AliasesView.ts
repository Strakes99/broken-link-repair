// Panel lateral "Aliases": aliases de la nota activa, de su propiedad y de los enlaces que la apuntan.
import { debounce, ItemView, setIcon, TFile, WorkspaceLeaf } from "obsidian";
import { missingAliases } from "../aliases/entries";
import { aliasEntriesFor } from "../aliases/vault";
import type BrokenLinkRepairPlugin from "../main";
import { addAliasesAndNotify, renderAliasEntry } from "./aliasList";

export const ALIASES_VIEW = "broken-link-repair-aliases";
export const ALIASES_ICON = "at-sign";

export class AliasesView extends ItemView {
  /** Nota cuyos aliases se muestran: la última nota activa. */
  private file: TFile | null = null;
  /** Aliases con las menciones desplegadas. Se vacía al cambiar de nota. */
  private expanded = new Set<string>();

  constructor(leaf: WorkspaceLeaf, private readonly plugin: BrokenLinkRepairPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return ALIASES_VIEW;
  }

  getDisplayText(): string {
    return "Aliases";
  }

  getIcon(): string {
    return ALIASES_ICON;
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("blr-aliases");
    const refresh = debounce(() => this.render(), 300, true);
    this.registerEvent(this.app.workspace.on("file-open", (file) => this.setFile(file)));
    this.registerEvent(this.app.metadataCache.on("resolved", refresh));
    this.registerEvent(this.app.metadataCache.on("changed", (file) => {
      if (file === this.file) refresh();
    }));
    this.setFile(this.app.workspace.getActiveFile());
  }

  async onClose(): Promise<void> {
    this.contentEl.empty();
  }

  /** Al enfocar una pestaña que no es una nota, el panel sigue mostrando la última nota. */
  private setFile(file: TFile | null): void {
    if (file && file.extension === "md" && file !== this.file) {
      this.file = file;
      this.expanded.clear();
    }
    this.render();
  }

  private render(): void {
    const root = this.contentEl;
    root.empty();

    const header = root.createDiv("blr-aliases-header");
    const title = header.createDiv("blr-aliases-title");
    const actions = header.createDiv("blr-aliases-actions");
    const openAll = actions.createDiv({ cls: "clickable-icon", attr: { "aria-label": "Open all aliases" } });
    setIcon(openAll, "list");
    openAll.addEventListener("click", () => void this.plugin.openAllAliases());

    const file = this.file;
    if (!file || !this.app.vault.getFileByPath(file.path)) {
      this.file = null;
      root.createDiv({ cls: "pane-empty", text: "Open a note to see its aliases." });
      return;
    }
    title.setText(file.basename);

    const entries = aliasEntriesFor(this.app, file);
    const missing = missingAliases(entries);
    const onChange = () => this.render();
    if (missing.length) {
      const addAll = actions.createEl("button", {
        cls: "blr-row-button",
        text: `Add all (${missing.length})`,
        attr: { "aria-label": "Add every alias used in links to the aliases property" },
      });
      actions.prepend(addAll);
      addAll.addEventListener("click", () => {
        void addAliasesAndNotify(this.app, file, missing.map((entry) => entry.label)).then(onChange);
      });
    }

    if (!entries.length) {
      root.createDiv({ cls: "pane-empty", text: "No aliases yet." });
      return;
    }
    const list = root.createDiv("blr-aliases-list");
    for (const entry of entries) {
      renderAliasEntry(this.app, list, file, entry, { openInNewTab: false, expanded: this.expanded, onChange });
    }
  }
}
