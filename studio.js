// Shared by the server, the offline controls and the browser sources.
export const fonts = [
  "Inter",
  "Exo 2",
  "Roboto",
  "Open Sans",
  "Source Sans 3",
  "Noto Sans",
  "Lato",
  "Macondo",
  "Koulen",
  "Pacifico",
  "Kalam",
  "Arial",
];
export const interactions = {
  coin: "Moneda de regalo",
  sub: "Suscripción / Super Fan",
  follow: "Nuevo seguidor",
  share: "Compartido",
  like: "Me gusta",
  chat: "Comentario",
};
export const appearance = {
  font: "Inter",
  size: 22,
  spacing: 12,
  tracking: 0,
  color: "#ffffff",
  score: "#d1c6fa",
  rank: "#b4b1d0",
  shadow: false,
  background: "#171528",
  opacity: 75,
  right: false,
  ranks: true,
  likes: true,
  crown: true,
  medals: true,
  heart: true,
  photos: true,
  limit: 10,
};
export const defaults = {
  minutes: 10,
  step: 1,
  end: "stop",
  message: "¡Tiempo cumplido!",
  boost: false,
  factor: 1.5,
  coin: 1,
  sub: 300,
  follow: 0,
  share: 0,
  like: 0,
  chat: 0,
  decay: false,
  percent: 10,
  board: { ...appearance },
  timer: { ...appearance, size: 56 },
};
const bounded = (n, min, max, fallback) =>
  Number.isFinite(n) && n >= min && n <= max ? n : fallback;
const flag = (source, key, fallback = false) =>
  typeof source?.[key] === "boolean" ? source[key] : fallback;
function style(input, base) {
  const out = { ...base };
  if (!input) return out;
  for (const key of Object.keys(base)) {
    if (typeof base[key] === "boolean") out[key] = flag(input, key, base[key]);
    if (
      typeof input[key] === "string" &&
      /^#[\da-f]{6}$/i.test(input[key]) &&
      ["color", "score", "rank", "background"].includes(key)
    )
      out[key] = input[key];
  }
  if (fonts.includes(input.font)) out.font = input.font;
  for (const [key, min, max] of [
    ["size", 12, 120],
    ["spacing", 0, 80],
    ["tracking", 0, 16],
    ["opacity", 0, 100],
    ["limit", 1, 20],
  ])
    out[key] = Math.round(bounded(input[key], min, max, base[key]));
  return out;
}
export function config(input) {
  const x = input || {},
    out = { ...defaults };
  for (const key of Object.keys(interactions))
    out[key] = bounded(x[key], -86400, 86400, defaults[key]);
  for (const [key, min, max] of [
    ["minutes", 0.01, 1440],
    ["step", 0.01, 1440],
    ["factor", 0.1, 100],
    ["percent", 1, 100],
  ])
    out[key] = bounded(x[key], min, max, defaults[key]);
  out.boost = flag(x, "boost");
  out.decay = flag(x, "decay");
  if (["stop", "hide", "message", "bell"].includes(x.end)) out.end = x.end;
  if (typeof x.message === "string" && x.message.trim())
    out.message = x.message.trim().slice(0, 60);
  for (const key of ["timer", "board"]) out[key] = style(x[key], defaults[key]);
  return out;
}
function photo(u) {
  for (const img of [
    u.avatarThumb,
    u.avatarMedium,
    u.avatarLarge,
    u.profilePictureUrl,
  ]) {
    const url =
      typeof img === "string" ? img : img?.urlList?.[0] || img?.url?.[0];
    if (
      typeof url === "string" &&
      url.length < 2048 &&
      /^https:\/\//i.test(url)
    )
      return url;
  }
  return "";
}
export function studio(input, clock = Date.now) {
  let prefs = config(input),
    last = clock(),
    decayed = last,
    ms = prefs.minutes * 60000,
    running = false,
    finished = false,
    revision = 0;
  const users = new Map(),
    seen = new Set();
  function advance() {
    const now = clock();
    if (running) {
      ms = Math.max(0, ms - Math.max(0, now - last));
      if (!ms) {
        running = false;
        finished = true;
      }
    }
    last = now;
    const cycles = Math.floor((now - decayed) / 10000);
    if (cycles > 0 && prefs.decay) {
      decayed += cycles * 10000;
      for (const [id, user] of users) {
        user.score *= Math.pow(1 - prefs.percent / 100, cycles);
        if (user.score < 0.5) users.delete(id);
      }
    }
  }
  function adjust(delta) {
    ms = Math.min(365 * 86400000, Math.max(0, ms + delta));
    finished = ms === 0;
    if (finished) running = false;
  }
  function command(action, value) {
    advance();
    switch (action) {
      case "configure": {
        const next = config(value);
        if (
          next.minutes !== prefs.minutes &&
          !running &&
          !finished &&
          ms === prefs.minutes * 60000
        )
          ms = next.minutes * 60000;
        if (next.decay !== prefs.decay || next.percent !== prefs.percent)
          decayed = last;
        prefs = next;
        break;
      }
      case "start":
        if (!ms) {
          ms = prefs.minutes * 60000;
          finished = false;
        }
        running = true;
        break;
      case "pause":
        running = false;
        break;
      case "reset":
        running = finished = false;
        ms = prefs.minutes * 60000;
        break;
      case "plus":
      case "minus":
        adjust((action === "plus" ? 1 : -1) * prefs.step * 60000);
        break;
      case "clear":
        users.clear();
        decayed = last;
        break;
      default:
        return false;
    }
    revision++;
    return true;
  }
  function event(kind, d) {
    if (kind === "member") return;
    const gift = d.giftDetails || {};
    if (
      kind === "gift" &&
      Number(gift.giftType ?? d.giftType) === 1 &&
      !Number(d.repeatEnd)
    )
      return;
    const type =
      { gift: "coin", subNotify: "sub", superFanJoin: "sub" }[kind] || kind;
    if (!Object.hasOwn(interactions, type)) return;
    const msg = String(d.common?.msgId || d.msgId || "");
    if (msg && msg !== "0") {
      const key = type + ":" + msg;
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size > 2048) seen.delete(seen.values().next().value);
    }
    advance();
    let qty = 1;
    if (type === "like") {
      qty = bounded(Number(d.count ?? d.likeCount), 1, 1000000, 1);
      const u = d.user || {},
        id = String(u.userId || u.id || u.uniqueId || d.uniqueId || "");
      if (id) {
        let row = users.get(id);
        if (!row && users.size < 10000) {
          row = {
            name: String(u.nickname || u.uniqueId || "Espectador").slice(0, 50),
            photo: photo(u),
            score: 0,
          };
          users.set(id, row);
        }
        if (row) row.score += qty;
      }
    } else if (type === "coin") {
      qty =
        bounded(
          Number(
            gift.diamondCount ??
              d.diamondCount ??
              d.extendedGiftInfo?.diamond_count,
          ),
          0,
          1e7,
          0,
        ) * bounded(Number(d.repeatCount), 1, 1e6, 1);
    }
    if (running)
      adjust(qty * prefs[type] * 1000 * (prefs.boost ? prefs.factor : 1));
  }
  function snapshot(which) {
    advance();
    const data = { revision };
    if (which !== "board")
      Object.assign(data, {
        ms,
        running,
        finished,
        timer: prefs.timer,
        end: prefs.end,
        message: prefs.message,
      });
    if (which !== "timer")
      Object.assign(data, {
        board: prefs.board,
        rows: [...users.values()]
          .sort((a, b) => b.score - a.score)
          .slice(0, prefs.board.limit)
          .map((r) => ({ ...r, score: Math.round(r.score) })),
      });
    return data;
  }
  return { command, event, snapshot };
}
