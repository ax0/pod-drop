import * as esbuild from "https://deno.land/x/esbuild@v0.20.1/mod.js";
import { denoPlugins } from "jsr:@luca/esbuild-deno-loader@0.9";
import { polyfillNode } from "npm:esbuild-plugin-polyfill-node";


esbuild.build({
  entryPoints: ["src/index.ts"],
  outdir: "public/",
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "esnext",
  minify: true,
  sourcemap: true,
  treeShaking: true,

  plugins: [ polyfillNode(), ...denoPlugins()]
});
await esbuild.stop();
