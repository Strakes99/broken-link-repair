// Lectura de los enlaces y las notas de la bóveda a partir de la caché de Obsidian.
import { App, parseFrontMatterAliases } from "obsidian";
import { BrokenTarget, collectBrokenTargets, RawLink, SourceLinks } from "./scan";
import { NoteCandidate } from "./similarity";

/** Enlaces rotos de toda la bóveda, agrupados por destino. */
export function scanBrokenTargets(app: App): BrokenTarget[] {
  const { metadataCache, vault } = app;
  const sources: SourceLinks[] = [];

  // Obsidian ya sabe qué notas tienen enlaces sin resolver: solo se leen esas.
  for (const [path, unresolved] of Object.entries(metadataCache.unresolvedLinks)) {
    if (!Object.keys(unresolved).length) continue;
    const file = vault.getFileByPath(path);
    if (!file || file.extension !== "md") continue;
    const cache = metadataCache.getFileCache(file);
    if (!cache) continue;

    const links: RawLink[] = [];
    for (const reference of [...(cache.links ?? []), ...(cache.embeds ?? [])]) {
      links.push({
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
      links.push({ link: reference.link, original: reference.original, frontmatterKey: reference.key });
    }
    if (links.length) sources.push({ path, links });
  }

  return collectBrokenTargets(
    sources,
    (linkpath, sourcePath) => metadataCache.getFirstLinkpathDest(linkpath, sourcePath) !== null,
  );
}

/** Todas las notas de la bóveda con su nombre y sus aliases de propiedad. */
export function listNoteCandidates(app: App): NoteCandidate[] {
  return app.vault.getMarkdownFiles().map((file) => ({
    path: file.path,
    name: file.basename,
    aliases: parseFrontMatterAliases(app.metadataCache.getFileCache(file)?.frontmatter ?? null) ?? [],
  }));
}
