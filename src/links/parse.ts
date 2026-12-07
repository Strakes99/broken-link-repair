// Lectura del destino de un enlace. Sin dependencias de Obsidian, para poder probarlo.

/**
 * Extensiones de archivos que no son notas: los adjuntos que abre Obsidian y los archivos
 * de código, datos y ofimática que se suelen enlazar desde un README o una guía.
 * Es una lista cerrada, y no "cualquier extensión", para no descartar notas con punto
 * en el nombre (`Dr. Extraño`, `Versión 1.2`, `Sr.Smith`).
 */
const NON_NOTE_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "bmp", "svg", "webp", "avif", "ico", "tif", "tiff", "heic",
  "mp3", "wav", "m4a", "ogg", "3gp", "flac", "aac",
  "webm", "mp4", "mov", "mkv", "ogv", "avi",
  "pdf", "canvas", "base",
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "css", "scss", "html", "htm", "xml",
  "yaml", "yml", "toml", "ini", "lock", "sh", "bat", "ps1", "py", "rb", "go", "rs", "java",
  "c", "h", "cpp", "cs", "php", "lua", "sql",
  "txt", "csv", "tsv", "log", "rtf",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "epub",
  "zip", "rar", "7z", "gz", "tar",
  "smap",
]);

export interface LinkTarget {
  /** Ruta o nombre de la nota, sin la sección. */
  path: string;
  /** Sección o bloque con su `#` (`#Sección`, `#^bloque`), o cadena vacía. */
  subpath: string;
}

/** Separa `Axel#Sección` en ruta y sección. */
export function splitLinktext(linktext: string): LinkTarget {
  const clean = linktext.replace(/\u00a0/g, " ");
  const hash = clean.indexOf("#");
  if (hash < 0) return { path: clean.trim(), subpath: "" };
  return { path: clean.slice(0, hash).trim(), subpath: clean.slice(hash) };
}

/** Quita la extensión `.md` del final, si la lleva. */
export function stripMdExtension(path: string): string {
  return /\.md$/i.test(path) ? path.slice(0, -3) : path;
}

/**
 * `false` si la ruta no puede ser una nota de la bóveda: apunta a un adjunto o a un archivo
 * de otro tipo, o pasa por una carpeta oculta (`.obsidian/…`), que Obsidian no indexa.
 */
export function isNoteTarget(path: string): boolean {
  const segments = path.replace(/\\/g, "/").split("/");
  if (segments.some((segment) => segment.startsWith(".") && segment !== "." && segment !== "..")) return false;
  const match = /\.([a-z0-9]+)$/i.exec(path);
  return !match || !NON_NOTE_EXTENSIONS.has(match[1].toLowerCase());
}

/** Último tramo de la ruta, sin carpetas ni `.md`: el nombre que tendría la nota. */
export function targetName(path: string): string {
  const withoutExtension = stripMdExtension(path);
  const slash = withoutExtension.lastIndexOf("/");
  return slash < 0 ? withoutExtension : withoutExtension.slice(slash + 1);
}

/** Clave para agrupar un destino: sin `.md`, sin distinguir mayúsculas ni barras de inicio. */
export function targetKey(path: string): string {
  return stripMdExtension(path).replace(/\\/g, "/").replace(/^\/+/, "").trim().toLowerCase();
}
