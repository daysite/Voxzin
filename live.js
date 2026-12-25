import { TikTokLiveConnection } from "tiktok-live-connector";
function cleanName(value) {
  const name = String(value || "")
    .replace(/[™℠℡№]/gu, "")
    .normalize("NFKC")
    .replace(/[\p{Cf}\p{Me}\u0335-\u0338\uFE00-\uFE0F]/gu, "")
    // Une letras separadas por adornos sin unir palabras ni iniciales con espacios.
    .replace(/(?<!\p{L})\p{L}(?:[^\p{L}\p{N}\s]+\p{L}){2,}(?!\p{L})/gu, (run) =>
      run.replace(/[^\p{L}]/gu, ""),
    )
    .replace(/[^\p{L}\p{M}0-9]+/gu, " ")
    .replace(/[0-9]{4,}/g, " ")
    .trim();
  return /\p{L}/u.test(name) ? Array.from(name).slice(0, 30).join("") : "";
}

function chatParts(d) {
  const comment = String(d.comment ?? "")
    .normalize("NFKC")
    .replace(/https?:\S+/gi, "")
    .replace(/(^|\s)@[\w.]+/gu, " ")
    .trim();
  if (!/[\p{L}\p{N}]/u.test(comment)) return;
  return { text: speaker(d) + " dijo " + comment, comment };
}

function speaker(d) {
  return (
    cleanName(d.user?.nickname) || cleanName(d.user?.uniqueId) || "Alguien"
  );
}

export function phrase(type, d) {
  if (type === "chat") return chatParts(d)?.text;
  const who = speaker(d);
  switch (type) {
    case "follow":
      return who + " te sigue. ¡Gracias!";
    case "gift":
      if (Number(d.giftDetails?.giftType) === 1 && !d.repeatEnd) return;
      return (
        who +
        " envió " +
        (d.repeatCount || 1) +
        " " +
        (d.giftDetails?.giftName || "regalo")
      );
    case "member":
      return "Te damos la bienvenida, " + who;
    case "like":
      return "Gracias por los me gusta, " + who;
  }
}
export function connect(s, Client = TikTokLiveConnection) {
  const receive = chatRules(s.rules, s.add);
  let retry,
    active,
    tries = 0,
    closed = false;
  function attempt() {
    if (closed) return;
    s.state = "Conectando";
    const live = (active = new Client(s.user, {
      processInitialData: false,
      apiKey: process.env.EULER_API_KEY,
    }));
    function failure() {
      if (closed || active !== live) return;
      active = null;
      live.disconnect().catch(() => {});
      s.state = "Sin conexión · revisa el LIVE y la red. Reintentando";
      retry = setTimeout(attempt, Math.min(60000, 3000 * 2 ** tries++));
    }
    live.on("error", failure);
    live.on("disconnected", failure);
    for (const kind of [
      "chat",
      "follow",
      "gift",
      "member",
      "like",
      "share",
      "subNotify",
      "superFanJoin",
    ]) {
      live.on(kind, (d) => {
        if (active !== live) return;
        s.studio?.event(kind, d);
        if (!["share", "subNotify", "superFanJoin"].includes(kind))
          receive(kind, d);
      });
    }
    live
      .connect()
      .then(() => {
        if (active !== live) return live.disconnect();
        tries = 0;
        s.state = "En directo";
      })
      .catch(failure);
  }
  s.leave = () => {
    closed = true;
    clearTimeout(retry);
    const c = active;
    active = null;
    c?.disconnect().catch(() => {});
  };
  attempt();
}

// Los saldos y la clasificación duran una sesión, incluidas sus reconexiones.
export function chatRules(config = {}, add) {
  const {
    groups = ["all"],
    mode = "any",
    command = "!tts",
    level = 1,
    top = 3,
    cost = 5,
    initial = 10,
    paid = false,
    list = "",
  } = config;
  const allowed = new Set(
    list
      .toLowerCase()
      .split(/[,\s]+/)
      .map((v) => v.replace(/^@/, ""))
      .filter(Boolean),
  );
  const gifts = new Map(),
    balance = new Map(),
    followers = new Set();
  let leaders = new Set();
  return (kind, d) => {
    const u = d.user || {},
      identity = d.userIdentity || {};
    const handle = String(u.uniqueId || "")
      .toLowerCase()
      .replace(/^@/, "");
    const id = String(u.userId || u.id || handle);
    if (kind === "follow" && id) followers.add(id);
    if (kind === "gift" && id && phrase(kind, d)) {
      const count = Math.max(1, Number(d.repeatCount) || 1);
      gifts.set(id, (gifts.get(id) || 0) + count);
      leaders = new Set(
        [...gifts]
          .sort((a, b) => b[1] - a[1])
          .slice(0, top)
          .map(([key]) => key),
      );
    }
    if (kind !== "chat") return add(kind, phrase(kind, d));
    const flags = {
      all: true,
      follow:
        identity.isFollowerOfAnchor ||
        identity.isMutualFollowingWithAnchor ||
        u.followInfo?.isFollowing ||
        [1, 2].includes(Number(u.followInfo?.followStatus)) ||
        followers.has(id),
      sub: identity.isSubscriberOfAnchor || u.isSubscriber || d.isSubscriber,
      mod: identity.isModeratorOfAnchor || u.isModerator || d.isModerator,
      team:
        Number(
          u.fansClubInfo?.fansLevel ||
            u.fansClub?.data?.level ||
            d.teamMemberLevel ||
            0,
        ) >= level,
      top: leaders.has(id),
      list: allowed.has(handle),
    };
    if (!groups.some((group) => Object.hasOwn(flags, group) && flags[group]))
      return;
    let comment = String(d.comment ?? d.content ?? "").trim();
    const prefix = { any: "", dot: ".", slash: "/", command }[mode];
    if (!comment.startsWith(prefix)) return;
    if (mode === "command" && !/^\s/.test(comment.slice(prefix.length))) return;
    comment = comment.slice(prefix.length).trim();
    if (!comment) return;
    const remaining = balance.get(id) ?? initial;
    if (paid && (!id || remaining < cost)) return;
    const parts = chatParts({ ...d, comment });
    if (
      parts &&
      add("chat", parts.text, d.common?.msgId || d.msgId, parts.comment) &&
      paid
    )
      balance.set(id, remaining - cost);
  };
}
