// Fuentes extra de enlaces rotos: otros plugins que tienen sus propios enlaces, que Obsidian
// no indexa, y los entregan a Broken Link Repair para listarlos, sugerir y reparar.
// Broken Link Repair no conoce su sintaxis: la fuente detecta, da candidatos y reescribe.
// Sin dependencias de Obsidian. Esta interfaz es pública: la implementan otros plugins.

/** Versión de la interfaz. Sube cuando cambia de forma incompatible. */
export const PROVIDER_API_VERSION = 1;

/** Evento del espacio de trabajo con el que Broken Link Repair anuncia su API al cargarse. */
export const API_READY_EVENT = "broken-link-repair:ready";
/** Evento con el que una fuente pide la API si se cargó después: lleva una función que la recibe. */
export const API_REQUEST_EVENT = "broken-link-repair:request-api";

/** Un tipo de enlace de la fuente (hechizo, criatura…). */
export interface ProviderKind {
  id: string;
  /** Nombre en singular y en plural, en inglés y en minúsculas: `spell`, `spells`. */
  label: string;
  pluralLabel: string;
}

/** Una aparición de un enlace roto de la fuente dentro de una nota. */
export interface ProviderOccurrence {
  sourcePath: string;
  /** El enlace tal como está escrito, para mostrarlo y resaltarlo. */
  original: string;
  /** Posición en el texto de la nota (desplazamientos en caracteres; `line` empieza en 0). */
  position?: { start: number; end: number; line?: number };
  /** Propiedad que lo contiene, si está en las propiedades de la nota. */
  frontmatterKey?: string;
}

/** Un nombre al que apuntan enlaces de la fuente sin que exista nada con ese nombre. */
export interface ProviderTarget {
  /** `id` de uno de los `kinds` de la fuente. */
  kind: string;
  /** El nombre tal como se escribe más a menudo. */
  name: string;
  occurrences: ProviderOccurrence[];
}

/** Algo que sí existe y a lo que un enlace de ese tipo podría apuntar. */
export interface ProviderCandidate {
  /** Identificador estable dentro de la fuente y del tipo (la ruta de una nota, un id…). */
  id: string;
  name: string;
  /** Otros nombres por los que se encuentra. */
  aliases?: string[];
}

export interface ProviderRepairRequest {
  kind: string;
  /** El nombre roto. */
  name: string;
  occurrences: ProviderOccurrence[];
  /** A dónde deben apuntar: un candidato que existe (`id`) o solo un nombre, si aún no existe. */
  destination: { id?: string; name: string };
  /** Conservar el nombre roto como texto visible del enlace. */
  keepText: boolean;
}

export interface ProviderRepairResult {
  applied: number;
  skipped: number;
  files: number;
}

export interface BrokenLinkProvider {
  /** Identificador único: el id del plugin que la ofrece. */
  id: string;
  /** Nombre para mostrar: `Strakes TTRPG`. */
  name: string;
  kinds: ProviderKind[];
  /** Enlaces rotos de la fuente en toda la bóveda. */
  scan(): Promise<ProviderTarget[]>;
  /** Lo que existe de un tipo, para sugerir y para elegir. */
  candidates(kind: string): Promise<ProviderCandidate[]>;
  /** Reescribe los enlaces para que apunten al destino. */
  repair(request: ProviderRepairRequest): Promise<ProviderRepairResult>;
}

/** Lo que Broken Link Repair entrega a las fuentes. */
export interface BrokenLinkRepairApi {
  version: number;
  /** Registra la fuente. Devuelve una función que la retira (llamarla al descargar el plugin). */
  registerProvider(provider: BrokenLinkProvider): () => void;
  /** Avisa de que los enlaces rotos de la fuente pueden haber cambiado. */
  providerChanged(id: string): void;
}
