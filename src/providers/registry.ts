// Registro de las fuentes extra de enlaces rotos. Sin dependencias de Obsidian, para poder probarlo.
import { BrokenLinkProvider, BrokenLinkRepairApi, PROVIDER_API_VERSION } from "./types";

/** Comprueba que lo que registra otro plugin tiene la forma de una fuente. */
export function isProvider(value: unknown): value is BrokenLinkProvider {
  if (!value || typeof value !== "object") return false;
  const provider = value as Partial<BrokenLinkProvider>;
  return typeof provider.id === "string" && provider.id !== ""
    && typeof provider.name === "string"
    && Array.isArray(provider.kinds)
    && provider.kinds.every((kind) => kind && typeof kind.id === "string" && typeof kind.label === "string" && typeof kind.pluralLabel === "string")
    && typeof provider.scan === "function"
    && typeof provider.candidates === "function"
    && typeof provider.repair === "function";
}

export class ProviderRegistry {
  private providers = new Map<string, BrokenLinkProvider>();
  private listeners = new Set<() => void>();

  /** La API que se entrega a los demás plugins. */
  readonly api: BrokenLinkRepairApi = {
    version: PROVIDER_API_VERSION,
    registerProvider: (provider) => this.register(provider),
    providerChanged: (id) => {
      if (this.providers.has(id)) this.notify();
    },
  };

  /** Registra una fuente (sustituye a otra con el mismo id). Devuelve la función que la retira. */
  register(provider: BrokenLinkProvider): () => void {
    if (!isProvider(provider)) throw new Error("Broken Link Repair: invalid provider");
    this.providers.set(provider.id, provider);
    this.notify();
    return () => {
      if (this.providers.get(provider.id) !== provider) return;
      this.providers.delete(provider.id);
      this.notify();
    };
  }

  list(): BrokenLinkProvider[] {
    return [...this.providers.values()];
  }

  get(id: string): BrokenLinkProvider | undefined {
    return this.providers.get(id);
  }

  /** Avisa cuando se añade o se retira una fuente, o cuando una dice que cambió. Devuelve cómo dejar de escuchar. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  clear(): void {
    this.providers.clear();
    this.listeners.clear();
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
