// Vista "Broken links": destinos sin nota de toda la bóveda, con las notas que los enlazan,
// más los enlaces rotos que entreguen las fuentes extra (otros plugins).
import { debounce, ItemView, SearchComponent, setIcon, ToggleComponent, ViewStateResult, WorkspaceLeaf } from "obsidian";
import type BrokenLinkRepairPlugin from "../main";
import { targetName } from "../links/parse";
import { repairTarget } from "../links/repair";
import { BrokenTarget } from "../links/scan";
import { normalizeName, NoteCandidate, rankCandidates, Suggestion } from "../links/similarity";
import { listNoteCandidates, scanBrokenTargets } from "../links/vault";
import { BrokenLinkProvider, ProviderKind } from "../providers/types";
import { IgnoredModal } from "./IgnoredModal";
import { renderLinkPreviews } from "./linkPreviews";
import { RepairChoice, RepairContext, RepairModal } from "./RepairModal";

export const BROKEN_LINKS_VIEW = "broken-link-repair-broken-links";
export const BROKEN_LINKS_ICON = "unlink";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Un destino roto de la lista: de un enlace de Obsidian o, con `source`, de una fuente extra. */
interface ListTarget extends BrokenTarget {
  source?: { provider: BrokenLinkProvider; kind: ProviderKind };
}

/** Lo leído de una fuente extra en el último refresco. */
interface ProviderData {
  provider: BrokenLinkProvider;
  targets: ListTarget[];
  /** Lo que existe de cada tipo, por id del tipo. */
  existing: Map<string, NoteCandidate[]>;
}

export class BrokenLinksView extends ItemView {
  /** Destinos rotos de enlaces de Obsidian. */
  private noteTargets: ListTarget[] = [];
  /** Lo que entregó cada fuente extra, por su id. */
  private providerData = new Map<string, ProviderData>();
  /** Sugerencias para cada destino roto, por clave. */
  private suggestions = new Map<string, Suggestion[]>();
  /** Nombres y aliases de las notas con los que se calcularon las sugerencias. */
  private candidatesSignature = "";
  private query = "";
  /** Con el filtro, solo se ven los destinos que se parecen a algo existente. */
  private likelyOnly = true;
  private likelyToggle: ToggleComponent | null = null;
  /** Si lo aún sin crear (otros destinos rotos) cuenta como sugerencia. */
  private suggestMissing = true;
  private missingToggle: ToggleComponent | null = null;
  /** Fuentes extra apagadas por el usuario, por su id. */
  private hiddenProviders = new Set<string>();
  /** Claves de los destinos desplegados, para conservarlos al refrescar. */
  private expanded = new Set<string>();
  /** Número del último refresco: uno que tarda no pisa a otro posterior. */
  private refreshId = 0;
  private filtersEl!: HTMLElement;
  private providerFiltersEl!: HTMLElement;
  private ignoredButton!: HTMLButtonElement;
  private summaryEl!: HTMLElement;
  private listEl!: HTMLElement;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: BrokenLinkRepairPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return BROKEN_LINKS_VIEW;
  }

  getDisplayText(): string {
    return "Broken links";
  }

  getIcon(): string {
    return BROKEN_LINKS_ICON;
  }

  async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass("blr-view");

    const header = root.createDiv("blr-header");
    new SearchComponent(header)
      .setPlaceholder("Search missing notes...")
      .onChange((value) => {
        this.query = value;
        this.renderList();
      });
    const options = header.createDiv("blr-options");
    this.filtersEl = options.createDiv("blr-filters");
    this.likelyToggle = this.addFilter(
      this.filtersEl,
      "Likely mistakes only",
      "Show only missing notes whose name is close to an existing note",
      this.likelyOnly,
      (value) => {
        this.likelyOnly = value;
      },
    );
    this.missingToggle = this.addFilter(
      this.filtersEl,
      "Suggest notes not created yet",
      "Also suggest notes that are linked but have not been created yet",
      this.suggestMissing,
      (value) => {
        this.suggestMissing = value;
      },
    );
    this.providerFiltersEl = this.filtersEl.createDiv("blr-filters");
    this.ignoredButton = options.createEl("button", { cls: "blr-row-button" });
    this.ignoredButton.addEventListener("click", () => this.openIgnored());
    this.summaryEl = header.createDiv("blr-summary");
    this.listEl = root.createDiv("blr-list");

    const refresh = debounce(() => void this.refresh(), 500, true);
    // Obsidian avisa cuando termina de resolver los enlaces tras cualquier cambio.
    this.registerEvent(this.app.metadataCache.on("resolved", refresh));
    // Y las fuentes extra, cuando se añaden, se retiran o cambian sus enlaces.
    this.register(this.plugin.providers.onChange(refresh));
    void this.refresh();
  }

  async onClose(): Promise<void> {
    this.contentEl.empty();
  }

  /** Un interruptor con su etiqueta en la fila de filtros. */
  private addFilter(parent: HTMLElement, text: string, hint: string, value: boolean, set: (value: boolean) => void): ToggleComponent {
    const label = parent.createEl("label", { cls: "blr-filter", attr: { "aria-label": hint } });
    const toggle = new ToggleComponent(label).setValue(value).onChange((next) => {
      set(next);
      this.app.workspace.requestSaveLayout();
      this.renderList();
    });
    label.createSpan({ text });
    return toggle;
  }

  getState(): Record<string, unknown> {
    return {
      ...super.getState(),
      likelyOnly: this.likelyOnly,
      suggestMissing: this.suggestMissing,
      hiddenProviders: [...this.hiddenProviders],
    };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const saved = (state ?? {}) as { likelyOnly?: unknown; suggestMissing?: unknown; hiddenProviders?: unknown };
    if (typeof saved.likelyOnly === "boolean" && saved.likelyOnly !== this.likelyOnly) {
      this.likelyOnly = saved.likelyOnly;
      this.likelyToggle?.setValue(saved.likelyOnly);
    }
    if (typeof saved.suggestMissing === "boolean" && saved.suggestMissing !== this.suggestMissing) {
      this.suggestMissing = saved.suggestMissing;
      this.missingToggle?.setValue(saved.suggestMissing);
    }
    if (Array.isArray(saved.hiddenProviders)) {
      this.hiddenProviders = new Set(saved.hiddenProviders.filter((id): id is string => typeof id === "string"));
      if (this.providerFiltersEl) this.renderProviderFilters();
    }
    await super.setState(state, result);
  }

  /** Todos los destinos rotos: los de Obsidian y los de las fuentes extra encendidas. */
  private get targets(): ListTarget[] {
    const fromProviders = [...this.providerData.values()]
      .filter((data) => !this.hiddenProviders.has(data.provider.id))
      .flatMap((data) => data.targets);
    return [...this.noteTargets, ...fromProviders].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Vuelve a leer los enlaces rotos de la bóveda y de las fuentes extra, y redibuja la lista. */
  async refresh(): Promise<void> {
    const id = ++this.refreshId;
    this.refreshNotes();
    this.renderList();

    const providers = this.plugin.providers.list();
    const data = new Map<string, ProviderData>();
    for (const provider of providers) {
      try {
        data.set(provider.id, await this.readProvider(provider));
      } catch (error) {
        // Una fuente que falla no debe dejar la vista sin los enlaces de Obsidian.
        console.error(`Broken Link Repair: provider "${provider.id}" failed`, error);
      }
    }
    if (id !== this.refreshId) return;
    this.providerData = data;
    for (const providerData of data.values()) this.rankProvider(providerData);

    const keys = new Set([...this.noteTargets, ...[...data.values()].flatMap((entry) => entry.targets)].map((target) => target.key));
    for (const key of this.expanded) if (!keys.has(key)) this.expanded.delete(key);
    for (const key of this.suggestions.keys()) if (!keys.has(key)) this.suggestions.delete(key);
    this.renderProviderFilters();
    this.renderList();
  }

  /** Enlaces rotos de Obsidian y sus sugerencias. */
  private refreshNotes(): void {
    this.noteTargets = scanBrokenTargets(this.app);
    // Candidatas: las notas que existen y los demás destinos rotos, que son notas aún sin crear.
    const missing = new Map<string, NoteCandidate>(this.noteTargets.map((target) => [
      target.key,
      { path: target.name, name: targetName(target.name), aliases: [], missing: true },
    ]));
    const candidates = [...listNoteCandidates(this.app), ...missing.values()];
    // Comparar cada destino con todas las notas es lo más costoso: mientras no cambien los
    // nombres ni los aliases de las notas, se reutiliza lo ya calculado para cada destino.
    const signature = candidates
      .map((candidate) => `${candidate.missing ? "?" : ""}${candidate.path}\n${candidate.aliases.join("\n")}`)
      .join("\n\n");
    const reusable = signature === this.candidatesSignature;
    this.candidatesSignature = signature;
    for (const target of this.noteTargets) {
      const previous = reusable ? this.suggestions.get(target.key) : undefined;
      this.suggestions.set(
        target.key,
        previous ?? rankCandidates(targetName(target.name), candidates, missing.get(target.key)),
      );
    }
  }

  /** Enlaces rotos de una fuente extra y lo que existe de cada uno de sus tipos. */
  private async readProvider(provider: BrokenLinkProvider): Promise<ProviderData> {
    const kinds = new Map(provider.kinds.map((kind) => [kind.id, kind]));
    const targets: ListTarget[] = [];
    for (const found of await provider.scan()) {
      const kind = kinds.get(found.kind);
      if (!kind || !found.name || !found.occurrences.length) continue;
      const sourcePaths = [...new Set(found.occurrences.map((occurrence) => occurrence.sourcePath))]
        .sort((a, b) => a.localeCompare(b));
      targets.push({
        // La clave lleva la fuente y el tipo: no choca con una nota ni con otro tipo del mismo nombre.
        key: `${provider.id}\n${kind.id}\n${normalizeName(found.name)}`,
        name: found.name,
        occurrences: found.occurrences.map((occurrence) => ({ ...occurrence, link: found.name })),
        sourcePaths,
        source: { provider, kind },
      });
    }

    const existing = new Map<string, NoteCandidate[]>();
    for (const kind of provider.kinds) {
      const candidates = await provider.candidates(kind.id);
      existing.set(kind.id, candidates.map((candidate) => ({
        path: candidate.id,
        name: candidate.name,
        aliases: candidate.aliases ?? [],
      })));
    }
    return { provider, targets, existing };
  }

  /** Sugerencias de los destinos de una fuente: solo dentro de su mismo tipo. */
  private rankProvider(data: ProviderData): void {
    for (const kind of data.provider.kinds) {
      const ofKind = data.targets.filter((target) => target.source?.kind.id === kind.id);
      const missing = new Map<string, NoteCandidate>(ofKind.map((target) => [
        target.key,
        { path: target.name, name: target.name, aliases: [], missing: true },
      ]));
      const candidates = [...(data.existing.get(kind.id) ?? []), ...missing.values()];
      for (const target of ofKind) {
        this.suggestions.set(target.key, rankCandidates(target.name, candidates, missing.get(target.key)));
      }
    }
  }

  /** Un interruptor por cada fuente extra registrada. */
  private renderProviderFilters(): void {
    this.providerFiltersEl.empty();
    for (const provider of this.plugin.providers.list()) {
      this.addFilter(
        this.providerFiltersEl,
        `${provider.name} links`,
        `Include the broken links of ${provider.name}`,
        !this.hiddenProviders.has(provider.id),
        (value) => {
          if (value) this.hiddenProviders.delete(provider.id);
          else this.hiddenProviders.add(provider.id);
        },
      );
    }
  }

  private openIgnored(): void {
    const targets = this.targets;
    const names = new Map(targets.map((target) => [target.key, this.targetLabel(target)]));
    const suggestionName = (key: string, path: string) =>
      this.suggestions.get(key)?.find((suggestion) => suggestion.candidate.path === path)?.candidate.name;
    new IgnoredModal(
      this.app,
      this.plugin,
      (key) => names.get(key) ?? key.slice(key.lastIndexOf("\n") + 1),
      suggestionName,
      () => this.renderList(),
    ).open();
  }

  /** Nombre del destino con su tipo delante, si viene de una fuente extra. */
  private targetLabel(target: ListTarget): string {
    return target.source ? `${target.source.kind.label}: ${target.name}` : target.name;
  }

  private renderList(): void {
    const targets = this.targets;
    const query = normalizeName(this.query);
    const matching = query ? targets.filter((target) => normalizeName(target.name).includes(query)) : targets;
    const shown = this.likelyOnly ? matching.filter((target) => this.likelyNote(target)) : matching;
    const hidden = matching.length - shown.length;

    const links = shown.reduce((sum, target) => sum + target.occurrences.length, 0);
    let summary = `${plural(links, "broken link", "broken links")} to ${plural(shown.length, "missing note", "missing notes")}`;
    if (hidden) summary += ` · ${hidden} more hidden by the filter`;
    this.summaryEl.setText(summary);

    const ignored = this.plugin.ignoredCount();
    this.ignoredButton.setText(`Ignored (${ignored})`);
    this.ignoredButton.toggle(ignored > 0);

    this.listEl.empty();
    if (!shown.length) {
      let text = "No broken links found.";
      if (hidden) text = 'No likely mistakes found. Turn off "Likely mistakes only" to see every missing note.';
      else if (targets.length) text = "No missing notes match your search.";
      this.listEl.createDiv({ cls: "pane-empty", text });
      return;
    }
    for (const target of shown) this.renderTarget(target, targets);
  }

  /** Sugerencias del destino, sin las que el usuario marcó como ignoradas para él. */
  private suggestionsFor(target: ListTarget): Suggestion[] {
    return (this.suggestions.get(target.key) ?? [])
      .filter((suggestion) => this.suggestMissing || !suggestion.candidate.missing)
      .filter((suggestion) => !this.plugin.isSuggestionIgnored(target.key, suggestion.candidate.path));
  }

  /** Lo existente de lo que este destino es probablemente una errata, si lo hay. */
  private likelyNote(target: ListTarget): Suggestion | undefined {
    if (this.plugin.isTargetIgnored(target.key)) return undefined;
    return this.suggestionsFor(target).find((suggestion) => suggestion.likely);
  }

  /** Lo que el diálogo "Repair" necesita saber para este destino. */
  private repairContext(target: ListTarget, targets: ListTarget[]): RepairContext {
    const source = target.source;
    if (!source) {
      const choices: RepairChoice[] = [
        ...this.app.vault.getMarkdownFiles().map((file): RepairChoice => ({ id: file.path, name: file.basename, kind: "existing" })),
        ...targets
          .filter((other) => other !== target && !other.source)
          .map((other): RepairChoice => ({ id: other.name, name: targetName(other.name), kind: "missing" })),
      ];
      return {
        brokenName: targetName(target.name),
        noun: { one: "note", many: "notes" },
        choices,
        repair: async (choice, options) => {
          if (choice.kind !== "existing") return repairTarget(this.app, target, { missingName: choice.id }, options);
          const file = this.app.vault.getFileByPath(choice.id);
          if (!file) throw new Error(`The note "${choice.id}" no longer exists`);
          return repairTarget(this.app, target, { file }, options);
        },
      };
    }

    const { provider, kind } = source;
    const data = this.providerData.get(provider.id);
    const choices: RepairChoice[] = [
      ...(data?.existing.get(kind.id) ?? []).map((candidate): RepairChoice => ({
        id: candidate.path,
        name: candidate.name,
        kind: "existing",
      })),
      ...(data?.targets ?? [])
        .filter((other) => other !== target && other.source?.kind.id === kind.id)
        .map((other): RepairChoice => ({ id: other.name, name: other.name, kind: "missing" })),
    ];
    return {
      brokenName: target.name,
      noun: { one: kind.label, many: kind.pluralLabel },
      choices,
      aliasUnavailable: `Not available for ${provider.name} links.`,
      repair: (choice, options) => provider.repair({
        kind: kind.id,
        name: target.name,
        occurrences: target.occurrences,
        destination: choice.kind === "existing" ? { id: choice.id, name: choice.name } : { name: choice.name },
        keepText: options.keepText,
      }),
    };
  }

  private renderTarget(target: ListTarget, targets: ListTarget[]): void {
    const item = this.listEl.createDiv("tree-item");
    const self = item.createDiv("tree-item-self is-clickable mod-collapsible");
    const collapse = self.createDiv("tree-item-icon collapse-icon");
    setIcon(collapse, "right-triangle");
    const inner = self.createDiv("tree-item-inner");
    if (target.source) {
      inner.createSpan({
        cls: "blr-kind",
        text: target.source.kind.label,
        attr: { "aria-label": `${target.source.provider.name} link` },
      });
    }
    inner.appendText(target.name);
    const likely = this.likelyNote(target);
    if (likely) {
      inner.createSpan({
        cls: "blr-likely",
        text: ` → ${likely.candidate.name}${likely.candidate.missing ? " (not created)" : ""}`,
      });
    }
    self.createDiv("tree-item-flair-outer").createSpan({
      cls: "tree-item-flair",
      text: String(target.occurrences.length),
      attr: {
        "aria-label": `${plural(target.occurrences.length, "link", "links")} in ${plural(target.sourcePaths.length, "note", "notes")}`,
      },
    });

    if (likely) {
      const ignoreNote = self.createEl("button", {
        cls: "blr-row-button",
        text: "Ignore note",
        attr: { "aria-label": `${target.name} is not a mistake: never show it as one` },
      });
      ignoreNote.addEventListener("click", (event) => {
        event.stopPropagation();
        void this.plugin.ignoreTarget(target.key).then(() => this.renderList());
      });
      const ignoreSuggestion = self.createEl("button", {
        cls: "blr-row-button",
        text: "Ignore suggestion",
        attr: { "aria-label": `Stop suggesting ${likely.candidate.name} for ${target.name}` },
      });
      ignoreSuggestion.addEventListener("click", (event) => {
        event.stopPropagation();
        void this.plugin.ignoreSuggestion(target.key, likely.candidate.path).then(() => this.renderList());
      });
    }
    const repair = self.createEl("button", { cls: "blr-row-button", text: "Repair" });
    repair.addEventListener("click", (event) => {
      event.stopPropagation();
      new RepairModal(this.app, target, this.suggestionsFor(target), this.repairContext(target, targets)).open();
    });

    let children: HTMLElement | null = null;
    const setExpanded = (expanded: boolean) => {
      item.toggleClass("is-collapsed", !expanded);
      collapse.toggleClass("is-collapsed", !expanded);
      children?.remove();
      children = expanded ? renderLinkPreviews(this.app, item, target.occurrences, { openInNewTab: true }) : null;
      if (expanded) this.expanded.add(target.key);
      else this.expanded.delete(target.key);
    };
    setExpanded(this.expanded.has(target.key));
    self.addEventListener("click", () => setExpanded(!this.expanded.has(target.key)));
  }
}
