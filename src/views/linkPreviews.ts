// Vista previa de un conjunto de enlaces, agrupados por la nota que los contiene, con el
// aspecto del panel nativo de enlaces entrantes. La comparten "Broken links" y "Aliases".
import { App, Keymap } from "obsidian";
import { LinkOccurrence } from "../links/scan";
import { noteNameFromPath, snippetAround } from "../links/snippet";

export interface PreviewOptions {
  /**
   * `true` si la vista que muestra las vistas previas ocupa una pestaña del área principal:
   * la nota se abre entonces en otra pestaña, para no sustituir a la propia vista.
   */
  openInNewTab: boolean;
}

/** Abre la nota, en la línea indicada si se conoce. */
async function openSource(app: App, path: string, line: number | undefined, event: MouseEvent, options: PreviewOptions): Promise<void> {
  const file = app.vault.getFileByPath(path);
  if (!file) return;
  const leaf = app.workspace.getLeaf(Keymap.isModEvent(event) || (options.openInNewTab ? "tab" : false));
  await leaf.openFile(file, line === undefined ? undefined : { eState: { line } });
}

/** Texto que rodea a cada enlace de una nota, con el enlace resaltado. */
async function renderMatches(
  app: App,
  container: HTMLElement,
  path: string,
  occurrences: LinkOccurrence[],
  options: PreviewOptions,
): Promise<void> {
  const file = app.vault.getFileByPath(path);
  if (!file) return;
  const text = await app.vault.cachedRead(file);
  if (!container.isConnected) return;

  for (const occurrence of occurrences) {
    const match = container.createDiv("search-result-file-match tappable");
    const position = occurrence.position;
    if (position && text.slice(position.start, position.end) === occurrence.original) {
      const snippet = snippetAround(text, position.start, position.end);
      match.appendText(snippet.before);
      match.createSpan({ cls: "search-result-file-matched-text", text: snippet.match });
      match.appendText(snippet.after);
    } else {
      // Enlace en una propiedad, o nota que cambió desde que se leyó: solo el enlace.
      if (occurrence.frontmatterKey) match.appendText(`${occurrence.frontmatterKey}: `);
      match.createSpan({ cls: "search-result-file-matched-text", text: occurrence.original });
    }
    match.addEventListener("click", (event) => void openSource(app, path, position?.line, event, options));
  }
}

/**
 * Dibuja en `parent` las notas que contienen esos enlaces, cada una por su nombre y con
 * una vista previa de cada aparición. Devuelve el contenedor creado.
 */
export function renderLinkPreviews(
  app: App,
  parent: HTMLElement,
  occurrences: LinkOccurrence[],
  options: PreviewOptions,
): HTMLElement {
  const children = parent.createDiv("tree-item-children blr-previews");
  const bySource = new Map<string, LinkOccurrence[]>();
  for (const occurrence of occurrences) {
    const list = bySource.get(occurrence.sourcePath) ?? [];
    list.push(occurrence);
    bySource.set(occurrence.sourcePath, list);
  }

  const paths = [...bySource.keys()].sort((a, b) => a.localeCompare(b));
  for (const path of paths) {
    const list = bySource.get(path) ?? [];
    const item = children.createDiv("tree-item search-result");
    const self = item.createDiv("tree-item-self search-result-file-title is-clickable");
    self.createDiv({ cls: "tree-item-inner", text: noteNameFromPath(path), attr: { "aria-label": path } });
    self.createDiv("tree-item-flair-outer").createSpan({ cls: "tree-item-flair", text: String(list.length) });
    self.addEventListener("click", (event) => {
      const line = list.find((occurrence) => occurrence.position?.line !== undefined)?.position?.line;
      void openSource(app, path, line, event, options);
    });
    void renderMatches(app, item.createDiv("search-result-file-matches"), path, list, options);
  }
  return children;
}
