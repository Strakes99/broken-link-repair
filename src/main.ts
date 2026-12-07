import { Events, Plugin } from "obsidian";
import {
  addIgnored, countIgnored, IgnoredPairs, isIgnored, readIgnored, readIgnoredTargets, removeIgnored, renameIgnored,
} from "./ignored";
import { ProviderRegistry } from "./providers/registry";
import { API_READY_EVENT, API_REQUEST_EVENT, BrokenLinkRepairApi } from "./providers/types";
import { BrokenLinkRepairSettingTab } from "./settings";
import { ALIASES_VIEW, AliasesView } from "./views/AliasesView";
import { ALL_ALIASES_VIEW, AllAliasesView } from "./views/AllAliasesView";
import { BROKEN_LINKS_ICON, BROKEN_LINKS_VIEW, BrokenLinksView } from "./views/BrokenLinksView";

interface StoredData {
  ignored?: unknown;
  ignoredTargets?: unknown;
  showAliasesPanel?: unknown;
}

export default class BrokenLinkRepairPlugin extends Plugin {
  /** Fuentes extra de enlaces rotos que registran otros plugins. */
  readonly providers = new ProviderRegistry();
  /** Ajuste: mostrar el panel "Aliases" en la barra lateral derecha. */
  showAliasesPanel = true;
  /** Parejas de destino roto y nota sugerida que el usuario descartó. */
  private ignoredSuggestions: IgnoredPairs = {};
  /** Destinos rotos (por clave) que el usuario no quiere ver como posibles erratas. */
  private ignoredTargets = new Set<string>();

  async onload(): Promise<void> {
    const data = (await this.loadData()) as StoredData | null;
    this.ignoredSuggestions = readIgnored(data?.ignored);
    this.ignoredTargets = new Set(readIgnoredTargets(data?.ignoredTargets));
    if (typeof data?.showAliasesPanel === "boolean") this.showAliasesPanel = data.showAliasesPanel;

    this.registerView(BROKEN_LINKS_VIEW, (leaf) => new BrokenLinksView(leaf, this));
    this.registerView(ALIASES_VIEW, (leaf) => new AliasesView(leaf, this));
    this.registerView(ALL_ALIASES_VIEW, (leaf) => new AllAliasesView(leaf));
    this.addSettingTab(new BrokenLinkRepairSettingTab(this.app, this));

    this.addRibbonIcon(BROKEN_LINKS_ICON, "Open broken links", () => void this.openMainView(BROKEN_LINKS_VIEW));
    this.addCommand({
      id: "open-broken-links",
      name: "Open broken links",
      callback: () => void this.openMainView(BROKEN_LINKS_VIEW),
    });
    this.addCommand({
      id: "open-all-aliases",
      name: "Open all aliases",
      callback: () => void this.openAllAliases(),
    });
    this.addCommand({
      id: "open-aliases-panel",
      name: "Open aliases panel",
      callback: () => void this.app.workspace.ensureSideLeaf(ALIASES_VIEW, "right", { reveal: true }),
    });

    // Otros plugins se registran como fuente extra con eventos del espacio de trabajo: el que
    // ya está cargado escucha el anuncio; el que se carga después pide la API.
    const events: Events = this.app.workspace;
    this.registerEvent(events.on(API_REQUEST_EVENT, (receive: unknown) => {
      if (typeof receive === "function") (receive as (api: BrokenLinkRepairApi) => void)(this.providers.api);
    }));
    events.trigger(API_READY_EVENT, this.providers.api);

    // Con el ajuste activado, el panel está en la barra lateral aunque no se haya abierto nunca.
    this.app.workspace.onLayoutReady(() => {
      if (this.showAliasesPanel) void this.addAliasesPanel();
    });

    // Las parejas ignoradas guardan la ruta de la nota: hay que seguirla si se renombra o se mueve.
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (renameIgnored(this.ignoredSuggestions, oldPath, file.path)) void this.save();
    }));
  }

  onunload(): void {
    this.providers.clear();
  }

  /** Cambia el ajuste y pone o quita el panel de la barra lateral al momento. */
  async setShowAliasesPanel(show: boolean): Promise<void> {
    this.showAliasesPanel = show;
    await this.save();
    if (show) await this.addAliasesPanel();
    else this.app.workspace.detachLeavesOfType(ALIASES_VIEW);
  }

  /** Añade el panel a la barra lateral derecha, sin desplegarla ni quitarle el foco a la nota. */
  private async addAliasesPanel(): Promise<void> {
    if (this.app.workspace.getLeavesOfType(ALIASES_VIEW).length) return;
    await this.app.workspace.ensureSideLeaf(ALIASES_VIEW, "right", { reveal: false, active: false });
  }

  isSuggestionIgnored(targetKey: string, notePath: string): boolean {
    return isIgnored(this.ignoredSuggestions, targetKey, notePath);
  }

  isTargetIgnored(targetKey: string): boolean {
    return this.ignoredTargets.has(targetKey);
  }

  /** Deja de sugerir esa nota para ese destino roto. */
  async ignoreSuggestion(targetKey: string, notePath: string): Promise<void> {
    if (addIgnored(this.ignoredSuggestions, targetKey, notePath)) await this.save();
  }

  /** Deja de tratar ese destino roto como posible errata, se parezca a la nota que se parezca. */
  async ignoreTarget(targetKey: string): Promise<void> {
    if (this.ignoredTargets.has(targetKey)) return;
    this.ignoredTargets.add(targetKey);
    await this.save();
  }

  async restoreSuggestion(targetKey: string, notePath: string): Promise<void> {
    if (removeIgnored(this.ignoredSuggestions, targetKey, notePath)) await this.save();
  }

  async restoreTarget(targetKey: string): Promise<void> {
    if (this.ignoredTargets.delete(targetKey)) await this.save();
  }

  async restoreAll(): Promise<void> {
    this.ignoredSuggestions = {};
    this.ignoredTargets.clear();
    await this.save();
  }

  /** Todo lo ignorado, para mostrarlo: destinos enteros y parejas de destino y nota. */
  listIgnored(): { targets: string[]; suggestions: Array<{ targetKey: string; notePath: string }> } {
    const suggestions = Object.entries(this.ignoredSuggestions)
      .flatMap(([targetKey, paths]) => paths.map((notePath) => ({ targetKey, notePath })));
    return { targets: [...this.ignoredTargets].sort((a, b) => a.localeCompare(b)), suggestions };
  }

  ignoredCount(): number {
    return this.ignoredTargets.size + countIgnored(this.ignoredSuggestions);
  }

  private async save(): Promise<void> {
    const data: StoredData = {
      showAliasesPanel: this.showAliasesPanel,
      ignored: this.ignoredSuggestions,
      ignoredTargets: [...this.ignoredTargets],
    };
    await this.saveData(data);
  }

  /** Muestra la vista "All aliases", con los aliases de todas las notas. */
  openAllAliases(): Promise<void> {
    return this.openMainView(ALL_ALIASES_VIEW);
  }

  /** Muestra una vista del área principal: la que ya esté abierta o una pestaña nueva. */
  private async openMainView(type: string): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(type)[0];
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) await leaf.setViewState({ type, active: true });
    await workspace.revealLeaf(leaf);
  }
}
