// Aplica una reescritura a un conjunto de enlaces repartidos por la bóveda.
// La comparten la reparación de enlaces rotos y la corrección de mayúsculas de los aliases.
import { App } from "obsidian";
import { applyEdits, replaceInValue, TextEdit } from "./rewrite";
import { LinkOccurrence } from "./scan";

/** Devuelve el enlace reescrito, o `null` si no se debe o no se puede cambiar. */
export type LinkRewrite = (original: string, context: { inTable: boolean }) => string | null;

export interface RewriteResult {
  /** Enlaces cambiados. */
  applied: number;
  /** Enlaces que no se pudieron cambiar porque su nota cambió o ya no existe. */
  skipped: number;
  /** Notas modificadas. */
  files: number;
}

/**
 * Reescribe cada enlace en su nota. `rewriteFor` da la reescritura para los enlaces de una
 * nota concreta, porque el resultado puede depender de desde dónde se enlaza.
 */
export async function rewriteOccurrences(
  app: App,
  occurrences: LinkOccurrence[],
  rewriteFor: (sourcePath: string) => LinkRewrite,
): Promise<RewriteResult> {
  const result: RewriteResult = { applied: 0, skipped: 0, files: 0 };

  const bySource = new Map<string, LinkOccurrence[]>();
  for (const occurrence of occurrences) {
    const list = bySource.get(occurrence.sourcePath) ?? [];
    list.push(occurrence);
    bySource.set(occurrence.sourcePath, list);
  }

  for (const [sourcePath, list] of bySource) {
    const file = app.vault.getFileByPath(sourcePath);
    if (!file) {
      result.skipped += list.length;
      continue;
    }
    const rewrite = rewriteFor(sourcePath);
    let changed = 0;

    // Enlaces del texto de la nota: por posición, comprobando que el texto sigue ahí.
    const inText = list.filter((occurrence) => occurrence.position);
    if (inText.length) {
      let applied = 0;
      await app.vault.process(file, (data) => {
        const edits: TextEdit[] = [];
        for (const occurrence of inText) {
          const { start, end } = occurrence.position!;
          // Dentro de una tabla, la barra del texto visible tiene que ir escapada.
          const line = data.slice(data.lastIndexOf("\n", start - 1) + 1, start);
          const replacement = rewrite(occurrence.original, { inTable: line.trimStart().startsWith("|") });
          if (replacement !== null) edits.push({ start, end, expected: occurrence.original, replacement });
        }
        const edited = applyEdits(data, edits);
        applied = edited.applied;
        return edited.text;
      });
      changed += applied;
      result.skipped += inText.length - applied;
    }

    // Enlaces de propiedades: se sustituye el texto del enlace dentro de su propiedad.
    const inProperties = list.filter((occurrence) => !occurrence.position);
    if (inProperties.length) {
      let applied = 0;
      await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
        // Varias apariciones iguales en la misma propiedad se cambian de una vez.
        const pending = new Map<string, { key: string; original: string; count: number }>();
        for (const occurrence of inProperties) {
          const key = occurrence.frontmatterKey ?? "";
          const id = `${key}\n${occurrence.original}`;
          const entry = pending.get(id) ?? { key, original: occurrence.original, count: 0 };
          entry.count++;
          pending.set(id, entry);
        }
        for (const { key, original, count } of pending.values()) {
          const replacement = rewrite(original, { inTable: false });
          if (replacement === null || !(key in frontmatter)) continue;
          const replaced = replaceInValue(frontmatter[key], original, replacement);
          if (!replaced.count) continue;
          frontmatter[key] = replaced.value;
          applied += Math.min(count, replaced.count);
        }
      });
      changed += applied;
      result.skipped += inProperties.length - applied;
    }

    result.applied += changed;
    if (changed) result.files++;
  }

  return result;
}
