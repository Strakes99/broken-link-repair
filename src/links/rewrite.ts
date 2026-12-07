// Reescritura del destino de un enlace. Sin dependencias de Obsidian, para poder probarlo.
import { targetName } from "./parse";

/** Cómo se escribe la nota de destino en cada estilo de enlace. */
export interface NewTarget {
  /** Para wikilinks: nombre o ruta sin extensión (`Alex`, `Personajes/Alex`). */
  wiki: string;
  /** Para enlaces markdown: ruta con extensión (`Alex.md`, `Personajes/Alex.md`). */
  markdown: string;
}

const WIKILINK = /^(!?\[\[)([^\]|#]*?)(#[^\]|]*?)?(\\?\|[\s\S]*)?(\]\])$/;
const MARKDOWN_LINK = /^(!?\[)([\s\S]*)(\]\()(<[^>]*>|\S*?)((?:\s+(?:"[^"]*"|'[^']*'))?\s*\))$/;

export interface RewriteOptions {
  /**
   * Conserva el nombre antiguo como texto visible: `[[Barov]]` pasa a `[[Barov von Zarovich|Barov]]`.
   * Solo afecta a los wikilinks sin texto propio, sin sección y que no son embeds.
   */
  keepText?: boolean;
  /** Escribe la barra del texto visible como `\|`, necesario dentro de una tabla. */
  escapePipe?: boolean;
}

/**
 * Cambia la nota a la que apunta un enlace, tal como está escrito en el documento.
 * Conserva el estilo (wikilink o markdown), la sección, el texto visible y el `!` de los embeds.
 * Devuelve `null` si el texto no es un enlace reconocible.
 */
export function rewriteLinkTarget(original: string, target: NewTarget, options: RewriteOptions = {}): string | null {
  const wiki = WIKILINK.exec(original);
  if (wiki) {
    const [, open, oldPath, subpath = "", display = "", close] = wiki;
    let text = display;
    const oldName = targetName(oldPath.trim());
    if (options.keepText && !display && !subpath && !open.startsWith("!") && oldName && oldName !== target.wiki) {
      text = `${options.escapePipe ? "\\|" : "|"}${oldName}`;
    }
    return `${open}${target.wiki}${subpath}${text}${close}`;
  }

  const markdown = MARKDOWN_LINK.exec(original);
  if (markdown) {
    const [, open, text, middle, destination, end] = markdown;
    const angled = destination.startsWith("<");
    const inner = angled ? destination.slice(1, -1) : destination;
    const hash = inner.indexOf("#");
    const subpath = hash < 0 ? "" : inner.slice(hash);
    const path = angled ? target.markdown : target.markdown.replace(/ /g, "%20");
    const rewritten = angled ? `<${path}${subpath}>` : `${path}${subpath}`;
    return `${open}${text}${middle}${rewritten}${end}`;
  }

  return null;
}

/**
 * Saca el destino de un enlace recién generado por Obsidian (`[[Gente/Alex]]`, `[Alex](Gente/Alex.md)`),
 * que ya viene escrito según el ajuste de enlaces del usuario, en las dos formas que hacen falta.
 */
export function targetFromGeneratedLink(generated: string): NewTarget | null {
  let path: string;
  const wiki = WIKILINK.exec(generated);
  const markdown = wiki ? null : MARKDOWN_LINK.exec(generated);
  if (wiki) {
    path = wiki[2];
  } else if (markdown) {
    const destination = markdown[4];
    const angled = destination.startsWith("<");
    const withoutSubpath = (angled ? destination.slice(1, -1) : destination).split("#")[0];
    path = withoutSubpath;
    if (!angled) {
      try {
        path = decodeURI(withoutSubpath);
      } catch {
        // Si no se puede decodificar, se usa tal cual.
      }
    }
  } else {
    return null;
  }
  path = path.trim();
  if (!path) return null;
  const withoutExtension = /\.md$/i.test(path) ? path.slice(0, -3) : path;
  return { wiki: withoutExtension, markdown: `${withoutExtension}.md` };
}

/**
 * Sustituye un texto dentro de un valor de propiedad, que puede ser un texto, una lista
 * o un objeto anidado. Devuelve el valor nuevo y cuántas sustituciones hizo.
 */
export function replaceInValue(value: unknown, search: string, replacement: string): { value: unknown; count: number } {
  if (typeof value === "string") {
    const parts = value.split(search);
    return { value: parts.join(replacement), count: parts.length - 1 };
  }
  if (Array.isArray(value)) {
    let count = 0;
    const items = value.map((item) => {
      const result = replaceInValue(item, search, replacement);
      count += result.count;
      return result.value;
    });
    return { value: items, count };
  }
  if (value && typeof value === "object") {
    let count = 0;
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const result = replaceInValue(item, search, replacement);
      count += result.count;
      copy[key] = result.value;
    }
    return { value: copy, count };
  }
  return { value, count: 0 };
}

/**
 * Lista de aliases con uno más. Acepta lo que haya en la propiedad (nada, un texto o una lista).
 * Devuelve `null` si el alias ya estaba, sin distinguir mayúsculas.
 */
export function withAlias(existing: unknown, alias: string): string[] | null {
  const list = Array.isArray(existing)
    ? existing.filter((item) => item !== null && item !== undefined).map(String)
    : typeof existing === "string" && existing.trim() ? [existing] : [];
  const wanted = alias.trim();
  if (!wanted || list.some((item) => item.trim().toLowerCase() === wanted.toLowerCase())) return null;
  return [...list, wanted];
}

/**
 * Texto visible que el autor escribió en un enlace: `el herrero` en `[[Alex|el herrero]]`
 * o en `[el herrero](Alex.md)`. Devuelve `null` si el enlace no lleva texto propio o es un
 * embed, donde lo que sigue a la barra es un tamaño y no un texto.
 */
export function linkDisplayText(original: string): string | null {
  if (original.startsWith("!")) return null;
  const wiki = WIKILINK.exec(original);
  if (wiki) {
    const display = wiki[4];
    if (!display) return null;
    return display.replace(/^\\?\|/, "").trim() || null;
  }
  const markdown = MARKDOWN_LINK.exec(original);
  if (markdown) return markdown[2].trim() || null;
  return null;
}

/**
 * Cambia el texto visible de un enlace que ya lo tiene, sin tocar el destino.
 * Devuelve `null` si el enlace no lleva texto propio.
 */
export function rewriteLinkDisplay(original: string, text: string): string | null {
  if (linkDisplayText(original) === null) return null;
  const wiki = WIKILINK.exec(original);
  if (wiki) {
    const [, open, path, subpath = "", display = "", close] = wiki;
    const separator = display.startsWith("\\") ? "\\|" : "|";
    return `${open}${path}${subpath}${separator}${text}${close}`;
  }
  const markdown = MARKDOWN_LINK.exec(original);
  if (markdown) {
    const [, open, , middle, destination, end] = markdown;
    return `${open}${text}${middle}${destination}${end}`;
  }
  return null;
}

/** Un cambio de texto en una posición concreta del documento. */
export interface TextEdit {
  start: number;
  end: number;
  /** Texto que debe haber ahora en esa posición; si no coincide, el cambio se salta. */
  expected: string;
  replacement: string;
}

export interface EditResult {
  text: string;
  applied: number;
  skipped: number;
}

/**
 * Aplica varios cambios a un texto. Cada uno solo se aplica si en su posición sigue
 * estando el texto esperado, de modo que un documento modificado entretanto no se estropea.
 */
export function applyEdits(text: string, edits: TextEdit[]): EditResult {
  const ordered = [...edits].sort((a, b) => b.start - a.start);
  let result = text;
  let applied = 0;
  let skipped = 0;
  let limit = text.length;
  for (const edit of ordered) {
    const valid = edit.start >= 0 && edit.end <= limit && edit.start <= edit.end
      && text.slice(edit.start, edit.end) === edit.expected;
    if (!valid) {
      skipped++;
      continue;
    }
    result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
    limit = edit.start;
    applied++;
  }
  return { text: result, applied, skipped };
}
