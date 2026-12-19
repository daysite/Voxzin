import { parentPort } from "node:worker_threads";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const engine = require("mespeak");
engine.loadConfig(require("mespeak/src/mespeak_config.json"));
engine.loadVoice(require("mespeak/voices/es.json"));
parentPort.on("message", ({ text, speed, pitch }) => {
  try {
    const wav = engine.speak(text, { speed, pitch, rawdata: "buffer" });
    parentPort.postMessage(wav.subarray(44));
  } catch {
    parentPort.postMessage(null);
  }
});
