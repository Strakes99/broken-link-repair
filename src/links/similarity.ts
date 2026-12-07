// Parecido entre el nombre de un enlace roto y las notas existentes.
// Sin dependencias de Obsidian, para poder probarlo.

/** Diferencia máxima de letras para mostrar siempre una nota como sugerencia. */
export const NEAR_DISTANCE = 2;
/** Sugerencias que se muestran como mínimo cuando hay notas razonablemente parecidas. */
export const MIN_SUGGESTIONS = 5;

export interface NoteCandidate {
  path: string;
  /** Nombre de la nota, sin extensión. */
  name: string;
  /** Aliases de la propiedad `aliases`. */
  aliases: string[];
  /**
   * `true` si la nota aún no existe: es otro destino roto, enlazado desde alguna nota.
   * En ese caso `path` es el destino tal como se escribe en los enlaces, sin `.md`.
   */
  missing?: boolean;
}

export interface Suggestion {
  candidate: NoteCandidate;
  /** Letras de diferencia con el nombre o alias más parecido. */
  distance: number;
  /** Texto de la nota con el que se comparó: su nombre o uno de sus aliases. */
  matched: string;
  /** `true` si coincidió con un alias y no con el nombre. */
  byAlias: boolean;
  /**
   * `true` si el parecido es tan alto que el enlace roto es probablemente una errata de esta
   * nota: una o dos letras de diferencia, o un nombre contenido en el otro.
   */
  likely: boolean;
}

/** Un texto normalizado junto al recuento de sus letras. */
interface PreparedText {
  text: string;
  letters: Uint8Array;
}

const LETTER_BINS = 32;

/** Cuántas veces aparece cada letra, repartidas en un número fijo de casillas. */
function countLetters(text: string): Uint8Array {
  const letters = new Uint8Array(LETTER_BINS);
  for (let i = 0; i < text.length; i++) letters[text.charCodeAt(i) % LETTER_BINS]++;
  return letters;
}

/**
 * Cota inferior de las letras de diferencia, mucho más barata que calcularlas: dos textos
 * no pueden estar más cerca que la cantidad de letras que a uno le sobran respecto al otro.
 */
function minimumDistance(a: Uint8Array, b: Uint8Array): number {
  let extraA = 0;
  let extraB = 0;
  for (let i = 0; i < LETTER_BINS; i++) {
    const difference = a[i] - b[i];
    if (difference > 0) extraA += difference;
    else extraB -= difference;
  }
  return Math.max(extraA, extraB);
}

function prepareText(text: string): PreparedText {
  const normalized = normalizeName(text);
  return { text: normalized, letters: countLetters(normalized) };
}

/** Textos preparados de cada nota, para no recalcularlos en cada comparación. */
const preparedTexts = new WeakMap<NoteCandidate, PreparedText[]>();

function textsOf(candidate: NoteCandidate): PreparedText[] {
  let texts = preparedTexts.get(candidate);
  if (!texts) {
    texts = [candidate.name, ...candidate.aliases].map(prepareText);
    preparedTexts.set(candidate, texts);
  }
  return texts;
}

/** Minúsculas, sin acentos y con los espacios unificados. */
export function normalizeName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Letras de diferencia entre dos textos: cada inserción, borrado o sustitución cuenta uno,
 * y el intercambio de dos letras contiguas (`Alxe`/`Alex`) también cuenta uno.
 * Con `limit`, deja de calcular en cuanto la diferencia lo supera y devuelve `limit + 1`.
 */
export function editDistance(a: string, b: string, limit = Infinity): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;

  // Tres filas reutilizadas entre llamadas: esta función se ejecuta millones de veces.
  const width = b.length + 1;
  if (rows[0].length < width) rows = [new Int32Array(width * 2), new Int32Array(width * 2), new Int32Array(width * 2)];
  let [previous2, previous, current] = rows;
  for (let j = 0; j < width; j++) previous[j] = j;

  for (let i = 1; i <= a.length; i++) {
    const charA = a.charCodeAt(i - 1);
    current[0] = i;
    let rowMinimum = i;
    for (let j = 1; j <= b.length; j++) {
      const charB = b.charCodeAt(j - 1);
      let value = previous[j - 1] + (charA === charB ? 0 : 1);
      if (previous[j] + 1 < value) value = previous[j] + 1;
      if (current[j - 1] + 1 < value) value = current[j - 1] + 1;
      if (i > 1 && j > 1 && charA === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === charB && previous2[j - 2] + 1 < value) {
        value = previous2[j - 2] + 1;
      }
      current[j] = value;
      if (value < rowMinimum) rowMinimum = value;
    }
    // Si toda la fila supera el límite, el resultado final también lo hará.
    if (rowMinimum > limit) return limit + 1;
    const recycled = previous2;
    previous2 = previous;
    previous = current;
    current = recycled;
  }
  return previous[b.length];
}

let rows = [new Int32Array(64), new Int32Array(64), new Int32Array(64)];

/**
 * Notas sugeridas para un nombre roto, de más a menos parecida.
 * Entran siempre todas las que están a una o dos letras de diferencia; si son menos de
 * cinco, se completa hasta cinco con las siguientes más parecidas, sin llegar a incluir
 * notas que no tienen nada que ver. `skip` es un candidato que no debe compararse (el propio destino).
 */
export function rankCandidates(brokenName: string, candidates: NoteCandidate[], skip?: NoteCandidate): Suggestion[] {
  const broken = normalizeName(brokenName);
  if (!broken) return [];
  const brokenLetters = countLetters(broken);

  const near: Suggestion[] = [];
  const rest: Array<Suggestion & { score: number }> = [];

  for (const candidate of candidates) {
    if (candidate === skip) continue;
    // De los textos de la nota (nombre y aliases) se queda el más parecido al nombre roto.
    let best: (Suggestion & { score: number; near: boolean }) | null = null;
    const texts = textsOf(candidate);
    for (let index = 0; index < texts.length; index++) {
      const normalized = texts[index].text;
      if (!normalized) continue;
      const shortest = Math.min(broken.length, normalized.length);
      const longest = Math.max(broken.length, normalized.length);
      // Un nombre contenido en el otro (`Alex` en `Lord Alex`) es buen candidato aunque difiera en muchas letras.
      const contained = shortest >= 3 && (broken.includes(normalized) || normalized.includes(broken));
      // Si la diferencia de longitud ya descarta el texto, no hace falta comparar letra a letra.
      const lengthGap = longest - shortest;
      if (!contained && lengthGap > NEAR_DISTANCE && lengthGap > longest / 2) continue;

      // Más allá de la mitad de las letras ya no interesa la cifra exacta, salvo si un nombre contiene al otro.
      const limit = contained ? Infinity : Math.max(NEAR_DISTANCE, Math.floor(longest / 2));
      if (minimumDistance(brokenLetters, texts[index].letters) > limit) continue;
      const distance = editDistance(broken, normalized, limit);
      const near = distance <= NEAR_DISTANCE && distance < shortest;
      if (!near && !contained && distance > longest / 2) continue;
      const score = near ? distance : contained ? NEAR_DISTANCE + 0.5 : distance;
      if (!best || score < best.score) {
        best = {
          candidate,
          distance,
          matched: index === 0 ? candidate.name : candidate.aliases[index - 1],
          byAlias: index > 0,
          likely: near || contained,
          score,
          near,
        };
      }
    }
    if (!best) continue;
    const { score, near: isNear, ...suggestion }: Suggestion & { score: number; near: boolean } = best;
    if (isNear) near.push(suggestion);
    else rest.push({ ...suggestion, score });
  }

  // A igual parecido, las notas que existen van antes que las que aún no se han creado.
  const byName = (a: Suggestion, b: Suggestion) =>
    Number(a.candidate.missing ?? false) - Number(b.candidate.missing ?? false)
    || a.candidate.name.localeCompare(b.candidate.name);
  near.sort((a, b) => a.distance - b.distance || byName(a, b));
  rest.sort((a, b) => a.score - b.score || byName(a, b));

  const missing = Math.max(0, MIN_SUGGESTIONS - near.length);
  const fill = rest.slice(0, missing).map(({ score: _score, ...suggestion }) => suggestion);
  return [...near, ...fill];
}
