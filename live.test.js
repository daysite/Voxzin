import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { spawn, spawnSync } from "node:child_process";
import { connect, phrase } from "./live.js";
test("Eventos y fin de racha", () => {
  assert.equal(
    phrase("gift", { giftDetails: { giftType: 1 }, repeatEnd: false }),
    undefined,
  );
  assert.match(
    phrase("gift", {
      giftDetails: { giftType: 1, giftName: "rosa" },
      repeatCount: 4,
      repeatEnd: true,
    }),
    /4 rosa/,
  );
  assert.match(phrase("follow", { user: { nickname: "Sol" } }), /Sol te sigue/);
});
test("Reconexión y cierre sin eventos tardíos", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let client;
  class Fake extends EventEmitter {
    constructor() {
      super();
      client = this;
    }
    async connect() {}
    async disconnect() {}
  }
  const received = [];
  const s = { user: "voxzin", add: (kind, msg) => received.push(msg) };
  connect(s, Fake);
  await Promise.resolve();
  assert.equal(s.state, "En directo");
  const old = client;
  client.emit("disconnected");
  t.mock.timers.tick(3000);
  await Promise.resolve();
  assert.notEqual(old, client);
  old.emit("chat", { comment: "viejo" });
  client.emit("chat", { comment: "nuevo" });
  s.leave();
  client.emit("chat", { comment: "tarde" });
  assert.deepEqual(received, ["Alguien dijo nuevo"]);
});
test(
  "Sesiones independientes, filtro, audio MP3 con voz y cierre",
  { timeout: 20000 },
  async (t) => {
    const p = spawn(process.execPath, ["fixtures/live-server.js"], {
      env: { ...process.env, SERVER_PORT: "38917", PORT: "38918" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => p.kill());
    await once(p.stdout, "data");
    const base = "http://127.0.0.1:38917/sessions";
    const sources = [];
    async function open(words) {
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: "luna", kinds: ["chat"], words }),
      });
      assert.equal(r.status, 201);
      const { widgets, id } = await r.json();
      const url = new URL("/widgets/" + widgets.board + "/board", base);
      sources.push(url);
      const result = await (await fetch(url)).json();
      assert.deepEqual(result.rows, []);
      assert.equal(result.id, undefined);
      assert.equal((await fetch(url, { method: "DELETE" })).status, 404);
      assert.equal(
        (await fetch(new URL("/widgets/" + widgets.board + "/timer", base)))
          .status,
        404,
      );
      return base + "/" + id;
    }
    const a = await open("luna"),
      b = await open("");
    assert.notEqual(a, b);
    const muted = await fetch(a + "/radio.mp3");
    const radio = await fetch(b + "/radio.mp3");
    for (const url of sources)
      assert.equal((await (await fetch(url)).json()).rows[0].score, 12);
    const reader = radio.body.getReader(),
      chunks = [];
    let size = 0;
    while (size < 21000) {
      const { value, done } = await reader.read();
      assert(!done);
      chunks.push(value);
      size += value.length;
    }
    const decode = spawnSync(
      "ffmpeg",
      ["-v", "error", "-i", "pipe:0", "-f", "s16le", "pipe:1"],
      { input: Buffer.concat(chunks) },
    );
    assert.equal(decode.status, 0);
    assert(decode.stdout.some((x) => x !== 0));
    assert.equal((await (await fetch(a)).json()).events.length, 0);
    assert.match((await (await fetch(b)).json()).events[0].text, /Luna/);
    for (const url of [a, b]) {
      assert.equal((await fetch(url, { method: "DELETE" })).status, 204);
      assert.equal((await fetch(url)).status, 404);
    }
    for (const url of sources) assert.equal((await fetch(url)).status, 404);
    await muted.body.cancel();
    await reader.cancel();
  },
);

test("Pterodactyl permite el origen configurado y abre sesiones sin clave incluso con la configuración anterior", async (t) => {
  const origin = "https://estudio.example.com";
  const accessCode = "example-test-only";
  const api = "http://127.0.0.1:38919";
  const p = spawn(process.execPath, ["pterodactyl.js"], {
    env: {
      ...process.env,
      SERVER_PORT: "38919",
      WEB_ORIGIN: origin,
      VOXZIN_ACCESS_CODE: accessCode,
      NGROK_AUTHTOKEN: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => p.kill());
  for await (const line of p.stdout.iterator({ destroyOnReturn: false })) {
    if (line.toString().includes("Voxzin activo")) break;
  }
  const preflight = async (origin) =>
    fetch(api + "/sessions", {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
    });
  assert.equal(
    (await preflight(origin)).headers.get("access-control-allow-origin"),
    origin,
  );
  assert.equal(
    (await preflight(origin + ".invalid")).headers.get(
      "access-control-allow-origin",
    ),
    null,
  );
  assert.equal((await fetch(api + "/health")).status, 200);
  const create = (user) =>
    fetch(api + "/sessions", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ user, kinds: ["chat"] }),
    });
  assert.equal((await create("")).status, 400);
  const response = await create("luna");
  assert.equal(response.status, 201);
  const { id } = await response.json();
  assert.equal(
    (await fetch(api + "/sessions/" + id, { method: "DELETE" })).status,
    204,
  );
});

test(
  "Las voces neuronales instaladas generan audio PCM sin usar el respaldo",
  { timeout: 60000 },
  async (t) => {
    const { installed } = await import("./models.js");
    if (!installed("dave") || !installed("claude") || !installed("daniela"))
      return t.skip("Instala los modelos con npm run voices");
    for (const key of ["dave", "claude", "daniela"]) {
      const child = spawn(process.execPath, ["synthesize.js", key], {
        serialization: "advanced",
        stdio: ["ignore", "ignore", "inherit", "ipc"],
      });
      t.after(() => child.kill());
      const result = new Promise((resolve, reject) => {
        child.once("message", resolve);
        child.once("error", reject);
        child.once("exit", () =>
          reject(Error("Terminó el sintetizador " + key)),
        );
      });
      child.send({ id: 1, text: "Hola, gracias por seguirme.", speed: 175 });
      const { pcm } = await result;
      child.kill();
      assert.ok(pcm?.length > 10000 && pcm.some((x) => x !== 0));
    }
  },
);

import { speak, settings, wav } from "./speech.js";
test("El lector usa el formato del probador y conserva la velocidad original al 100 %", () => {
  assert.equal(
    phrase("chat", {
      user: { nickname: "Testuser" },
      comment: "This is a test!",
    }),
    "Testuser dijo This is a test!",
  );
  assert.deepEqual(settings({ voice: "dave", rate: 100, pitch: 50 }), {
    voice: "dave",
    speed: 175,
    pitch: 50,
  });
  assert.equal(settings({ speed: 140 }).speed, 140);
  assert.equal(settings({ rate: -1 }).speed, 175);
});
test("Voz peruana opcional con una respuesta de Azure simulada", async (t) => {
  const original = { ...process.env };
  t.after(() => {
    process.env = original;
  });
  process.env.AZURE_SPEECH_REGION = "eastus";
  process.env.AZURE_SPEECH_KEY = "testing";
  process.env.VOXZIN_PUBLIC_AZURE = "true";
  t.mock.method(globalThis, "fetch", async (url, req) => {
    assert.equal(
      url,
      "https://eastus.tts.speech.microsoft.com/cognitiveservices/v1",
    );
    assert.match(req.body, /es-PE-AlexNeural/);
    assert.match(req.body, /&lt;hola&gt; &amp;/);
    return new Response(Buffer.alloc(48000, 12));
  });
  const clip = wav(
    await speak("peru", { text: "<hola> &", speed: 175, pitch: 50 }),
  );
  assert.equal(clip.toString("ascii", 0, 4), "RIFF");
  assert.equal(clip.readUInt32LE(24), 22050);
  assert.equal(clip.length, 44144);
});

import { chatRules } from "./live.js";
test("Comando, lista y saldo por espectador sin cobrar comentarios descartados", () => {
  const heard = [];
  const receive = chatRules(
    {
      groups: ["list"],
      list: "@sol, ana",
      mode: "command",
      paid: true,
      initial: 5,
      cost: 5,
    },
    (_, text) => {
      if (text.endsWith("spam")) return false;
      heard.push(text);
      return true;
    },
  );
  for (const [name, text] of [
    ["otro", "!tts hola"],
    ["sol", "!ttsX"],
    ["sol", "!tts spam"],
    ["sol", "!tts hola"],
    ["sol", "!tts extra"],
    ["ana", "!tts sí"],
  ])
    receive("chat", { user: { uniqueId: name }, comment: text });
  assert.deepEqual(heard, ["sol dijo hola", "ana dijo sí"]);
});
test("Roles, nivel, punto, barra y clasificación por regalos", () => {
  for (const [group, props] of [
    ["mod", { userIdentity: { isModeratorOfAnchor: true } }],
    ["sub", { userIdentity: { isSubscriberOfAnchor: true } }],
    ["follow", { userIdentity: { isFollowerOfAnchor: true } }],
    ["team", { user: { fansClubInfo: { fansLevel: 3 } } }],
  ]) {
    const heard = [];
    const fn = chatRules(
      { groups: [group], level: 3, mode: "dot" },
      (_, text) => heard.push(text),
    );
    fn("chat", { comment: ".oculto" });
    fn("chat", { ...props, comment: ".hola" });
    assert.deepEqual(heard, ["Alguien dijo hola"]);
  }
  const said = [];
  const fn = chatRules(
    { groups: ["top"], top: 1, mode: "slash" },
    (k, text) => {
      if (k === "chat") said.push(text);
    },
  );
  for (const [name, count] of [
    ["a", 1],
    ["b", 3],
  ])
    fn("gift", { user: { uniqueId: name }, repeatCount: count });
  for (const name of ["a", "b"])
    fn("chat", { user: { uniqueId: name }, comment: "/hola" });
  assert.deepEqual(said, ["b dijo hola"]);
});

import { enqueue, spaceSpeech } from "./playback.js";
test("Normaliza nombres decorados, omite menciones y evita leer mensajes vacíos", () => {
  const user = { nickname: "🦋 𝑭𝑻𝑲 | 𝑷𝒂𝒕𝒓𝒊𝒄𝒌 🔥" };
  assert.equal(
    phrase("chat", { user, comment: "@dnxx.xyz mira cómo se escucha" }),
    "FTK Patrick dijo mira cómo se escucha",
  );
  assert.equal(phrase("chat", { user, comment: "🎉" }), undefined);
  assert.equal(
    phrase("member", { user: { nickname: "✨", uniqueId: "luna123456789" } }),
    "Te damos la bienvenida, luna",
  );
});
test("Una ráfaga conserva el orden del chat y los regalos no desplazan mensajes fuera de la cola", () => {
  const queue = [];
  const messages = Array.from({ length: 100 }, (_, i) => String(i));
  for (const text of messages) assert.ok(enqueue(queue, "chat", text));
  assert.equal(enqueue(queue, "chat", "extra"), false);
  for (const gift of ["rosa", "corazón"])
    assert.ok(enqueue(queue, "gift", gift));
  assert.deepEqual(
    queue.map((item) => item.text),
    ["rosa", "corazón", ...messages],
  );
});
test("Se conserva la última sílaba y hay al menos 400 ms de pausa entre frases", () => {
  for (const size of [4410, 4420, 8820]) {
    const speech = Buffer.alloc(size, 1);
    const result = spaceSpeech(speech);
    assert.deepEqual(result.subarray(0, size), speech);
    assert.equal(result.length % 4410, 0);
    assert.ok(result.length - size >= 17640);
    assert.ok(result.subarray(size).every((byte) => byte === 0));
  }
});

test("Conserva el autor en actividad y separa el mensaje para la voz", () => {
  const events = [];
  const receive = chatRules({ mode: "command", command: "!tts" }, (...args) =>
    events.push(args),
  );
  const user = { nickname: "Ana dijo Sol" };
  receive("chat", { user, comment: "!tts @luz él dijo hola", msgId: "42" });
  receive("gift", { user, repeatCount: 1, giftDetails: { giftName: "rosa" } });
  assert.deepEqual(events[0], [
    "chat",
    "Ana dijo Sol dijo él dijo hola",
    "42",
    "él dijo hola",
    false,
  ]);
  assert.equal(events[1][1], "Ana dijo Sol envió 1 rosa");
});

test("Limpia adornos sin deletrear nombres ni perder acentos", () => {
  for (const [nickname, expected] of [
    ["꧁༒𝓙•𝓸•𝓼•é༒꧂™", "José"],
    ["🌙 Ł ✨ 𝓛𝓾𝓷𝓪9999", "Luna"],
    ["M\u200ba\u0336ri\u0301a🔥", "María"],
    ["『㊗』✨", "ale"],
  ])
    assert.equal(
      phrase("follow", { user: { nickname, uniqueId: "ale_123" } }),
      expected + " te sigue. ¡Gracias!",
    );
});

test("Ignora repeticiones del mismo usuario sin cobrar puntos y sin silenciar a otros", () => {
  let now = 0;
  const heard = [];
  const receive = chatRules(
    { paid: true, initial: 15, cost: 5 },
    (kind, text, id, comment, omit) => {
      heard.push(omit ? comment : text);
      return true;
    },
    () => now,
  );
  const send = (id, comment, msgId) =>
    receive("chat", {
      user: { nickname: "⭐Sol⭐", userId: id },
      comment,
      msgId,
    });
  send(1, "Hola", 1);
  now = 100;
  send(1, "¡HOLAAA! 💕", 2);
  send(1, "Hola", 3);
  send(1, "Qué tal", 4);
  send(2, "Hola", 5);
  now = 12000;
  send(1, "Hola", 6);
  assert.deepEqual(heard, [
    "Sol dijo Hola",
    "Qué tal",
    "Sol dijo Hola",
    "Sol dijo Hola",
  ]);
});

test("Sin nombre legible se escucha solo el comentario", () => {
  const receive = chatRules({}, (kind, text, id, comment, omit) => {
    assert.equal(omit, true);
    assert.equal(comment, "buenas");
    return true;
  });
  receive("chat", {
    user: { nickname: "⚡🔥", uniqueId: "12345" },
    comment: "buenas",
  });
});
