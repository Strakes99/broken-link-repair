import assert from "node:assert/strict";
import { test } from "node:test";
import { addIgnored, countIgnored, IgnoredPairs, isIgnored, readIgnored, readIgnoredTargets, removeIgnored, renameIgnored } from "../src/ignored";
import { noteNameFromPath, snippetAround } from "../src/links/snippet";

test("las parejas ignoradas son por destino roto y nota, no por destino entero", () => {
  const ignored: IgnoredPairs = {};
  assert.equal(addIgnored(ignored, "atraxia", "Ataxia.md"), true);
  assert.equal(addIgnored(ignored, "atraxia", "Ataxia.md"), false);
  assert.equal(isIgnored(ignored, "atraxia", "Ataxia.md"), true);
  assert.equal(isIgnored(ignored, "atraxia", "Atrax.md"), false);
  assert.equal(isIgnored(ignored, "axel", "Ataxia.md"), false);
});

test("renameIgnored sigue a la nota cuando cambia de ruta", () => {
  const ignored: IgnoredPairs = { atraxia: ["Ataxia.md"], otro: ["Ataxia.md", "Zed.md"] };
  assert.equal(renameIgnored(ignored, "Ataxia.md", "Males/Ataxia.md"), true);
  assert.deepEqual(ignored, { atraxia: ["Males/Ataxia.md"], otro: ["Males/Ataxia.md", "Zed.md"] });
  assert.equal(renameIgnored(ignored, "Nada.md", "Algo.md"), false);
});

test("readIgnored descarta datos guardados con forma inesperada", () => {
  assert.deepEqual(readIgnored(undefined), {});
  assert.deepEqual(readIgnored(["x"]), {});
  assert.deepEqual(readIgnored({ a: ["A.md", 3], b: "B.md", c: [] }), { a: ["A.md"] });
});

test("snippetAround devuelve la línea del enlace con el enlace aparte", () => {
  const text = "Primera línea.\nVi a [[Axel]] en la plaza.\nÚltima.";
  const start = text.indexOf("[[Axel]]");
  assert.deepEqual(snippetAround(text, start, start + 8), {
    before: "Vi a ",
    match: "[[Axel]]",
    after: " en la plaza.",
  });
});

test("snippetAround recorta las líneas largas con puntos suspensivos", () => {
  const text = `${"a".repeat(50)} [[Axel]] ${"b".repeat(50)}`;
  const start = text.indexOf("[[Axel]]");
  const snippet = snippetAround(text, start, start + 8, 10);
  assert.equal(snippet.before, `…${"a".repeat(9)} `);
  assert.equal(snippet.after, ` ${"b".repeat(9)}…`);
});

test("noteNameFromPath quita carpetas y extensión", () => {
  assert.equal(noteNameFromPath("Campaña/Acto F/Ernst Larnak.md"), "Ernst Larnak");
  assert.equal(noteNameFromPath("Suelta.md"), "Suelta");
});

test("removeIgnored quita la pareja y limpia el destino vacío", () => {
  const ignored: IgnoredPairs = { atraxia: ["Ataxia.md", "Atrax.md"], axel: ["Alex.md"] };
  assert.equal(countIgnored(ignored), 3);
  assert.equal(removeIgnored(ignored, "atraxia", "Ataxia.md"), true);
  assert.equal(removeIgnored(ignored, "atraxia", "Ataxia.md"), false);
  assert.equal(removeIgnored(ignored, "axel", "Alex.md"), true);
  assert.deepEqual(ignored, { atraxia: ["Atrax.md"] });
  assert.equal(countIgnored(ignored), 1);
});

test("readIgnoredTargets descarta datos inesperados y duplicados", () => {
  assert.deepEqual(readIgnoredTargets(undefined), []);
  assert.deepEqual(readIgnoredTargets({ a: 1 }), []);
  assert.deepEqual(readIgnoredTargets(["atraxia", 3, "", "atraxia", "zed"]), ["atraxia", "zed"]);
});
