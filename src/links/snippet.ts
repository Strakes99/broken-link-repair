// Fragmento de texto alrededor de un enlace, para mostrarlo como vista previa.
// Sin dependencias de Obsidian, para poder probarlo.

export interface Snippet {
  before: string;
  match: string;
  after: string;
}

/**
 * Texto que rodea a un enlace dentro de su misma línea, recortado a `radius` caracteres
 * por cada lado (con puntos suspensivos donde se recorta).
 */
export function snippetAround(text: string, start: number, end: number, radius = 120): Snippet {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", end);
  const lineEnd = nextBreak < 0 ? text.length : nextBreak;

  const from = Math.max(lineStart, start - radius);
  const to = Math.min(lineEnd, end + radius);
  const before = text.slice(from, start).replace(/^\s+/, "");
  const after = text.slice(end, to).replace(/\s+$/, "");
  return {
    before: (from > lineStart ? "…" : "") + before,
    match: text.slice(start, end),
    after: after + (to < lineEnd ? "…" : ""),
  };
}

/** Nombre de una nota a partir de su ruta: sin carpetas ni `.md`. */
export function noteNameFromPath(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.replace(/\.md$/i, "");
}
