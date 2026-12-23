import test from "node:test";
import assert from "node:assert/strict";
import { studio, config } from "./studio.js";

test("Ranking por cuenta, deduplicación, reducción en ciclos y reinicio", () => {
  let now = 0;
  const s = studio({ decay: true, percent: 10 }, () => now);
  const like = {
    msgId: "45",
    user: {
      uniqueId: "luna",
      nickname: "Luna",
      avatarThumb: { urlList: ["https://example.com/l.png"] },
    },
    count: 90,
  };
  s.event("like", like);
  s.event("like", like);
  s.event("like", { ...like, msgId: "46", count: 10 });
  s.event("like", { user: { uniqueId: "sol" }, likeCount: 95 });
  now = 20900;
  assert.deepEqual(
    s.snapshot().rows.map((r) => r.score),
    [81, 77],
  );
  assert.equal(s.snapshot().rows[0].photo, "https://example.com/l.png");
  assert.equal(s.snapshot("board").ms, undefined);
  assert.equal(s.snapshot("timer").rows, undefined);
  s.command("clear");
  assert.deepEqual(s.snapshot().rows, []);
});
test("Cuenta regresiva, regalos agrupados, fracciones, pausa y fin", () => {
  let now = 0;
  const s = studio(
    {
      minutes: 1,
      like: 0.05,
      chat: -1,
      boost: true,
      factor: 2,
      share: 1,
      follow: 1,
      sub: 3,
    },
    () => now,
  );
  s.command("start");
  const gift = {
    giftDetails: { giftType: 1, diamondCount: 3 },
    repeatCount: 2,
  };
  s.event("gift", gift);
  s.event("gift", { ...gift, repeatEnd: 1 });
  s.event("like", { count: 5 });
  for (const kind of ["chat", "share", "follow", "subNotify"])
    s.event(kind, {});
  now = 500;
  s.command("pause");
  now = 90000;
  s.event("chat", {});
  assert.equal(s.snapshot().ms, 80000);
  s.command("minus");
  s.command("start");
  now += 20000;
  assert.equal(s.snapshot().finished, true);
  assert.equal(s.snapshot().running, false);
  s.command("reset");
  assert.equal(s.snapshot().ms, 60000);
});
test("Descarta estilos y límites inválidos", () => {
  const p = config({
    minutes: -5,
    board: { font: "foo", color: "url(x)", limit: 999 },
  });
  assert.deepEqual(p.board, config().board);
  assert.equal(p.minutes, 10);
});
