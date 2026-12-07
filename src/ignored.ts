// Sugerencias ignoradas: parejas de destino roto y nota sugerida que el usuario descartó.
// Sin dependencias de Obsidian, para poder probarlo.

/** Por cada destino roto (su clave), las rutas de las notas que no deben sugerirse para él. */
export type IgnoredPairs = Record<string, string[]>;

export function isIgnored(ignored: IgnoredPairs, targetKey: string, notePath: string): boolean {
  return ignored[targetKey]?.includes(notePath) ?? false;
}

/** Añade la pareja. Devuelve `false` si ya estaba. */
export function addIgnored(ignored: IgnoredPairs, targetKey: string, notePath: string): boolean {
  if (isIgnored(ignored, targetKey, notePath)) return false;
  (ignored[targetKey] ??= []).push(notePath);
  return true;
}

/** Actualiza las parejas cuando una nota cambia de ruta. Devuelve `true` si cambió algo. */
export function renameIgnored(ignored: IgnoredPairs, oldPath: string, newPath: string): boolean {
  let changed = false;
  for (const paths of Object.values(ignored)) {
    const index = paths.indexOf(oldPath);
    if (index < 0) continue;
    paths[index] = newPath;
    changed = true;
  }
  return changed;
}

/** Lee las parejas de los datos guardados, descartando lo que no tenga la forma esperada. */
export function readIgnored(raw: unknown): IgnoredPairs {
  const result: IgnoredPairs = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const paths = value.filter((item): item is string => typeof item === "string");
    if (paths.length) result[key] = paths;
  }
  return result;
}

/** Quita la pareja. Devuelve `false` si no estaba. */
export function removeIgnored(ignored: IgnoredPairs, targetKey: string, notePath: string): boolean {
  const paths = ignored[targetKey];
  const index = paths?.indexOf(notePath) ?? -1;
  if (!paths || index < 0) return false;
  paths.splice(index, 1);
  if (!paths.length) delete ignored[targetKey];
  return true;
}

/** Número total de parejas ignoradas. */
export function countIgnored(ignored: IgnoredPairs): number {
  return Object.values(ignored).reduce((sum, paths) => sum + paths.length, 0);
}

/** Lee de los datos guardados la lista de destinos rotos ignorados por completo. */
export function readIgnoredTargets(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((item): item is string => typeof item === "string" && item !== ""))];
}
