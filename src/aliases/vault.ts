// Lectura y escritura de los aliases de una nota en la bóveda.
import { App, getLinkpath, parseFrontMatterAliases, TFile } from "obsidian";
import { rewriteOccurrences, RewriteResult } from "../links/apply";
import { linkDisplayText, rewriteLinkDisplay, withAlias } from "../links/rewrite";
import { AliasEntry, AliasUse, buildAliasEntries } from "./entries";

/** Enlaces de toda la bóveda que apuntan a la nota y llevan texto propio. */
export function collectAliasUses(app: App, file: TFile): AliasUse[] {
  const { metadataCache, vault } = app;
  const uses: AliasUse[] = [];

  for (const [sourcePath, targets] of Object.entries(metadataCache.resolvedLinks)) {
    if (!targets[file.path]) continue;
    const source = vault.getFileByPath(sourcePath);
    const cache = source ? metadataCache.getFileCache(source) : null;
    if (!cache) continue;

    const pointsHere = (link: string) =>
      metadataCache.getFirstLinkpathDest(getLinkpath(link), sourcePath)?.path === file.path;

    // Los embeds no cuentan: lo que sigue a su barra es un tamaño, no un texto.
    for (const reference of cache.links ?? []) {
      const text = linkDisplayText(reference.original);
      if (text === null || !pointsHere(reference.link)) continue;
      uses.push({
        sourcePath,
        text,
        link: reference.link,
        original: reference.original,
        position: {
          start: reference.position.start.offset,
          end: reference.position.end.offset,
          line: reference.position.start.line,
        },
      });
    }
    for (const reference of cache.frontmatterLinks ?? []) {
      const text = linkDisplayText(reference.original);
      if (text === null || !pointsHere(reference.link)) continue;
      uses.push({ sourcePath, text, link: reference.link, original: reference.original, frontmatterKey: reference.key });
    }
  }
  return uses;
}

/** Aliases de la propiedad `aliases` de la nota. */
export function propertyAliases(app: App, file: TFile): string[] {
  return parseFrontMatterAliases(app.metadataCache.getFileCache(file)?.frontmatter ?? null) ?? [];
}

/** Lista única de aliases de la nota: los de la propiedad y los usados en enlaces. */
export function aliasEntriesFor(app: App, file: TFile): AliasEntry[] {
  return buildAliasEntries(file.basename, propertyAliases(app, file), collectAliasUses(app, file));
}

/**
 * Aliases de todas las notas de la bóveda que tienen alguno, en la propiedad o en enlaces.
 * Recorre una sola vez los enlaces de toda la bóveda.
 */
export function allAliasEntries(app: App): Array<{ file: TFile; entries: AliasEntry[] }> {
  const { metadataCache, vault } = app;
  const usesByNote = new Map<string, AliasUse[]>();

  for (const source of vault.getMarkdownFiles()) {
    const cache = metadataCache.getFileCache(source);
    if (!cache) continue;
    const add = (use: AliasUse) => {
      const destination = metadataCache.getFirstLinkpathDest(getLinkpath(use.link), source.path);
      if (!destination || destination.extension !== "md") return;
      const list = usesByNote.get(destination.path) ?? [];
      list.push(use);
      usesByNote.set(destination.path, list);
    };
    for (const reference of cache.links ?? []) {
      const text = linkDisplayText(reference.original);
      if (text === null) continue;
      add({
        sourcePath: source.path,
        text,
        link: reference.link,
        original: reference.original,
        position: {
          start: reference.position.start.offset,
          end: reference.position.end.offset,
          line: reference.position.start.line,
        },
      });
    }
    for (const reference of cache.frontmatterLinks ?? []) {
      const text = linkDisplayText(reference.original);
      if (text === null) continue;
      add({ sourcePath: source.path, text, link: reference.link, original: reference.original, frontmatterKey: reference.key });
    }
  }

  const result: Array<{ file: TFile; entries: AliasEntry[] }> = [];
  for (const file of vault.getMarkdownFiles()) {
    const entries = buildAliasEntries(file.basename, propertyAliases(app, file), usesByNote.get(file.path) ?? []);
    if (entries.length) result.push({ file, entries });
  }
  return result;
}

/** Añade aliases a la propiedad de la nota. Devuelve cuántos añadió. */
export async function addAliases(app: App, file: TFile, aliases: string[]): Promise<number> {
  let added = 0;
  await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
    for (const alias of aliases) {
      const next = withAlias(frontmatter.aliases, alias);
      if (!next) continue;
      frontmatter.aliases = next;
      added++;
    }
  });
  return added;
}

/** Reescribe el texto visible de esos enlaces con la forma correcta del alias. */
export function rewriteAliasText(app: App, uses: AliasUse[], text: string): Promise<RewriteResult> {
  return rewriteOccurrences(app, uses, () => (original) => rewriteLinkDisplay(original, text));
}
