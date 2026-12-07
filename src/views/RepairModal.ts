// Diálogo "Repair": elegir a dónde debe apuntar un destino roto y aplicar el cambio.
// Sirve para los enlaces de Obsidian (notas) y para los de las fuentes extra (otros plugins):
// lo que cambia entre unos y otros llega en `RepairContext`.
import { App, ButtonComponent, Modal, Notice, prepareFuzzySearch, Setting, SuggestModal, ToggleComponent } from "obsidian";
import { BrokenTarget } from "../links/scan";
import { normalizeName, Suggestion } from "../links/similarity";
import { noteNameFromPath } from "../links/snippet";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Algo que se puede elegir como destino: existente, sin crear pero ya enlazado, o un nombre nuevo. */
export interface RepairChoice {
  /** Identificador si existe (la ruta de una nota…); si no, el nombre con el que se enlazará. */
  id: string;
  name: string;
  kind: "existing" | "missing" | "new";
}

export interface RepairOutcome {
  applied: number;
  skipped: number;
  files: number;
  aliasAdded?: boolean;
}

/** Lo que distingue reparar enlaces a notas de reparar los enlaces de una fuente extra. */
export interface RepairContext {
  /** El nombre roto, sin carpetas: el que se conserva como texto o se añade como alias. */
  brokenName: string;
  /** Cómo se llama aquello a lo que apuntan estos enlaces: `note`/`notes`, `spell`/`spells`… */
  noun: { one: string; many: string };
  /** Todo lo que se puede elegir en el buscador: lo que existe y lo que aún no pero ya está enlazado. */
  choices: RepairChoice[];
  /** Por qué no se puede añadir el alias, si no se puede (los enlaces de otras fuentes no usan aliases). */
  aliasUnavailable?: string;
  repair(choice: RepairChoice, options: { addAlias: boolean; keepText: boolean }): Promise<RepairOutcome>;
}

const KIND_LABEL: Record<RepairChoice["kind"], string> = {
  existing: "",
  missing: "not created",
  new: "new name",
};

/** Carpeta de una ruta, para distinguir dos notas con el mismo nombre. */
function folderOf(choice: RepairChoice): string {
  return choice.kind === "existing" && choice.id.includes("/") ? choice.id.slice(0, choice.id.lastIndexOf("/")) : "";
}

/** Buscador para elegir cualquier destino: los que existen, los que aún no, o un nombre nuevo. */
class ChoicePickerModal extends SuggestModal<RepairChoice> {
  constructor(app: App, private readonly context: RepairContext, private readonly onPick: (choice: RepairChoice) => void) {
    super(app);
    const { one } = context.noun;
    this.setPlaceholder(`Choose a ${one}, or type the name of one you have not created yet...`);
  }

  getSuggestions(query: string): RepairChoice[] {
    const { choices } = this.context;
    const typed = query.trim();
    if (!typed) return choices.slice(0, 50);

    const search = prepareFuzzySearch(typed);
    const matches = choices
      .map((choice) => ({ choice, result: search(`${folderOf(choice) ? `${folderOf(choice)}/` : ""}${choice.name}`) }))
      .filter((entry) => entry.result !== null)
      .sort((a, b) => (b.result?.score ?? 0) - (a.result?.score ?? 0))
      .slice(0, 50)
      .map((entry) => entry.choice);

    // Si lo escrito no es ya el nombre de algo, se puede usar como nombre nuevo.
    const wanted = normalizeName(typed);
    if (!choices.some((choice) => normalizeName(choice.name) === wanted)) {
      matches.push({ id: typed, name: typed, kind: "new" });
    }
    return matches;
  }

  renderSuggestion(choice: RepairChoice, el: HTMLElement): void {
    el.addClass("blr-pick");
    el.createSpan({ text: choice.name });
    const extra = [KIND_LABEL[choice.kind], folderOf(choice)].filter(Boolean).join(" · ");
    if (extra) el.createSpan({ cls: "blr-choice-extra", text: extra });
  }

  onChooseSuggestion(choice: RepairChoice): void {
    this.onPick(choice);
  }
}

export class RepairModal extends Modal {
  private selected: RepairChoice | null = null;
  private addAlias = false;
  private keepText = false;
  /** `true` cuando el usuario ya tocó la casilla de conservar el texto: deja de marcarse sola. */
  private keepTextTouched = false;
  private choicesEl!: HTMLElement;
  private repairButton!: ButtonComponent;
  private aliasToggle!: ToggleComponent;
  private keepTextToggle!: ToggleComponent;
  private readonly brokenName: string;

  constructor(
    app: App,
    private readonly target: BrokenTarget,
    private readonly suggestions: Suggestion[],
    private readonly context: RepairContext,
  ) {
    super(app);
    this.brokenName = context.brokenName;
  }

  onOpen(): void {
    const { contentEl, target, brokenName, context } = this;
    const { one, many } = context.noun;
    this.setTitle(`Repair links to "${target.name}"`);
    contentEl.addClass("blr-repair");

    contentEl.createEl("p", {
      text: `${plural(target.occurrences.length, "link", "links")} in ${plural(target.sourcePaths.length, "note", "notes")} `
        + `will point to the ${one} you choose.`,
    });

    contentEl.createDiv({ cls: "blr-section-title", text: `Similar ${many}` });
    this.choicesEl = contentEl.createDiv("blr-choices");

    new Setting(contentEl)
      .setName(`Another ${one}`)
      .setDesc(`Pick any ${one}, including one you have not created yet.`)
      .addButton((button) => button.setButtonText(`Choose ${one}...`).onClick(() => {
        new ChoicePickerModal(this.app, context, (choice) => this.select(choice)).open();
      }));

    new Setting(contentEl)
      .setName(`Keep "${brokenName}" as the link text`)
      .setDesc("Links without their own text will still read the same. Links that already have text keep it.")
      .addToggle((toggle) => {
        this.keepTextToggle = toggle.setValue(this.keepText).onChange((value) => {
          this.keepText = value;
          this.keepTextTouched = true;
        });
      });

    new Setting(contentEl)
      .setName(`Add "${brokenName}" as an alias`)
      .setDesc(context.aliasUnavailable
        ?? "Adds the old name to the aliases property of the chosen note. Not available for notes that do not exist yet.")
      .addToggle((toggle) => {
        this.aliasToggle = toggle.setValue(this.addAlias).setDisabled(Boolean(context.aliasUnavailable)).onChange((value) => {
          this.addAlias = value;
        });
      });

    const details = contentEl.createEl("details", { cls: "blr-changes" });
    details.createEl("summary", { text: "Notes that will change" });
    const counts = new Map<string, number>();
    for (const occurrence of target.occurrences) {
      counts.set(occurrence.sourcePath, (counts.get(occurrence.sourcePath) ?? 0) + 1);
    }
    for (const path of target.sourcePaths) {
      const row = details.createDiv("blr-change");
      row.createSpan({ text: noteNameFromPath(path), attr: { "aria-label": path } });
      row.createSpan({ cls: "blr-muted", text: String(counts.get(path) ?? 0) });
    }

    new Setting(contentEl)
      .addButton((button) => {
        this.repairButton = button.setButtonText("Repair").setCta().setDisabled(true).onClick(() => void this.repair());
      })
      .addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()));

    // Con una sola sugerencia claramente parecida, se deja ya elegida.
    const likely = this.suggestions.filter((suggestion) => suggestion.likely);
    if (likely.length === 1) this.select(this.choiceOf(likely[0]));
    else this.renderChoices();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private choiceOf(suggestion: Suggestion): RepairChoice {
    const { candidate } = suggestion;
    return { id: candidate.path, name: candidate.name, kind: candidate.missing ? "missing" : "existing" };
  }

  private select(choice: RepairChoice): void {
    this.selected = choice;
    this.repairButton.setDisabled(false);

    // El alias se guarda en la nota de destino: sin nota no hay dónde.
    if (!this.context.aliasUnavailable) {
      const exists = choice.kind === "existing";
      if (!exists) {
        this.addAlias = false;
        this.aliasToggle.setValue(false);
      }
      this.aliasToggle.setDisabled(!exists);
    }

    // Si el nombre roto es parte del nombre de destino (`Barov` en `Barov von Zarovich`),
    // casi siempre es un nombre corto usado a propósito: se propone conservarlo como texto.
    if (!this.keepTextTouched) {
      const broken = normalizeName(this.brokenName);
      const chosen = normalizeName(choice.name);
      this.keepText = broken !== chosen && chosen.includes(broken);
      this.keepTextToggle.setValue(this.keepText);
      this.keepTextTouched = false;
    }
    this.renderChoices();
  }

  /** Sugerencias y, si se eligió con el buscador algo que no está entre ellas, también eso. */
  private renderChoices(): void {
    this.choicesEl.empty();
    const selected = this.selected;
    const listed = this.suggestions.map((suggestion) => ({
      choice: this.choiceOf(suggestion),
      note: suggestion.byAlias ? `alias: ${suggestion.matched}` : "",
    }));
    if (selected && !listed.some((entry) => entry.choice.id === selected.id && entry.choice.kind === selected.kind)) {
      listed.unshift({ choice: selected, note: "" });
    }

    if (!listed.length) {
      this.choicesEl.createDiv({ cls: "blr-muted", text: `No similar ${this.context.noun.many} found.` });
      return;
    }
    for (const { choice, note } of listed) {
      const row = this.choicesEl.createDiv({ cls: "blr-choice" });
      row.toggleClass("is-selected", choice.id === selected?.id && choice.kind === selected?.kind);
      row.createSpan({ cls: "blr-choice-name", text: choice.name });
      const extra = [KIND_LABEL[choice.kind], note, folderOf(choice)].filter(Boolean).join(" · ");
      if (extra) row.createSpan({ cls: "blr-choice-extra", text: extra });
      row.addEventListener("click", () => this.select(choice));
    }
  }

  private async repair(): Promise<void> {
    const choice = this.selected;
    if (!choice) return;
    this.repairButton.setDisabled(true);
    try {
      const result = await this.context.repair(choice, { addAlias: this.addAlias, keepText: this.keepText });
      let message = `Repaired ${plural(result.applied, "link", "links")} in ${plural(result.files, "note", "notes")}.`;
      if (result.aliasAdded) message += ` Added "${this.brokenName}" as an alias of ${choice.name}.`;
      if (result.skipped) {
        message += ` ${plural(result.skipped, "link was", "links were")} not changed because the note changed. `
          + "They are still in the list.";
      }
      new Notice(message, result.skipped ? 10000 : 5000);
      this.close();
    } catch (error) {
      console.error("Broken Link Repair: repair failed", error);
      new Notice("Could not repair the links. Check the developer console for details.");
      this.repairButton.setDisabled(false);
    }
  }
}
