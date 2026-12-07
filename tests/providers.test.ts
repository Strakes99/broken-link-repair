import assert from "node:assert/strict";
import { test } from "node:test";
import { isProvider, ProviderRegistry } from "../src/providers/registry";
import { BrokenLinkProvider, PROVIDER_API_VERSION } from "../src/providers/types";

const provider = (id = "otro-plugin"): BrokenLinkProvider => ({
  id,
  name: "Otro plugin",
  kinds: [{ id: "spell", label: "spell", pluralLabel: "spells" }],
  scan: async () => [],
  candidates: async () => [],
  repair: async () => ({ applied: 0, skipped: 0, files: 0 }),
});

test("isProvider rechaza lo que no tiene la forma de una fuente", () => {
  assert.equal(isProvider(provider()), true);
  assert.equal(isProvider(null), false);
  assert.equal(isProvider({ ...provider(), id: "" }), false);
  assert.equal(isProvider({ ...provider(), scan: undefined }), false);
  assert.equal(isProvider({ ...provider(), kinds: [{ id: "spell" }] }), false);
});

test("el registro añade y retira fuentes, y avisa de cada cambio", () => {
  const registry = new ProviderRegistry();
  let changes = 0;
  const stop = registry.onChange(() => changes++);

  const unregister = registry.api.registerProvider(provider());
  assert.deepEqual(registry.list().map((p) => p.id), ["otro-plugin"]);
  assert.equal(changes, 1);

  registry.api.providerChanged("otro-plugin");
  registry.api.providerChanged("desconocido");
  assert.equal(changes, 2);

  unregister();
  unregister();
  assert.deepEqual(registry.list(), []);
  assert.equal(changes, 3);

  stop();
  registry.register(provider());
  assert.equal(changes, 3);
});

test("registrar otra fuente con el mismo id sustituye a la anterior", () => {
  const registry = new ProviderRegistry();
  const first = provider();
  const second = { ...provider(), name: "Otro plugin 2" };
  const unregisterFirst = registry.register(first);
  registry.register(second);
  // La función de la primera ya no retira nada: la registrada es la segunda.
  unregisterFirst();
  assert.equal(registry.get("otro-plugin")?.name, "Otro plugin 2");
});

test("el registro rechaza una fuente mal formada y publica su versión", () => {
  const registry = new ProviderRegistry();
  assert.throws(() => registry.api.registerProvider({ id: "x" } as unknown as BrokenLinkProvider));
  assert.equal(registry.api.version, PROVIDER_API_VERSION);
});
