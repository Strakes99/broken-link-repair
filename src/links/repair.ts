// Reparación: apunta todas las apariciones de un destino roto a una nota existente.
import { App, TFile } from "obsidian";
import { targetName } from "./parse";
import { rewriteOccurrences, RewriteResult } from "./apply";
import { NewTarget, rewriteLinkTarget, targetFromGeneratedLink, withAlias } from "./rewrite";
import { BrokenTarget } from "./scan";

/** Nota a la que deben apuntar los enlaces: una que existe, o el nombre de una aún sin crear. */
export type RepairDestination = { file: TFile } | { missingName: string };

export interface RepairOptions {
  /** Añade el nombre roto a la propiedad `aliases` de la nota de destino (solo si existe). */
  addAlias: boolean;
  /** Conserva el nombre roto como texto visible de los enlaces. */
  keepText: boolean;
}

export interface RepairResult extends RewriteResult {
  /** `true` si se añadió el alias a la nota de destino. */
  aliasAdded: boolean;
}

/** Cómo se escribe la nota de destino desde una nota concreta, según el ajuste de enlaces de Obsidian. */
function newTargetFor(app: App, where: RepairDestination, sourcePath: string): NewTarget {
  if ("missingName" in where) {
    // La nota no existe: se enlaza por el nombre tal cual, como cualquier enlace a una nota pendiente.
    const name = where.missingName.replace(/\.md$/i, "");
    return { wiki: name, markdown: `${name}.md` };
  }
  const destination = where.file;
  const generated = app.fileManager.generateMarkdownLink(destination, sourcePath);
  const parsed = targetFromGeneratedLink(generated.replace(/^!/, ""));
  if (parsed) return parsed;
  const linktext = app.metadataCache.fileToLinktext(destination, sourcePath, true);
  return { wiki: linktext, markdown: `${linktext}.md` };
}

/**
 * Cambia en toda la bóveda los enlaces a `target` para que apunten a `destination`.
 */
export async function repairTarget(
  app: App,
  target: BrokenTarget,
  destination: RepairDestination,
  options: RepairOptions,
): Promise<RepairResult> {
  const rewritten = await rewriteOccurrences(app, target.occurrences, (sourcePath) => {
    const newTarget = newTargetFor(app, destination, sourcePath);
    return (original, { inTable }) =>
      rewriteLinkTarget(original, newTarget, { keepText: options.keepText, escapePipe: inTable });
  });
  const result: RepairResult = { ...rewritten, aliasAdded: false };

  if (options.addAlias && "file" in destination) {
    await app.fileManager.processFrontMatter(destination.file, (frontmatter: Record<string, unknown>) => {
      const aliases = withAlias(frontmatter.aliases, targetName(target.name));
      if (!aliases) return;
      frontmatter.aliases = aliases;
      result.aliasAdded = true;
    });
  }

  return result;
}
