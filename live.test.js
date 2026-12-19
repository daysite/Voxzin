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
  assert.deepEqual(received, ["Alguien dice: nuevo"]);
});
test(
  "Sesiones independientes, filtro, audio MP3 con voz y cierre",
  { timeout: 20000 },
  async (t) => {
    const p = spawn(process.execPath, ["server.js"], {
      env: { ...process.env, SERVER_PORT: "38917", PORT: "38918" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => p.kill());
    await once(p.stdout, "data");
    const base = "http://127.0.0.1:38917/sessions";
    async function open(words) {
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: "", demo: true, kinds: ["chat"], words }),
      });
      assert.equal(r.status, 201);
      return base + "/" + (await r.json()).id;
    }
    const a = await open("luna"),
      b = await open("");
    assert.notEqual(a, b);
    const muted = await fetch(a + "/radio.mp3");
    const radio = await fetch(b + "/radio.mp3");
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
    await muted.body.cancel();
    await reader.cancel();
  },
);
