import { createRequire } from "node:module";
import { models, folder } from "./models.js";
const key = process.argv[2];
const root = folder(key);
const { OfflineTts } = createRequire(import.meta.url)("sherpa-onnx-node");
const tts = new OfflineTts({
  model: {
    vits: {
      ...(key === "dave" ? { noiseScale: 0.32, noiseScaleW: 0.28 } : {}),
      model: root + "/" + models[key].name + ".onnx",
      tokens: root + "/tokens.txt",
      dataDir: root + "/espeak-ng-data",
    },
    numThreads: 2,
    provider: "cpu",
  },
});
process.on("message", ({ id, text, speed }) => {
  let pcm = null;
  try {
    const { samples, sampleRate } = tts.generate({
      text,
      sid: 0,
      speed: speed / 175,
    });
    if (samples.length && sampleRate === 22050) {
      const values = Int16Array.from(samples, (x) =>
        Math.max(-32768, Math.min(32767, Math.round(x * 32767))),
      );
      pcm = Buffer.from(values.buffer);
    }
  } catch {
    console.warn("No se pudo sintetizar una frase con", key);
  }
  process.send({ id, pcm });
});
process.on("disconnect", () => process.exit(0));
