// Un proceso por modelo evita cargar una copia por oyente y aísla la biblioteca nativa.
import { fork } from "node:child_process";
import { installed } from "./models.js";
const engines = new Map();
export function render(voice, request) {
  if (!installed(voice)) return Promise.resolve(null);
  let engine = engines.get(voice);
  if (!engine) {
    const child = fork(new URL("./synthesize.js", import.meta.url), [voice], {
      serialization: "advanced",
      env: { PATH: process.env.PATH },
    });
    const pending = new Map();
    let idle,
      serial = 0;
    function close() {
      if (engines.get(voice) !== engine) return;
      engines.delete(voice);
      clearTimeout(idle);
      child.kill("SIGKILL");
      for (const finish of pending.values()) finish(null);
      pending.clear();
    }
    child.on("error", close);
    child.on("exit", close);
    child.on("message", ({ id, pcm }) => {
      pending.get(id)?.(pcm);
      pending.delete(id);
      if (!pending.size) idle = setTimeout(close, 90000);
    });
    engine = (request) =>
      new Promise((resolve) => {
        clearTimeout(idle);
        const id = ++serial;
        const timer = setTimeout(close, 30000);
        pending.set(id, (pcm) => {
          clearTimeout(timer);
          resolve(pcm);
        });
        child.send({ id, ...request }, (err) => {
          if (err) close();
        });
      });
    engines.set(voice, engine);
  }
  return engine(request);
}
