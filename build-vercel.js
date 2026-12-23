import { build } from "esbuild";
import { copyFile, mkdir, cp } from "node:fs/promises";
const api = (process.env.VOXZIN_API_URL || "").trim().replace(/\/$/, "");
if (api && (!api.startsWith("https://") || new URL(api).origin !== api))
  throw new Error("VOXZIN_API_URL requiere un origen HTTPS sin ruta");
await mkdir("dist", { recursive: true });
await cp("web/fonts", "dist/fonts", { recursive: true });
for (const file of [
  "index.html",
  "mark.svg",
  "dave.mp3",
  "claude.mp3",
  "daniela.mp3",
  "style.css",
  "studio.css",
])
  await copyFile("web/" + file, "dist/" + file);
await build({
  entryPoints: ["client.js"],
  bundle: true,
  minify: true,
  outfile: "dist/app.js",
  define: { VOXZIN_REMOTE: JSON.stringify(api) },
});
