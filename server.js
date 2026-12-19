import { speak, settings, peruEnabled, wav } from "./speech.js";
let previews = 0;
import http from "node:http";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { spawn, spawnSync } from "node:child_process";
import { Worker } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { connect } from "./live.js";
const port = Number(process.env.SERVER_PORT || process.env.PORT || 3000);
const ffmpeg =
  spawnSync("ffmpeg", ["-version"]).status === 0
    ? "ffmpeg"
    : createRequire(import.meta.url)("@ffmpeg-installer/ffmpeg").path;
const rooms = new Map();
const assets = new Map(
  Object.entries({
    "index.html": "text/html",
    "app.js": "text/javascript",
    "style.css": "text/css",
    "dave.mp3": "audio/mpeg",
    "claude.mp3": "audio/mpeg",
    "daniela.mp3": "audio/mpeg",
    "mark.svg": "image/svg+xml",
  }).map(([name, type]) => ["/" + name, [type, readFileSync("web/" + name)]]),
);
const demo = [
  ["chat", "Luna dijo Hola, ¿cómo va el directo?"],
  ["follow", "Mateo te sigue. ¡Gracias!"],
  ["gift", "Sofía envió tres rosas"],
  ["member", "Te damos la bienvenida, Dani"],
  ["like", "Gracias por los me gusta, Alex"],
];
function create(options) {
  const id = randomBytes(24).toString("hex");
  const seen = new Map(),
    queue = [],
    events = [];
  let count = 0,
    index = 0,
    example,
    expire;
  const s = {
    user: options.user,
    rules: options.rules,
    state: "Demo",
    voice: options.voice,
    events,
    queue,
    add(kind, raw) {
      if (!raw || !options.kinds.includes(kind)) return;
      const text = raw
        .replace(/https?:\S+/gi, "")
        .replace(/[^\p{L}\p{N} .,¡!¿?áéíóú:]/gu, " ")
        .trim()
        .slice(0, 140);
      const key = kind === "like" ? "like" : text.toLowerCase();
      if (
        !text ||
        options.words.some((w) => text.toLowerCase().includes(w)) ||
        (kind !== "gift" && Date.now() - (seen.get(key) || 0) < 12000)
      )
        return;
      seen.set(key, Date.now());
      if (seen.size > 300) seen.delete(seen.keys().next().value);
      events.unshift({ kind, text, n: ++count });
      events.splice(20);
      if (kind === "gift") {
        const index = queue.findIndex((item) => !item.gift);
        if (index < 0 && queue.length >= 5) return;
        queue.splice(index < 0 ? queue.length : index, 0, { text, gift: true });
        if (queue.length > 5) queue.pop();
      } else {
        if (queue.length >= 5) return;
        queue.push({ text });
      }
      return true;
    },
    detach() {
      clearTimeout(expire);
      expire = setTimeout(s.stop, 45000);
    },
    stop() {
      rooms.delete(id);
      clearTimeout(expire);
      clearInterval(example);
      s.leave?.();
      s.kill?.();
    },
    play(res) {
      s.kill?.();
      clearTimeout(expire);
      const ff = spawn(
        ffmpeg,
        [
          "-loglevel",
          "fatal",
          "-analyzeduration",
          "0",
          "-probesize",
          "32",
          "-f",
          "s16le",
          "-ar",
          "22050",
          "-ac",
          "1",
          "-i",
          "pipe:0",
          "-codec:a",
          "libmp3lame",
          "-b:a",
          "64k",
          "-flush_packets",
          "1",
          "-f",
          "mp3",
          "pipe:1",
        ],
        { stdio: ["pipe", "pipe", "inherit"] },
      );
      const worker = new Worker(new URL("./voice.js", import.meta.url));
      let next = null,
        pcm = Buffer.alloc(0),
        busy = false,
        done = false;
      const silent = Buffer.alloc(4410);
      const tick = setInterval(() => {
        if (ff.stdin.writableNeedDrain) return;
        if (!pcm.length && next) {
          pcm = next;
          next = null;
        }
        if (!busy && !next && queue.length) {
          busy = true;
          const request = {
            text: queue.shift().text,
            pitch: options.pitch,
            speed: options.speed,
          };
          (s.voice === "classic"
            ? Promise.resolve(null)
            : speak(s.voice, request)
          )
            .catch(() => null)
            .then((data) => {
              if (done) return;
              if (data) {
                next = data;
                busy = false;
              } else {
                s.voice = "classic";
                worker.postMessage(request);
              }
            });
        }
        ff.stdin.write(pcm.length ? pcm.subarray(0, 4410) : silent);
        pcm = pcm.subarray(4410);
      }, 100);
      worker.on("message", (data) => {
        busy = false;
        if (data) next = Buffer.from(data);
      });
      function end() {
        if (done) return;
        done = true;
        clearInterval(tick);
        worker.terminate();
        ff.kill("SIGKILL");
        res.end();
        if (rooms.has(id)) s.detach();
      }
      s.kill = end;
      for (const emitter of [worker, ff, ff.stdin, res])
        emitter.on("error", end);
      res.on("close", end);
      res.writeHead(200, {
        "Content-Type": "audio/mpeg",
        "Accept-Ranges": "none",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      ff.stdout.pipe(res);
      if (!s.started) {
        s.started = true;
        queue.push({ text: "Voxzin. Audio activado." });
        if (options.demo) {
          const sample = () => s.add(...demo[index++ % demo.length]);
          sample();
          example = setInterval(sample, 6000);
        } else connect(s);
      }
    },
  };
  rooms.set(id, s);
  s.detach();
  return id;
}
export const server = http
  .createServer(async (req, res) => {
    const origin = req.headers.origin;
    res.setHeader("Vary", "Origin");
    if (
      origin &&
      [
        "capacitor://localhost",
        "https://localhost",
        process.env.WEB_ORIGIN,
      ].includes(origin)
    )
      res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Cache-Control", "no-store");
    const reply = (code, data = {}) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.method === "OPTIONS") return reply(204);
    const path = req.url.split("?")[0];
    if (path === "/health" && req.method === "GET")
      return reply(200, { service: "Voxzin", ok: true });
    const asset = assets.get(path === "/" ? "/index.html" : path);
    if (asset) {
      res.writeHead(200, { "Content-Type": asset[0] + "; charset=utf-8" });
      return res.end(asset[1]);
    }
    if (
      (path === "/sessions" || path === "/preview") &&
      req.method === "POST"
    ) {
      if (!req.headers["content-type"]?.startsWith("application/json"))
        return reply(415);
      try {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2048) return reply(413);
        }
        const o = JSON.parse(body);
        if (
          process.env.VOXZIN_ACCESS_CODE &&
          o.accessCode !== process.env.VOXZIN_ACCESS_CODE
        )
          return reply(401);
        delete o.accessCode;
        Object.assign(o, settings(o));
        if (o.voice === "peru" && !peruEnabled()) return reply(503);
        if (path === "/preview") {
          if (
            typeof o.text !== "string" ||
            !o.text.trim() ||
            o.text.length > 140
          )
            return reply(400);
          if (previews >= 2) return reply(429);
          previews++;
          try {
            const pcm = await speak(o.voice, {
              text: "Testuser dijo " + o.text.trim(),
              pitch: o.pitch,
              speed: o.speed,
            });
            if (!pcm?.length) return reply(503);
            res.writeHead(200, { "Content-Type": "audio/wav" });
            return res.end(wav(pcm));
          } finally {
            previews--;
          }
        }
        if (
          typeof o.user !== "string" ||
          (!o.demo && !/^[a-zA-Z0-9_.]{1,24}$/.test(o.user)) ||
          !Array.isArray(o.kinds) ||
          !o.kinds.length
        )
          return reply(400);
        const r = o.rules;
        if (
          r !== undefined &&
          (!r ||
            !Array.isArray(r.groups) ||
            !["any", "dot", "slash", "command"].includes(r.mode) ||
            typeof r.list !== "string" ||
            typeof r.command !== "string" ||
            !/^\S{1,24}$/.test(r.command) ||
            typeof r.paid !== "boolean" ||
            !["level", "top", "cost", "initial"].every(
              (k) => Number.isInteger(r[k]) && r[k] >= 1 && r[k] <= 10000,
            ))
        )
          return reply(400);
        o.words = String(o.words || "")
          .toLowerCase()
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        if (rooms.size >= Number(process.env.MAX_SESSIONS || 8))
          return reply(429);
        return reply(201, { id: create(o) });
      } catch {
        return reply(400);
      }
    }
    const [, route, id, file] = path.split("/");
    const s = route === "sessions" && rooms.get(id);
    if (!s) return reply(404);
    if (req.method === "DELETE") {
      s.stop();
      return reply(204);
    }
    if (req.method !== "GET") return reply(405);
    if (file === "radio.mp3") return s.play(res);
    reply(200, { state: s.state, voice: s.voice, events: s.events });
  })
  .listen(port, process.env.NGROK_AUTHTOKEN ? "127.0.0.1" : "0.0.0.0", () =>
    console.log("Voxzin activo en el puerto", port),
  );
