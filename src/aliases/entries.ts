// Aliases de una nota: los de su propiedad `aliases` y los textos con los que se la enlaza.
// Sin dependencias de Obsidian, para poder probarlo.
import { LinkOccurrence } from "../links/scan";

/** Un enlace a la nota que lleva texto propio (`[[Alex|el herrero]]`). */
export interface AliasUse extends LinkOccurrence {
  /** El texto visible del enlace. */
  text: string;
}

/** Una forma concreta de escribir un alias, con los enlaces que la usan. */
export interface AliasVariant {
  text: string;
  uses: AliasUse[];
}

export interface AliasEntry {
  /** Clave de agrupación: el alias sin distinguir mayúsculas ni espacios sobrantes. */
  key: string;
  /** Forma que se muestra: la de la propiedad si está, y si no la más usada en los enlaces. */
  label: string;
  /** `true` si el alias está en la propiedad `aliases` de la nota. */
  inProperty: boolean;
  /** Formas en que aparece escrito en los enlaces, de más a menos usada. */
  variants: AliasVariant[];
  /** Enlaces que usan el alias, en cualquiera de sus formas. */
  count: number;
}

/** Clave de un alias: sin distinguir mayúsculas ni espacios sobrantes. */
export function aliasKey(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Lista única de aliases de una nota. Un texto visible igual al nombre de la nota no
 * cuenta como alias. Van primero los más usados.
 */
export function buildAliasEntries(noteName: string, propertyAliases: string[], uses: AliasUse[]): AliasEntry[] {
  const nameKey = aliasKey(noteName);
  const entries = new Map<string, AliasEntry>();

  for (const alias of propertyAliases) {
    const key = aliasKey(alias);
    if (!key || entries.has(key)) continue;
    entries.set(key, { key, label: alias.trim(), inProperty: true, variants: [], count: 0 });
  }

  for (const use of uses) {
    const text = use.text.trim();
    const key = aliasKey(text);
    if (!key || key === nameKey) continue;
    let entry = entries.get(key);
    if (!entry) {
      entry = { key, label: text, inProperty: false, variants: [], count: 0 };
      entries.set(key, entry);
    }
    let variant = entry.variants.find((candidate) => candidate.text === text);
    if (!variant) {
      variant = { text, uses: [] };
      entry.variants.push(variant);
    }
    variant.uses.push(use);
    entry.count++;
  }

  for (const entry of entries.values()) {
    entry.variants.sort((a, b) => b.uses.length - a.uses.length || a.text.localeCompare(b.text));
    if (!entry.inProperty && entry.variants.length) entry.label = entry.variants[0].text;
  }
  return [...entries.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Formas del alias escritas distinto de la correcta (`Lord alex` cuando la propiedad dice `Lord Alex`). */
export function mismatchedVariants(entry: AliasEntry): AliasVariant[] {
  return entry.variants.filter((variant) => variant.text !== entry.label);
}

/** Aliases que se usan en enlaces pero no están en la propiedad. */
export function missingAliases(entries: AliasEntry[]): AliasEntry[] {
  return entries.filter((entry) => !entry.inProperty);
}
