import esbuild from "esbuild";
import { builtinModules } from "node:module";

const prod = process.argv[2] === "production";

const banner = "/* Broken Link Repair — MIT License (see LICENSE). */";

const jsCtx = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  banner: { js: banner },
  external: [
    "obsidian", "electron",
    "@codemirror/autocomplete", "@codemirror/collab", "@codemirror/commands",
    "@codemirror/language", "@codemirror/lint", "@codemirror/search",
    "@codemirror/state", "@codemirror/view",
    "@lezer/common", "@lezer/highlight", "@lezer/lr",
    ...builtinModules,
  ],
  format: "cjs",
  target: "es2020",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  minify: prod,
  outfile: "main.js",
});

// src/styles.css es la fuente; el styles.css de la raíz es el que carga Obsidian.
const cssCtx = await esbuild.context({
  entryPoints: ["src/styles.css"],
  bundle: true,
  banner: { css: banner },
  logLevel: "info",
  minify: prod,
  outfile: "styles.css",
});

if (prod) {
  await jsCtx.rebuild();
  await cssCtx.rebuild();
  process.exit(0);
} else {
  await jsCtx.watch();
  await cssCtx.watch();
}
