// Dibujo de los aliases de una nota: marca de propiedad, botón de añadir, variantes de
// mayúsculas y menciones desplegables. Lo comparten el panel "Aliases" y la vista "All aliases".
import { App, Notice, setIcon, TFile } from "obsidian";
import { AliasEntry, AliasVariant, mismatchedVariants } from "../aliases/entries";
import { addAliases, rewriteAliasText } from "../aliases/vault";
import { renderLinkPreviews } from "./linkPreviews";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export interface AliasListOptions {
  /** `true` si la vista ocupa una pestaña del área principal (las notas se abren en otra pestaña). */
  openInNewTab: boolean;
  /** Claves de los aliases con las menciones desplegadas; la vista las conserva entre redibujados. */
  expanded: Set<string>;
  /** Se llama tras añadir un alias o reescribir enlaces, para que la vista se redibuje. */
  onChange: () => void;
}

/** Añade aliases a la propiedad de la nota y avisa del resultado. */
export async function addAliasesAndNotify(app: App, file: TFile, aliases: string[]): Promise<void> {
  try {
    const added = await addAliases(app, file, aliases);
    new Notice(`Added ${plural(added, "alias", "aliases")} to ${file.basename}.`);
  } catch (error) {
    console.error("Broken Link Repair: could not add aliases", error);
    new Notice("Could not add the aliases. Check the developer console for details.");
  }
}

/** Reescribe los enlaces de esas formas con el texto correcto y avisa del resultado. */
async function rewriteAndNotify(app: App, variants: AliasVariant[], text: string): Promise<void> {
  try {
    const result = await rewriteAliasText(app, variants.flatMap((variant) => variant.uses), text);
    let message = `Updated ${plural(result.applied, "link", "links")} in ${plural(result.files, "note", "notes")}.`;
    if (result.skipped) message += ` ${plural(result.skipped, "link was", "links were")} not changed because the note changed.`;
    new Notice(message);
  } catch (error) {
    console.error("Broken Link Repair: could not rewrite the links", error);
    new Notice("Could not update the links. Check the developer console for details.");
  }
}

function variantButton(row: HTMLElement, text: string, label: string, action: () => Promise<void>): void {
  const button = row.createEl("button", { cls: "blr-row-button", text, attr: { "aria-label": label } });
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    button.disabled = true;
    void action();
  });
}

/** Dibuja un alias de la nota `file` dentro de `list`. */
export function renderAliasEntry(app: App, list: HTMLElement, file: TFile, entry: AliasEntry, options: AliasListOptions): void {
  const item = list.createDiv("tree-item");
  const self = item.createDiv("tree-item-self blr-alias");
  self.toggleClass("is-property", entry.inProperty);

  // Las menciones van plegadas: un alias puede tener decenas.
  const collapse = self.createDiv("tree-item-icon collapse-icon");
  if (entry.count) {
    setIcon(collapse, "right-triangle");
    self.addClasses(["is-clickable", "mod-collapsible"]);
  }

  if (entry.inProperty) {
    const mark = self.createDiv({ cls: "blr-alias-icon blr-alias-mark", attr: { "aria-label": "In the aliases property" } });
    setIcon(mark, "check");
  } else {
    const add = self.createDiv({
      cls: "blr-alias-icon clickable-icon blr-alias-add",
      attr: { "aria-label": "Add to the aliases property" },
    });
    setIcon(add, "plus");
    add.addEventListener("click", (event) => {
      event.stopPropagation();
      void addAliasesAndNotify(app, file, [entry.label]).then(options.onChange);
    });
  }

  self.createDiv({ cls: "tree-item-inner", text: entry.label });
  self.createDiv("tree-item-flair-outer").createSpan({
    cls: "tree-item-flair",
    text: String(entry.count),
    attr: { "aria-label": plural(entry.count, "link uses this alias", "links use this alias") },
  });

  // Formas escritas con otras mayúsculas: si el alias está en la propiedad, esa es la
  // correcta; si no, el usuario elige cuál de las formas usadas es la buena.
  const variants = entry.inProperty ? mismatchedVariants(entry) : entry.variants.length > 1 ? entry.variants : [];
  const children = variants.length ? item.createDiv("tree-item-children") : null;
  for (const variant of variants) {
    if (!children) break;
    const row = children.createDiv("tree-item").createDiv("tree-item-self blr-alias-variant");
    row.createDiv({ cls: "tree-item-inner", text: variant.text });
    row.createDiv("tree-item-flair-outer").createSpan({ cls: "tree-item-flair", text: String(variant.uses.length) });
    if (entry.inProperty) {
      variantButton(row, "Fix", `Rewrite ${plural(variant.uses.length, "link", "links")} as "${entry.label}"`, () =>
        rewriteAndNotify(app, [variant], entry.label).then(options.onChange));
    } else {
      const others = entry.variants.filter((other) => other !== variant);
      const links = others.reduce((sum, other) => sum + other.uses.length, 0);
      variantButton(row, "Use this", `Rewrite ${plural(links, "other link", "other links")} as "${variant.text}"`, () =>
        rewriteAndNotify(app, others, variant.text).then(options.onChange));
    }
  }

  if (!entry.count) return;
  // La clave lleva la nota, porque la vista "All aliases" muestra muchas notas a la vez.
  const expandKey = `${file.path}\n${entry.key}`;
  const uses = entry.variants.flatMap((variant) => variant.uses);
  let previews: HTMLElement | null = null;
  const setExpanded = (expanded: boolean) => {
    item.toggleClass("is-collapsed", !expanded);
    collapse.toggleClass("is-collapsed", !expanded);
    previews?.remove();
    previews = expanded ? renderLinkPreviews(app, item, uses, { openInNewTab: options.openInNewTab }) : null;
    if (expanded) options.expanded.add(expandKey);
    else options.expanded.delete(expandKey);
  };
  setExpanded(options.expanded.has(expandKey));
  self.addEventListener("click", () => setExpanded(!options.expanded.has(expandKey)));
}
