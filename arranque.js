// Para paneles que solo aceptan un archivo principal, sin comando personalizado.
import { existsSync } from "node:fs";
import { build } from "esbuild";

if (existsSync(".env")) process.loadEnvFile(".env");
await build({ entryPoints: ["client.js"], bundle: true, outfile: "web/app.js" });
await import("./install-voices.js");
await import("./pterodactyl.js");
