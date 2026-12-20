import { render } from "./neural.js";
import { Worker } from "node:worker_threads";

export function settings(o) {
  const bounded = (n, min, max, defaultValue) =>
    Number.isInteger(n) && n >= min && n <= max ? n : defaultValue;
  const voice = ["dave", "claude", "daniela", "classic", "peru"].includes(
    o.voice,
  )
    ? o.voice
    : "classic";
  const rate = bounded(o.rate, 60, 160, 100);
  const speed =
    o.rate === undefined
      ? [140, 175, 210].includes(o.speed)
        ? o.speed
        : 175
      : Math.round(rate * 1.75);
  return { voice, speed, pitch: bounded(o.pitch, 0, 100, 50) };
}

export function resample(pcm, factor) {
  if (factor === 1) return pcm;
  const n = pcm.length >> 1;
  const out = Buffer.alloc(Math.round(n / factor) * 2);
  for (let i = 0; i < out.length / 2; i++) {
    const pos = i * factor,
      k = Math.floor(pos);
    const a = pcm.readInt16LE(k * 2),
      b = pcm.readInt16LE(Math.min(k + 1, n - 1) * 2);
    out.writeInt16LE(Math.round(a + (b - a) * (pos - k)), i * 2);
  }
  return out;
}

export function peruEnabled() {
  return !!(
    process.env.AZURE_SPEECH_KEY &&
    /^[a-z0-9]+$/.test(process.env.AZURE_SPEECH_REGION || "") &&
    process.env.VOXZIN_PUBLIC_AZURE === "true"
  );
}
async function peru({ text, pitch, speed }) {
  if (!peruEnabled()) return null;
  const safe = text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const percent = (x) => (x >= 0 ? "+" : "") + Math.round(x) + "%";
  const response = await fetch(
    "https://" +
      process.env.AZURE_SPEECH_REGION +
      ".tts.speech.microsoft.com/cognitiveservices/v1",
    {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      redirect: "error",
      headers: {
        "Ocp-Apim-Subscription-Key": process.env.AZURE_SPEECH_KEY,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "raw-24khz-16bit-mono-pcm",
        "User-Agent": "Voxzin",
      },
      body:
        '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="es-PE"><voice name="es-PE-AlexNeural"><prosody rate="' +
        percent((speed / 175 - 1) * 100) +
        '" pitch="' +
        percent((pitch - 50) / 2) +
        '">' +
        safe +
        "</prosody></voice></speak>",
    },
  );
  if (!response.ok) return null;
  return resample(Buffer.from(await response.arrayBuffer()), 24000 / 22050);
}
export async function speak(voice, request) {
  if (voice === "peru") return peru(request);
  if (voice === "classic") {
    const worker = new Worker(new URL("./voice.js", import.meta.url));
    try {
      return await new Promise((resolve, reject) => {
        worker.once("message", (pcm) => resolve(pcm ? Buffer.from(pcm) : null));
        worker.once("error", reject);
        worker.postMessage(request);
      });
    } finally {
      await worker.terminate();
    }
  }
  const factor =
    2 ** ((request.pitch - 50) / 150) * (voice === "dave" ? 1.035 : 1);
  const speed = (request.speed * (voice === "dave" ? 0.86 : 1)) / factor;
  // Una pausa tras el nombre y un cierre neutro evitan que Dave grite las exclamaciones.
  const text =
    voice === "dave"
      ? request.text
          .replace(" dijo ", " dijo: ")
          .replace(/¡/g, "")
          .replace(/!+/g, ".")
      : request.text;
  const pcm = await render(voice, { ...request, text, speed });
  if (!pcm) return null;
  const out = resample(pcm, factor);
  if (voice === "dave") {
    // Suaviza las consonantes y limita picos sin recortar sílabas.
    let smooth = 0;
    for (let i = 0; i < out.length; i += 2) {
      smooth += 0.56 * (out.readInt16LE(i) - smooth);
      out.writeInt16LE(Math.round(14500 * Math.tanh(smooth / 22500)), i);
    }
  }
  return out;
}
export function wav(pcm) {
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(pcm.length + 36, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(22050, 24);
  header.writeUInt32LE(44100, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
