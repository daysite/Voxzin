import { spawnSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { models, installed, folder } from "./models.js";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import unbzip2 from "unbzip2-stream";
import { extract } from "tar";

async function install(key) {
  if (installed(key)) return;
  const { name, hash } = models[key];
  const file = "vits-piper-" + name + ".tar.bz2";
  console.log("Descargando voz", key);
  const response = await fetch(
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/" +
      file,
    { signal: AbortSignal.timeout(120000) },
  );
  if (!response.ok) throw Error("HTTP " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw Error("SHA-256 incorrecto");
  const temp = await mkdtemp(".voices/tmp-");
  try {
    const unpack = spawnSync(
      "tar",
      ["-xjf", "-", "--strip-components=1", "--no-same-owner", "-C", temp],
      { input: bytes, timeout: 90000 },
    );
    if (unpack.status !== 0) {
      const archive = temp + "/voice.tar";
      await pipeline(
        Readable.from([bytes]),
        unbzip2(),
        createWriteStream(archive),
      );
      await extract({ file: archive, cwd: temp, strip: 1, strict: true });
      await rm(archive);
    }
    await rename(temp, folder(key));
    console.log("Voz instalada:", key);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
await mkdir(".voices", { recursive: true });
for (const key of Object.keys(models)) {
  try {
    await install(key);
  } catch (e) {
    console.warn(
      "No se pudo instalar",
      key,
      e.message,
      "Se usará la voz clásica si es necesario.",
    );
  }
}
