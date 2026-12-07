// Agrupación de los enlaces rotos por destino. Sin dependencias de Obsidian, para poder probarlo.
import { isNoteTarget, splitLinktext, stripMdExtension, targetKey } from "./parse";

/** Un enlace tal como lo entrega la caché de Obsidian. */
export interface RawLink {
  /** Destino del enlace, con su sección si la lleva (`Axel#Sección`). */
  link: string;
  /** Texto del enlace tal como está escrito en la nota. */
  original: string;
  /** Posición en el texto de la nota. No existe en los enlaces de propiedades. */
  position?: { start: number; end: number; line?: number };
  /** Propiedad que contiene el enlace, si está en las propiedades de la nota. */
  frontmatterKey?: string;
}

export interface SourceLinks {
  /** Ruta de la nota que contiene los enlaces. */
  path: string;
  links: RawLink[];
}

/** Un enlace dentro de una nota concreta. */
export interface LinkOccurrence extends RawLink {
  sourcePath: string;
}

/** Una aparición de un enlace roto. */
export type BrokenOccurrence = LinkOccurrence;

/** Todas las apariciones de un mismo destino sin nota. */
export interface BrokenTarget {
  /** Clave de agrupación (destino en minúsculas y sin `.md`). */
  key: string;
  /** Destino tal como se escribe más a menudo, sin `.md`. */
  name: string;
  occurrences: BrokenOccurrence[];
  /** Notas donde aparece, ordenadas por ruta. */
  sourcePaths: string[];
}

/**
 * Agrupa por destino los enlaces que no llevan a ninguna nota.
 * `resolves` dice si un destino existe visto desde la nota que lo enlaza.
 * Se ignoran los enlaces a secciones de la propia nota y a adjuntos.
 */
export function collectBrokenTargets(
  sources: SourceLinks[],
  resolves: (linkpath: string, sourcePath: string) => boolean,
): BrokenTarget[] {
  const groups = new Map<string, { spellings: Map<string, number>; occurrences: BrokenOccurrence[] }>();

  for (const source of sources) {
    for (const link of source.links) {
      const { path } = splitLinktext(link.link);
      if (!path || !isNoteTarget(path) || resolves(path, source.path)) continue;

      const key = targetKey(path);
      if (!key) continue;
      let group = groups.get(key);
      if (!group) {
        group = { spellings: new Map(), occurrences: [] };
        groups.set(key, group);
      }
      const spelling = stripMdExtension(path);
      group.spellings.set(spelling, (group.spellings.get(spelling) ?? 0) + 1);
      group.occurrences.push({ ...link, sourcePath: source.path });
    }
  }

  const targets: BrokenTarget[] = [];
  for (const [key, group] of groups) {
    let name = "";
    let most = 0;
    for (const [spelling, count] of group.spellings) {
      if (count > most) {
        name = spelling;
        most = count;
      }
    }
    const sourcePaths = [...new Set(group.occurrences.map((o) => o.sourcePath))].sort((a, b) => a.localeCompare(b));
    targets.push({ key, name, occurrences: group.occurrences, sourcePaths });
  }
  return targets.sort((a, b) => a.name.localeCompare(b.name));
}
